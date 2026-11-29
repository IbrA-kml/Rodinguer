import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { assistPlugin } from './server/assist';
import { elevenPlugin } from './server/eleven';

export default defineConfig(({ mode }) => {
  // Prefijo '' = todas las variables, también las que no son VITE_. Solo se usan
  // aquí, en Node; nunca se pasan a `define` ni al bundle del navegador.
  const env = loadEnv(mode, process.cwd(), '');
  // API de IA (FastAPI). AI_PROXY_TARGET / WEB_PORT permiten levantar una segunda copia en paralelo.
  const ai = env.AI_PROXY_TARGET || 'http://127.0.0.1:8000';
  return {
    plugins: [
      react(),
      elevenPlugin({
        apiKey: env.ELEVENLABS_API_KEY,
        agentId: env.ELEVENLABS_AGENT_ID,
        voiceId: env.ELEVENLABS_VOICE_ID,
        geminiConfigured: !!env.GEMINI_API_KEY,
      }),
      // Respuestas del asistente con Gemini (Interactions API); modelo cambiable con GEMINI_MODEL.
      assistPlugin({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: Number(env.WEB_PORT) || 5173, // 5173 es el origen autorizado en el tenant de Auth0 de Jordi
      // Acceso por Tailscale: `tailscale serve` reenvía a localhost:5173 con el nombre del equipo
      // en la red (*.ts.net o el dominio de un Headscale propio, en WEB_ALLOWED_HOSTS separado por comas).
      // Vite sigue escuchando solo en localhost: no se abre a la red local.
      allowedHosts: ['.ts.net', ...(env.WEB_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean)],
      // API de la rama feat/auth0-tigerdata (server/, puerto 4000). Con
      // VITE_API_BASE_URL vacío, las llamadas a /api van por este proxy.
      proxy: {
        '/api': { target: env.API_PROXY_TARGET || 'http://127.0.0.1:4000', changeOrigin: true },
        // API de IA (FastAPI de la rama demo: uvicorn app.main:app, puerto 8000)
        // Visor 3D de Timamfaya (render-wow): lo sirve la API de IA en /demo/3d/ y pide
        // /demo/video, /demo/recon… con rutas absolutas, así que /demo va entero a la IA.
        '/demo': { target: ai, changeOrigin: true },
        '/rodi-api': {
          target: ai,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/rodi-api/, ''),
        },
      },
    },
  };
});
