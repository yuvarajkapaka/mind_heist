import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const SERVER = process.env.VITE_DEV_SERVER_TARGET ?? 'http://localhost:3001';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // Proxy the game websocket (/ws) to the game server so phones on the LAN only need the Vite URL.
    proxy: { '/ws': { target: SERVER, ws: true, changeOrigin: true } },
  },
  preview: {
    port: 4173,
    proxy: { '/ws': { target: SERVER, ws: true, changeOrigin: true } },
  },
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    modulePreload: { polyfill: false },
    reportCompressedSize: true,
  },
});
