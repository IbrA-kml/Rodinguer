import { Box } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ChalkTitle } from '@/components/chalk/Chalk';
import { cx } from '@/lib/format';

/**
 * Visor 3D de Timamfaya (rama render-wow): la API de IA lo sirve en /demo/3d/ y reconstruye
 * el coche del vídeo 360° con los daños encima (?s=<sesión>&v=<vídeo>). VITE_MARC_3D_URL lo
 * cambia por otra URL.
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
  bay = null,
  footer,
  children,
}: {
  plate: string;
  /** Sesión de la IA y vídeo 360° del coche: con los dos, el 3D muestra su reconstrucción y sus daños. */
  session?: string | null;
  videoId?: string | null;
  /** Box del taller (bolsa de trabajo): se pinta en el suelo del esquema 2D. */
  bay?: number | null;
  footer: ReactNode;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>(videoId ? '3d' : '2d');
  const sep = MARC_3D_URL.includes('?') ? '&' : '?';
  const src =
    session && videoId
      ? `${MARC_3D_URL}${sep}s=${encodeURIComponent(session)}&v=${encodeURIComponent(videoId)}`
      : `${MARC_3D_URL}${sep}matricula=${encodeURIComponent(plate)}`;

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
        ) : MARC_3D_URL ? (
          <iframe
            className="viewer-iframe"
            title={`Modelo 3D del vehículo ${plate}`}
            src={src}
            allow="fullscreen; xr-spatial-tracking"
          />
        ) : (
          <div className="viewer-empty">
            <Box aria-hidden />
            <p>El modelo 3D todavía no está conectado.</p>
            <p className="viewer-empty-sub">Los daños se ven en el esquema 2D mientras tanto.</p>
          </div>
        )}
      </div>

      <div className="viewer-foot">{footer}</div>
    </section>
  );
}
