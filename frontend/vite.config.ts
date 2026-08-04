import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    host: true,
  },
  build: {
    sourcemap: true,
  },
  preview: {
    allowedHosts: ['radiant-alignment-production-e9f7.up.railway.app', 'localhost'],
  },
});
