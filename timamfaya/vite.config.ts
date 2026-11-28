import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Built into the FastAPI demo and served at /demo/3d/ (see backend/app/main.py).
export default defineConfig({
  base: '/demo/3d/',
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { outDir: '../backend/app/demo/3d', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: {
    port: 5175,
    // In dev, proxy the demo API to a running backend (default: local uvicorn on :8000).
    proxy: { '/demo/video': process.env.DEMO_API ?? 'http://localhost:8000', '/demo/files': process.env.DEMO_API ?? 'http://localhost:8000' },
  },
});
