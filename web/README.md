# PRFC website

React + TypeScript (Vite). The encryption is the shared Rust core compiled to
WebAssembly (`crates/prfc-crypto-wasm`); keys stay inside WebAssembly memory and
only ciphertext is stored in the browser (IndexedDB) or sent to the server.

Needs: Node 20+, Rust with `rustup target add wasm32-unknown-unknown`, and
`cargo install wasm-bindgen-cli --version 0.2.130` (same version as the crate).

| Command | What it does |
| :--- | :--- |
| `npm run dev` | builds the WebAssembly, then serves on http://localhost:4317 |
| `npm test` | unit tests (vitest), including the real WebAssembly |
| `npm run e2e` | production build + Chromium end-to-end and Rule of 3 (desktop 1440, tablet 820, phone 390); screenshots to `PRFC_SHOTS` |
| `npm run build` | production build into `dist/` (with a strict Content-Security-Policy) |
