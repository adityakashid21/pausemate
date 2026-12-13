// Generates E2E audio fixtures locally (no downloads):
//  - speech.wav : real synthesized human speech via Windows' built-in SAPI voices
//  - music.wav  : synthesized music (chords + plucked melody + soft percussion)
//  - speech.json: where speech actually starts inside speech.wav (for latency maths)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'generated');
mkdirSync(out, { recursive: true });

// ── speech via SAPI ─────────────────────────────────────────────────────────
const speechPath = join(out, 'speech.wav');
const ps = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile($env:PM_SPEECH_OUT, $fmt)
$s.Rate = 0
$s.Speak("Hi everyone, thanks for joining. Let's quickly go through the project update for this week.")
$s.Dispose()
`;
execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
  env: { ...process.env, PM_SPEECH_OUT: speechPath },
  stdio: 'inherit',
});

function readWav(path) {
  const buf = readFileSync(path);
  let off = 12;
  let fmt = null;
  while (off < buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    if (id === 'data') {
      const samples = new Float32Array(size / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(off + 8 + i * 2) / 32768;
      return { ...fmt, samples };
    }
    off += 8 + size + (size % 2);
  }
  throw new Error('no data chunk');
}

const sp = readWav(speechPath);
const thr = 0.02;
const first = sp.samples.findIndex((x) => Math.abs(x) > thr);
let last = sp.samples.length - 1;
while (last > 0 && Math.abs(sp.samples[last]) <= thr) last--;
const info = { sampleRate: sp.rate, onsetSec: first / sp.rate, endSec: last / sp.rate, durationSec: sp.samples.length / sp.rate };
writeFileSync(join(out, 'speech.json'), JSON.stringify(info, null, 2));
console.log('speech.wav', info);

// ── synthesized music ───────────────────────────────────────────────────────
const RATE = 44100;
const SECONDS = 24;
const music = new Float32Array(RATE * SECONDS);
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const chords = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [48, 52, 55], // C
  [55, 59, 62], // G
];
const melody = [76, 74, 72, 71, 72, 74, 76, 79, 77, 76, 74, 72, 71, 69, 71, 72];
const beat = 0.5; // 120 bpm
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
for (let i = 0; i < music.length; i++) {
  const t = i / RATE;
  const bar = Math.floor(t / (beat * 4));
  const chord = chords[bar % chords.length];
  let v = 0;
  for (const n of chord) {
    const f = midi(n);
    v += 0.06 * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t) + 0.15 * Math.sin(6 * Math.PI * f * t));
  }
  const step = Math.floor(t / (beat / 2));
  const tn = t - step * (beat / 2);
  const f = midi(melody[step % melody.length]);
  v += 0.18 * Math.exp(-tn * 6) * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t));
  const tb = t % beat;
  v += 0.25 * Math.exp(-tb * 30) * Math.sin(2 * Math.PI * 55 * tb); // kick
  if (Math.floor(t / beat) % 2 === 1) v += 0.05 * Math.exp(-tb * 40) * rnd(); // hat
  music[i] = Math.max(-1, Math.min(1, v));
}
writeWav(join(out, 'music.wav'), music, RATE);
console.log('music.wav', SECONDS, 's');

function writeWav(path, samples, rate) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(s * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
}
