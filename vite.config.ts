import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), {
    name: 'preload-stage',
    transformIndexHtml(_, { bundle }) {
      // Fetch the 3D scene alongside the menu without blocking its first render.
      return Object.values(bundle ?? {}).flatMap(file =>
        file.type === 'chunk' && ['Stage', 'Character'].includes(file.name)
          ? [{ tag: 'link', attrs: { rel: 'modulepreload', href: '/' + file.fileName, crossorigin: '' } }]
          : []);
    },
  }],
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
