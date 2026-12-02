import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: { classroom: "index.html", fernly: "fernly.html" },
      output: {
        codeSplitting: {
          groups: [{ name: 'motion', test: /node_modules\/(framer-motion|motion-dom|motion-utils)\// }],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.EDUBRIGHT_API ?? 'http://127.0.0.1:4173',
        changeOrigin: false,
      },
    },
  },
});
