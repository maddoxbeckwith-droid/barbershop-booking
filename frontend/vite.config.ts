import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Fail loudly instead of silently moving to 5174 — CORS_ORIGIN in
    // the API .env points at 5173 and a silent port change looks like a
    // broken backend.
    strictPort: true,
    host: true, // lets you open the site from a phone on the same wifi
  },
  build: {
    sourcemap: true,
  },
});
