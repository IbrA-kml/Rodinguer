/**
 * Cliente del puente /eleven (server/eleven.ts). El navegador nunca ve la clave
 * de ElevenLabs: solo pide audio o una URL firmada al servidor de la app.
 */

export interface ElevenConfig {
  tts: boolean;
  agent: boolean;
  /** Respuestas con Gemini en el servidor (/assist/ask). */
  gemini: boolean;
}

let configPromise: Promise<ElevenConfig> | null = null;

export function getElevenConfig(): Promise<ElevenConfig> {
  configPromise ??= fetch('/eleven/config')
    .then((r) => (r.ok ? (r.json() as Promise<ElevenConfig>) : { tts: false, agent: false, gemini: false }))
    .catch(() => ({ tts: false, agent: false, gemini: false }));
  return configPromise;
}

export async function getSignedUrl(): Promise<string> {
  const r = await fetch('/eleven/signed-url');
  if (!r.ok) throw new Error('No s’ha pogut connectar amb l’assistent de veu.');
  return ((await r.json()) as { signedUrl: string }).signedUrl;
}

export type SpeakResult = 'played' | 'blocked' | 'failed' | 'aborted';

/**
 * Lee un texto en voz alta (eleven_multilingual_v2). Devuelve 'blocked' si el
 * navegador no deja reproducir audio: el chat sigue funcionando solo con texto.
 */
export async function speak(text: string, signal: AbortSignal, onPlaying?: (on: boolean) => void): Promise<SpeakResult> {
  let url: string | null = null;
  try {
    const r = await fetch('/eleven/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
    if (!r.ok) return 'failed';
    url = URL.createObjectURL(await r.blob());
    const audio = new Audio(url);
    signal.addEventListener('abort', () => audio.pause(), { once: true });
    await audio.play();
    onPlaying?.(true);
    await new Promise<void>((resolve) => {
      audio.onended = audio.onpause = audio.onerror = () => resolve();
    });
    onPlaying?.(false);
    return signal.aborted ? 'aborted' : 'played';
  } catch (e) {
    if (signal.aborted || (e as Error).name === 'AbortError') return 'aborted';
    return (e as Error).name === 'NotAllowedError' ? 'blocked' : 'failed';
  } finally {
    onPlaying?.(false);
    if (url) URL.revokeObjectURL(url);
  }
}
