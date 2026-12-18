import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Requests go to /api on our own origin and are forwarded, so the refresh cookie is first-party.
const proxy = {
  '/api': {
    target: process.env.ECOQUEST_API ?? 'https://ecoquest-backend-9ayp.onrender.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy },
  preview: { proxy },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
})
