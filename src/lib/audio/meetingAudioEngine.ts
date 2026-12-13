/**
 * Meeting audio engine (runs inside the offscreen document).
 *
 *  tab-capture stream ──► MediaStreamSource ──► AudioContext.destination   (user keeps hearing the meeting)
 *         │
 *         └─ clone() ──► MicVAD (Silero v5, local ONNX/WASM) ──► onSpeechStart / onSpeechEnd
 *
 * Why the clone: MicVAD's pause/destroy path calls `pauseStream(stream)`. The
 * library default stops every track, which would kill the meeting audio. We
 * give the detector its own cloned tracks AND override pauseStream/resumeStream
 * as no-ops, so the detector can never stop the playback tracks.
 *
 * Audio never leaves this document: nothing is recorded, stored or uploaded.
 */
import { MicVAD } from '@ricky0123/vad-web';
import { VAD_MODEL, VAD_TUNING } from './vadConfig';
import type { Sensitivity } from '../types';

export interface EngineCallbacks {
  onSpeechStart(at: number): void;
  onSpeechEnd(at: number, misfire: boolean): void;
  onCaptureEnded(reason: string): void;
}

export class MeetingAudioEngine {
  private stream: MediaStream | null = null;
  private vadStream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private playbackNode: MediaStreamAudioSourceNode | null = null;
  private vad: MicVAD | null = null;
  private speaking = false;
  private stopped = false;
  private frames = 0;
  private maxProb = 0;
  private maxLevel = 0;
  private analyser: AnalyserNode | null = null;

  constructor(private readonly cb: EngineCallbacks) {}

  get isSpeaking() {
    return this.speaking;
  }

  async start(streamId: string, sensitivity: Sensitivity): Promise<void> {
    // 1. Consume the tab-capture stream ID (created by the service worker).
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId },
      } as unknown as MediaTrackConstraints,
      video: false,
    });

    // 2. Keep the meeting audible. While a tab is captured Chrome stops playing
    //    its audio, so we route the captured audio straight back to the output.
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.playbackNode = this.ctx.createMediaStreamSource(this.stream);
    this.playbackNode.connect(this.ctx.destination);
    // Diagnostics only: lets status() report that meeting audio is actually flowing.
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.playbackNode.connect(this.analyser);

    for (const track of this.stream.getAudioTracks()) {
      track.addEventListener('ended', () => {
        if (!this.stopped) this.cb.onCaptureEnded('the meeting tab stopped sharing audio');
      });
    }

    // 3. Separate cloned stream for speech detection.
    this.vadStream = this.stream.clone();
    const vadStream = this.vadStream;
    const assets = chrome.runtime.getURL('vad/');

    this.vad = await MicVAD.new({
      model: VAD_MODEL,
      audioContext: this.ctx,
      baseAssetPath: assets,
      onnxWASMBasePath: assets,
      startOnLoad: true,
      getStream: async () => vadStream,
      // Never stop tracks when the detector pauses/destroys.
      pauseStream: async () => {},
      resumeStream: async (s) => s,
      ortConfig: (ort) => {
        ort.env.logLevel = 'error';
        ort.env.wasm.numThreads = 1; // offscreen docs are not cross-origin isolated
      },
      ...VAD_TUNING[sensitivity],
      onFrameProcessed: (probs, frame) => {
        this.frames++;
        if (probs.isSpeech > this.maxProb) this.maxProb = probs.isSpeech;
        for (let i = 0; i < frame.length; i += 8) {
          const a = Math.abs(frame[i]!);
          if (a > this.maxLevel) this.maxLevel = a;
        }
      },
      onSpeechStart: () => {
        // Earliest callback: first 32 ms frame above the positive threshold.
        if (this.speaking || this.stopped) return;
        this.speaking = true;
        this.cb.onSpeechStart(Date.now());
      },
      onSpeechEnd: () => this.endSpeech(false),
      onVADMisfire: () => this.endSpeech(true),
    });
  }

  private endSpeech(misfire: boolean) {
    if (!this.speaking || this.stopped) return;
    this.speaking = false;
    this.cb.onSpeechEnd(Date.now(), misfire);
  }

  private playbackLevel(): number {
    if (!this.analyser) return 0;
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let max = 0;
    for (const v of buf) max = Math.max(max, Math.abs(v));
    return Number(max.toFixed(4));
  }

  /** Diagnostics: proves the meeting audio is being routed back to the speakers. */
  status(resetPeak = false) {
    const peak = this.maxProb;
    const level = this.maxLevel;
    if (resetPeak) this.maxProb = this.maxLevel = 0;
    return {
      framesProcessed: this.frames,
      peakSpeechProbability: Number(peak.toFixed(3)),
      peakInputLevel: Number(level.toFixed(4)),
      playbackLevelNow: this.playbackLevel(),
      audioContext: this.ctx?.state ?? 'none',
      sampleRate: this.ctx?.sampleRate ?? 0,
      playbackRouted: !!this.playbackNode && this.playbackNode.numberOfOutputs > 0,
      captureTracks: this.stream?.getAudioTracks().map((t) => t.readyState) ?? [],
      vadTracks: this.vadStream?.getAudioTracks().map((t) => t.readyState) ?? [],
      vadListening: this.vad?.listening ?? false,
      speaking: this.speaking,
    };
  }

  setSensitivity(sensitivity: Sensitivity) {
    this.vad?.setOptions(VAD_TUNING[sensitivity]);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    try {
      await this.vad?.destroy();
    } catch {
      /* detector may not have finished initialising */
    }
    for (const s of [this.vadStream, this.stream]) s?.getTracks().forEach((t) => t.stop());
    try {
      this.playbackNode?.disconnect();
    } catch {
      /* already disconnected */
    }
    await this.ctx?.close().catch(() => undefined);
    this.vad = null;
    this.stream = this.vadStream = null;
    this.ctx = null;
    this.playbackNode = null;
    this.analyser = null;
    this.speaking = false;
  }
}
