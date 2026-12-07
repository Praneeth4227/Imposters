import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(`v${process.env.npm_package_version ?? '5'} · built ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`) },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8787',
      '/ws': { target: 'ws://localhost:8787', ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 1200 },
});
