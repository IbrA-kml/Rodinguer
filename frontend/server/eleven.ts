/**
 * Puente con ElevenLabs para el Asistente Rodi. Corre en Node, dentro del
 * servidor de Vite (dev y preview): la clave ELEVENLABS_API_KEY se lee aquí y
 * nunca llega al navegador (no lleva prefijo VITE_, así que Vite no la expone).
 *
 *   GET  /eleven/config      → { tts, agent }  qué está disponible
 *   POST /eleven/tts         → audio/mpeg      { text } en voz (eleven_multilingual_v2)
 *   GET  /eleven/signed-url  → { signedUrl }   sesión con el agente conversacional
 *
 * En producción estas tres rutas deben vivir en la API del taller (mismo código).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import type { Plugin } from 'vite';

/** George (voz predefinida, disponible en todos los planes). */
const DEFAULT_VOICE = 'JBFqnCBsd6RMkjVDRZzb';
const TTS_MODEL = 'eleven_multilingual_v2';
const MAX_TTS_CHARS = 700;

interface ElevenEnv {
  apiKey?: string;
  /** Hay GEMINI_API_KEY: el panel pregunta a /assist/ask (server/assist.ts). */
  geminiConfigured?: boolean;
  agentId?: string;
  voiceId?: string;
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 16_384) throw new Error('too_large');
  }
  return raw ? JSON.parse(raw) : {};
}

/** Solo peticiones del propio panel (mismo origen), no de otras webs abiertas en el navegador. */
function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  return !origin || origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`;
}

export function elevenPlugin(env: ElevenEnv): Plugin {
  const client = env.apiKey ? new ElevenLabsClient({ apiKey: env.apiKey }) : null;

  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url?.split('?')[0];
    if (!url?.startsWith('/eleven/')) return next();
    if (!sameOrigin(req)) return send(res, 403, { error: 'origin' });

    try {
      if (url === '/eleven/config' && req.method === 'GET') {
        return send(res, 200, { tts: !!client, agent: !!(client && env.agentId), gemini: !!env.geminiConfigured });
      }

      if (url === '/eleven/tts' && req.method === 'POST') {
        if (!client) return send(res, 503, { error: 'not_configured' });
        const { text } = await readJson(req);
        if (typeof text !== 'string' || !text.trim()) return send(res, 400, { error: 'text' });
        const audio = await client.textToSpeech.convert(env.voiceId || DEFAULT_VOICE, {
          text: text.slice(0, MAX_TTS_CHARS),
          modelId: TTS_MODEL,
          outputFormat: 'mp3_44100_64',
        });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        Readable.fromWeb(audio as import('node:stream/web').ReadableStream).pipe(res);
        return;
      }

      if (url === '/eleven/signed-url' && req.method === 'GET') {
        if (!client || !env.agentId) return send(res, 503, { error: 'not_configured' });
        const { signedUrl } = await client.conversationalAi.conversations.getSignedUrl({ agentId: env.agentId });
        return send(res, 200, { signedUrl });
      }

      return send(res, 404, { error: 'not_found' });
    } catch (err) {
      // Nunca se devuelve el detalle: podría incluir cabeceras de la petición.
      const status = (err as { statusCode?: number }).statusCode;
      console.error('[eleven]', status ?? '', (err as Error).message);
      if (!res.headersSent) send(res, status === 401 ? 502 : 500, { error: status === 429 ? 'rate_limited' : 'upstream' });
      else res.end();
    }
  };

  return {
    name: 'rodi-eleven',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
