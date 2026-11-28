import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173, // es el origen autorizado en el tenant de Auth0 de Jordi
    // API de la rama feat/auth0-tigerdata (server/, puerto 4000). Con
    // VITE_API_BASE_URL vacío, las llamadas a /api van por este proxy.
    proxy: {
      '/api': { target: 'http://127.0.0.1:4000', changeOrigin: true },
      // API de IA (FastAPI de la rama demo: uvicorn app.main:app, puerto 8000)
      '/rodi-api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rodi-api/, ''),
      },
    },
  },
});
