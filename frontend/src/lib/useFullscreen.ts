import { useCallback, useEffect, useState, type RefObject } from 'react';

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

/**
 * Pantalla completa de un elemento. Donde no hay Fullscreen API para elementos (iPhone),
 * cae a un modo «pseudo» que la página pinta con CSS (`.is-pseudo-fs`: fixed, inset 0).
 */
export function useFullscreen(ref: RefObject<HTMLElement>) {
  const [native, setNative] = useState(false);
  const [pseudo, setPseudo] = useState(false);

  useEffect(() => {
    const doc = document as FsDoc;
    const sync = () => setNative(!!(doc.fullscreenElement ?? doc.webkitFullscreenElement) && (doc.fullscreenElement ?? doc.webkitFullscreenElement) === ref.current);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, [ref]);

  // Escape también cierra el modo pseudo
  useEffect(() => {
    if (!pseudo) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPseudo(false);
    window.addEventListener('keydown', onKey);
    document.documentElement.classList.add('fs-lock');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('fs-lock');
    };
  }, [pseudo]);

  const enter = useCallback(async () => {
    const el = ref.current as FsEl | null;
    if (!el) return;
    const doc = document as FsDoc;
    const req = el.requestFullscreen
      ? () => el.requestFullscreen({ navigationUI: 'hide' })
      : el.webkitRequestFullscreen
        ? () => el.webkitRequestFullscreen!()
        : null;
    if (!req) return setPseudo(true);
    // Algunos navegadores incrustados (webviews, iframes sin permiso) ni entran ni fallan:
    // si al poco no hay pantalla completa real, se usa la de CSS.
    const fallback = window.setTimeout(() => {
      if (!(doc.fullscreenElement ?? doc.webkitFullscreenElement)) setPseudo(true);
    }, 400);
    try {
      await req();
    } catch {
      window.clearTimeout(fallback);
      setPseudo(true);
    }
  }, [ref]);

  const exit = useCallback(async () => {
    setPseudo(false);
    const doc = document as FsDoc;
    if (doc.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    else if (doc.webkitFullscreenElement) await doc.webkitExitFullscreen?.();
  }, []);

  const active = native || pseudo;
  const toggle = useCallback(() => (active ? exit() : enter()), [active, enter, exit]);
  return { active, pseudo, enter, exit, toggle };
}
