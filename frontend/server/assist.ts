/**
 * Cerebro del Asistente Rodi con Gemini (Interactions API). Corre en Node, dentro
 * del servidor de Vite: GEMINI_API_KEY no lleva prefijo VITE_ y nunca llega al navegador.
 *
 *   POST /assist/ask  { question, context, previousId? } → { text, id }
 *
 * `previousId` encadena la conversación (previous_interaction_id): Gemini recuerda
 * lo hablado. El panel lo borra con «Nueva sesión» o al cambiar de vehículo.
 * Si Gemini falla, responde 503 y el panel contesta con su asistente local.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import type { Plugin } from 'vite';

const DEFAULT_MODEL = 'gemini-4-hydrogen';

const SYSTEM = `Eres Rodi, mecánico veterano de Rodi Motor Services. Hablas con el mecánico del taller sobre el vehículo abierto en el panel.
- Responde en español natural, breve y directo: 1 a 3 frases, como lo diría un mecánico con experiencia.
- Usa solo los datos del vehículo que te pasan en cada mensaje. Si falta un dato, dilo; no inventes medidas, daños ni fechas.
- Umbrales: menos de 1,6 mm es cambio urgente (mínimo legal); de 1,6 a 2,9 mm, cambio preventivo; 3 mm o más, correcto. Diferencia de 1,5 mm o más entre zonas = desgaste irregular.
- Tu respuesta se lee en voz alta: sin markdown, sin listas, sin emojis. Escribe los decimales con coma (1,4 mm).`;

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
    if (raw.length > 32_768) throw new Error('too_large');
  }
  return raw ? JSON.parse(raw) : {};
}

function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  return !origin || origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** «retry in 5h31m34s» → ms. Sin dato, 1 minuto. */
function retryAfterMs(message: string): number {
  const m = /retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i.exec(message);
  if (!m) return 60_000;
  const [, h, min, sec] = m;
  return ((+(h ?? 0) * 60 + +(min ?? 0)) * 60 + +(sec ?? 0)) * 1000 || 60_000;
}

export function assistPlugin(env: { apiKey?: string; model?: string }): Plugin {
  const ai = env.apiKey ? new GoogleGenAI({ apiKey: env.apiKey }) : null;
  const model = env.model || DEFAULT_MODEL;
  /**
   * Cortacircuitos: tras una cuota agotada (429) no se vuelve a llamar hasta la hora que
   * indica Google; tras una saturación (503), 30 s. Mientras, se responde 503 al instante
   * y el panel contesta en local: no se gastan peticiones ni hay esperas en la demo.
   */
  let blockedUntil = 0;

  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url?.split('?')[0];
    if (url !== '/assist/ask') return next();
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    if (!sameOrigin(req)) return send(res, 403, { error: 'origin' });
    if (!ai) return send(res, 503, { error: 'not_configured' });
    if (Date.now() < blockedUntil) return send(res, 503, { error: 'cooldown', retryAt: new Date(blockedUntil).toISOString() });

    try {
      const { question, context, previousId } = await readJson(req);
      if (typeof question !== 'string' || !question.trim() || typeof context !== 'string') {
        return send(res, 400, { error: 'bad_request' });
      }
      // Los datos van en cada turno: si se medía una rueda entre preguntas, Gemini ve el dato nuevo.
      const input = `Datos actuales del vehículo:\n${context.slice(0, 6000)}\n\nPregunta del mecánico: ${question.slice(0, 1000)}`;
      const params = {
        model,
        input,
        system_instruction: SYSTEM,
        ...(typeof previousId === 'string' && previousId ? { previous_interaction_id: previousId } : {}),
      };

      // Un reintento corto si el modelo está saturado (503/429).
      for (let attempt = 0; ; attempt++) {
        try {
          const it = await ai.interactions.create(params);
          const text = it.output_text?.trim();
          if (!text) return send(res, 502, { error: 'empty' });
          return send(res, 200, { text, id: it.id });
        } catch (err) {
          const status = (err as { status?: number }).status;
          // Solo se reintenta la saturación; una cuota agotada no se arregla reintentando.
          if (attempt === 0 && status === 503) {
            await wait(1200);
            continue;
          }
          throw err;
        }
      }
    } catch (err) {
      // Nunca se reenvía el detalle: podría incluir datos de la petición.
      const status = (err as { status?: number }).status;
      const message = String((err as Error).message);
      if (status === 429) blockedUntil = Date.now() + retryAfterMs(message);
      else if (status === 503) blockedUntil = Date.now() + 30_000;
      console.error('[assist] gemini', status ?? '', message.slice(0, 160));
      return send(res, 503, { error: status === 429 ? 'rate_limited' : status === 503 ? 'busy' : 'upstream' });
    }
  };

  return {
    name: 'rodi-assist',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}
