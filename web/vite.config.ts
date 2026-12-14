import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Only this site's own files may load; WebAssembly may compile; nothing is
// sent anywhere except this origin (the API origin joins on sync day).
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ')

function contentSecurityPolicy(): Plugin {
  return {
    name: 'prfc-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    ],
  }
}

export default defineConfig({
  plugins: [react(), contentSecurityPolicy()],
  build: { target: 'es2022' },
  server: { port: 4317, strictPort: true },
  preview: { port: 4317, strictPort: true },
})
