import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import https from 'node:https';

// In dev/preview, proxy the demo API to a running backend (DEMO_API, default local uvicorn :8000),
// e.g. DEMO_API=https://<mac>.ts.net:8444 npx vite preview --host <tailscale-ip>
// DEMO_API_IP pins the API host to an IP (when this machine doesn't resolve *.ts.net via MagicDNS).
const pinnedIp = process.env.DEMO_API_IP;
const agent = pinnedIp
  ? new https.Agent({ lookup: (_h, opts, cb) => (opts && (opts as { all?: boolean }).all ? cb(null, [{ address: pinnedIp, family: 4 }] as never, 4) : cb(null, pinnedIp, 4)) })
  : undefined;
const api = { target: process.env.DEMO_API ?? 'http://localhost:8000', changeOrigin: true, secure: false, agent };
const proxy = { '/demo/video': api, '/demo/files': api, '/demo/media': api, '/demo/session': api, '/demo/recon': api };

// Built into the FastAPI demo and served at /demo/3d/ (see backend/app/main.py).
export default defineConfig({
  base: '/demo/3d/',
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { outDir: '../backend/app/demo/3d', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { port: 5175, proxy },
  preview: { port: 4173, proxy },
});
