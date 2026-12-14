// Builds the shared Rust encryption core for the browser into src/wasm/
// (generated, git-ignored). Needs: rustup target wasm32-unknown-unknown and
// wasm-bindgen-cli at the same version as the wasm-bindgen crate (0.2.130).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });

run('cargo', ['build', '-q', '-p', 'prfc-crypto-wasm', '--target', 'wasm32-unknown-unknown', '--release',
  // wasm-bindgen needs the target_features section that strip would remove.
  '--config', 'profile.release.strip=false']);
run('wasm-bindgen', ['--target', 'web', '--out-dir', 'web/src/wasm',
  'target/wasm32-unknown-unknown/release/prfc_crypto_wasm.wasm']);
