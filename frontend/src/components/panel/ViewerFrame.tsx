import { Box, Car, Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChalkTitle } from '@/components/chalk/Chalk';
import { cx } from '@/lib/format';
import { useFullscreen } from '@/lib/useFullscreen';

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
  footer,
  forceMode = null,
  visualizeSince = null,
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
  footer: ReactNode;
  /** Obliga a mostrar l'esquema 2D (p. ex. mentre el client hi marca un dany). */
  forceMode?: '2d' | null;
  /**
   * Moment (ms) en què s'ha pujat un vídeo nou: el visor passa a 3D, mostra «Visualitzant
   * cotxe…» uns 10–13 s i després munta el 3D de nou (l'animació de càrrega des del principi).
   */
  visualizeSince?: number | null;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>('2d');
  // «Visualitzant cotxe…»: espera aleatòria de 10–13 s des que s'ha pujat el vídeo
  const revealAfter = useMemo(() => (visualizeSince ? 10_000 + Math.random() * 3_000 : 0), [visualizeSince]);
  const [now, setNow] = useState(() => Date.now());
  const visualizing = !!visualizeSince && (now - visualizeSince < revealAfter || !session || !videoId);
  useEffect(() => {
    if (!visualizeSince) return;
    setMode('3d');
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [visualizeSince]);
  // El 3D es carrega el primer cop que s'obre i ja no es desmunta: en tornar del 2D el render
  // segueix igual (mateixa càmera, sense tornar a carregar ni repetir l'animació).
  const [mounted3d, setMounted3d] = useState(false);
  useEffect(() => {
    if (mode === '3d') setMounted3d(true);
  }, [mode]);
  useEffect(() => {
    if (forceMode) setMode(forceMode);
  }, [forceMode]);
  const sep = MARC_3D_URL.includes('?') ? '&' : '?';
  const src =
    session && videoId
      ? `${MARC_3D_URL}${sep}s=${encodeURIComponent(session)}&v=${encodeURIComponent(videoId)}&mode=recon&embed=1`
      : null;
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(stage);
  const viewerOrigin = new URL(MARC_3D_URL, window.location.href).origin;
  // petit = cotxe + «Model real / Model 3D»; a pantalla completa, el «Combinat» sencer
  const postUi = () => frame.current?.contentWindow?.postMessage({ type: 'rodi:ui', full: fs.active }, viewerOrigin);
  useEffect(postUi, [fs.active, viewerOrigin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!onDano) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== viewerOrigin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'rodi:dano' && typeof e.data.id === 'number') onDano(e.data.id);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onDano, viewerOrigin]);

  // també amb el 3D amagat: quan hi tornes, ja enfoca el dany triat a la llista
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ type: 'rodi:focus', id: focusDano }, viewerOrigin);
  }, [focusDano, viewerOrigin]);

  return (
    <section className="viewer" aria-labelledby="viewer-title">
      <div className="viewer-head">
        <h2 id="viewer-title">
          <ChalkTitle>Vehicle</ChalkTitle>
        </h2>
        <div className="viewer-head-right">
        {mode === '3d' && src && (
          <button type="button" className="viewer-tool is-icon" onClick={fs.enter} title="Pantalla completa (Combinat)">
            <Maximize2 aria-hidden />
            <span className="sr-only">Pantalla completa</span>
          </button>
        )}
        <div className={cx('viewer-toggle', mode === '2d' && 'is-2d')} role="radiogroup" aria-label="Vista del vehicle">
          <span className="viewer-toggle-thumb" aria-hidden />
          {(
            [
              ['3d', 'Model 3D'],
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
      </div>

      <div ref={stage} className={cx('viewer-stage', fs.pseudo && 'is-pseudo-fs', fs.active && 'is-fs')} data-viewer-slot="marc-3d">
        {fs.active && (
          <button type="button" className="viewer-tool viewer-fs-exit" onClick={fs.exit}>
            <Minimize2 aria-hidden />
            <span>Surt</span>
          </button>
        )}
        {mode === '2d' && children}
        {mode === '3d' && visualizing && (
          <div className="viewer-visualizing" role="status" aria-live="polite">
            <div className="vv-scan" aria-hidden>
              <Car />
              <span className="vv-line" />
            </div>
            <p>Visualitzant cotxe…</p>
            <p className="vv-sub">Reconeixent el vehicle del vídeo 360°</p>
            <span className="vv-bar" aria-hidden>
              <span style={{ width: `${Math.min(100, ((now - (visualizeSince ?? now)) / revealAfter) * 100)}%` }} />
            </span>
          </div>
        )}
        {src && mounted3d && !visualizing && (
          <iframe
            key={visualizeSince ?? 'iframe'}
            ref={frame}
            className={cx('viewer-iframe', 'is-layer', mode === '2d' && 'is-hidden')}
            title={`Model 3D del vehicle ${plate}`}
            src={src}
            allow="fullscreen; xr-spatial-tracking"
            aria-hidden={mode === '2d'}
            tabIndex={mode === '2d' ? -1 : undefined}
            onLoad={() => {
              frame.current?.contentWindow?.postMessage({ type: 'rodi:focus', id: focusDano }, viewerOrigin);
              postUi();
            }}
          />
        )}
        {mode === '3d' && !src && !visualizing && (
          <div className="viewer-empty">
            <Box aria-hidden />
            <p>Grava un vídeo 360° per veure aquest cotxe en 3D.</p>
            <p className="viewer-empty-sub">El model es reconstrueix a partir del vídeo. Els danys apareixen a «Danys 360°».</p>
          </div>
        )}
      </div>

      <div className="viewer-foot">{footer}</div>
    </section>
  );
}
