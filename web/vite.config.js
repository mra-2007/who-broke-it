import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative paths, so the build works from any folder, including GitHub Pages.
export default defineConfig({ plugins: [react()], base: './', build: { target: 'es2022', chunkSizeWarningLimit: 900 } })
