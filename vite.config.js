import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
      '/display-events': { target: 'http://localhost:3001', changeOrigin: true },
      '/display-data':   { target: 'http://localhost:3001', changeOrigin: true },
    }
  },
  // Vitest configuration. Frontend tests run in a jsdom DOM by default; server
  // (API) tests opt into Node with a `// @vitest-environment node` comment at
  // the top of the file. `setupFiles` wires up the jest-dom matchers.
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false,
  },
})
