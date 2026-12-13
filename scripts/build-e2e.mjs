// Builds the E2E test variant (adds http://localhost to music matches) into .output-e2e/.
// Cross-platform replacement for `PAUSEMATE_E2E=1 wxt build`.
import { execSync } from 'node:child_process';
execSync('npx wxt build', { stdio: 'inherit', env: { ...process.env, PAUSEMATE_E2E: '1' } });
