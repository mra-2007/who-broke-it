import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative paths, so the build works from any folder, including GitHub Pages.

// The testnet key lives in this browser, so the page may only talk to the hosts it needs.
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self' data:", "img-src 'self' data: blob:",
  "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'",
  "connect-src 'self' https://ethereum-sepolia-rpc.publicnode.com https://sepolia.drpc.org https://1rpc.io https://sourcify.dev",
].join('; ')
const contentPolicy = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
}

export default defineConfig({ plugins: [react(), contentPolicy], base: './', build: { target: 'es2022', chunkSizeWarningLimit: 900 } })
