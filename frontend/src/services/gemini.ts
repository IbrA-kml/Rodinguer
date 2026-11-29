/**
 * Cliente de /assist/ask (server/assist.ts): pregunta a Gemini con los datos del
 * vehículo. El navegador nunca ve la clave. Si falla, lanza y el panel responde en local.
 */
export interface GeminiReply {
  text: string;
  /** id de la interacción: se pasa como previousId en la siguiente pregunta (memoria). */
  id: string;
}

export async function askGemini(question: string, context: string, previousId: string | null, timeoutMs = 15_000): Promise<GeminiReply> {
  const ctl = new AbortController();
  const t = window.setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch('/assist/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, context, previousId }),
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`gemini_${r.status}`);
    return (await r.json()) as GeminiReply;
  } finally {
    window.clearTimeout(t);
  }
}
