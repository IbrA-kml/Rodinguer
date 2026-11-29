import { Box } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChalkTitle } from '@/components/chalk/Chalk';
import { cx } from '@/lib/format';

/**
 * Visor 3D de Timamfaya (rama render-wow): la API de IA lo sirve en /demo/3d/. Se abre con el
 * render de la reconstrucción del vídeo 360° («El teu cotxe», ?mode=recon) en modo incrustado
 * (?embed=1): solo el 3D, sin su lista de daños; los daños van en «Daños 360°» del panel.
 * Al tocar un daño en el 3D llega {type:'rodi:dano', id}; al elegir uno en la lista se envía
 * {type:'rodi:focus', id}. VITE_MARC_3D_URL cambia la URL del visor.
 */
const MARC_3D_URL = (import.meta.env.VITE_MARC_3D_URL || '/demo/3d/').trim();

type Mode = '3d' | '2d';

/**
 * Marco negro del visor del vehículo. Preparado para montar la escena 3D de Marc
 * (iframe con ?matricula=) y, mientras tanto, el esquema técnico 2D con los pines de ficha.json.
 */
export function ViewerFrame({
  plate,
  session = null,
  videoId = null,
  onDano,
  focusDano = null,
  bay = null,
  footer,
  children,
}: {
  plate: string;
  /** Sesión de la IA y vídeo 360° del coche: con los dos, el 3D muestra su reconstrucción y sus daños. */
  session?: string | null;
  videoId?: string | null;
  /** Daño tocado en el 3D (id de ficha.json). */
  onDano?: (id: number) => void;
  /** Daño elegido en la lista del panel: el 3D lo enfoca. */
  focusDano?: number | null;
  /** Box del taller (bolsa de trabajo): se pinta en el suelo del esquema 2D. */
  bay?: number | null;
  footer: ReactNode;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>(videoId ? '3d' : '2d');
  const sep = MARC_3D_URL.includes('?') ? '&' : '?';
  const src =
    session && videoId
      ? `${MARC_3D_URL}${sep}s=${encodeURIComponent(session)}&v=${encodeURIComponent(videoId)}&mode=recon&embed=1`
      : null;
  const frame = useRef<HTMLIFrameElement>(null);
  const viewerOrigin = new URL(MARC_3D_URL, window.location.href).origin;

  useEffect(() => {
    if (!onDano) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== viewerOrigin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'rodi:dano' && typeof e.data.id === 'number') onDano(e.data.id);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onDano, viewerOrigin]);

  useEffect(() => {
    if (mode === '3d') frame.current?.contentWindow?.postMessage({ type: 'rodi:focus', id: focusDano }, viewerOrigin);
  }, [focusDano, mode, viewerOrigin]);

  return (
    <section className="viewer" aria-labelledby="viewer-title">
      <div className="viewer-head">
        <h2 id="viewer-title">
          <ChalkTitle>Vehículo</ChalkTitle>
        </h2>
        <div className={cx('viewer-toggle', mode === '2d' && 'is-2d')} role="radiogroup" aria-label="Vista del vehículo">
          <span className="viewer-toggle-thumb" aria-hidden />
          {(
            [
              ['3d', 'Modelo 3D'],
              ['2d', 'Esquema 2D'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              className={cx(mode === m && 'is-on')}
              onClick={() => setMode(m)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="viewer-stage" data-viewer-slot="marc-3d">
        {mode === '2d' ? (
          <>
            {/* Suelo del box: líneas amarillas y negras a los lados y el número pintado */}
            <div className="viewer-floor" aria-hidden>
              <span className="floor-line is-left" />
              <span className="floor-line is-right" />
              {bay != null && <span className="floor-bay">BOX {String(bay).padStart(2, '0')}</span>}
            </div>
            {children}
          </>
        ) : src ? (
          <iframe
            ref={frame}
            className="viewer-iframe"
            title={`Modelo 3D del vehículo ${plate}`}
            src={src}
            allow="fullscreen; xr-spatial-tracking"
            onLoad={() => frame.current?.contentWindow?.postMessage({ type: 'rodi:focus', id: focusDano }, viewerOrigin)}
          />
        ) : (
          <div className="viewer-empty">
            <Box aria-hidden />
            <p>Graba el vídeo 360° para ver este coche en 3D.</p>
            <p className="viewer-empty-sub">El render se reconstruye a partir del vídeo; los daños salen en «Daños 360°».</p>
          </div>
        )}
      </div>

      <div className="viewer-foot">{footer}</div>
    </section>
  );
}
