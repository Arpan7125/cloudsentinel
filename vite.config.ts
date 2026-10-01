/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

/**
 * The browser talks only to the Vite origin; Vite forwards API calls and the
 * event stream to the Express server. This keeps the refresh-token cookie
 * same-origin and means the dashboard works when opened from another machine,
 * where "localhost:3001" would point at the viewer's own computer.
 */
const API_TARGET = process.env.CLOUDSENTINEL_API_URL ?? 'http://localhost:3001'

const proxy = {
  // xfwd adds X-Forwarded-For so the server records the real client address.
  '/api': { target: API_TARGET, changeOrigin: true, xfwd: true },
  '/ws': { target: API_TARGET.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: { proxy },
  preview: { proxy },
  test: {
    setupFiles: ['./server/__tests__/setup.js'],
  },
})
