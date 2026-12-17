import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Only this site's own files may load; WebAssembly may compile; nothing is
// sent anywhere except this origin and the one PRFC server of this build.
const csp = (api: string) => [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "font-src 'self'",
  // blob: only for bills and statements put back together on this device.
  "img-src 'self' data: blob:",
  "frame-src blob:",
  "media-src 'self' blob:",
  `connect-src 'self'${api ? ` ${new URL(api).origin}` : ''}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ')

function contentSecurityPolicy(api: string): Plugin {
  return {
    name: 'prfc-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp(api) }, injectTo: 'head-prepend' },
    ],
  }
}

export default defineConfig(({ mode }) => {
  const set = loadEnv(mode, process.cwd(), 'VITE_').VITE_PRFC_API ?? ''
  const api = set === 'self' ? '' : set // 'self': the server also serves this page
  return {
    plugins: [react(), contentSecurityPolicy(api)],
    build: { target: 'es2022' },
    server: { port: 4317, strictPort: true },
    preview: { port: 4317, strictPort: true },
  }
})
