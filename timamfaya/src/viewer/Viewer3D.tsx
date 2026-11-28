import { AdaptiveDpr, useProgress } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import type CameraControlsImpl from 'camera-controls';
import { Pause, RotateCw, Scan, ZoomIn, ZoomOut } from 'lucide-react';
import { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CALIB, CalibLegend } from './CalibOverlay';
import { CAMERA_VIEW_KEYS, CAMERA_VIEWS, presetPose, type CameraView } from './camera';
import type { Viewer3DProps } from './contract';
import { ErrorBoundary, hasWebGL } from './ErrorBoundary';
import { SEVERITY_LABEL } from './markers/geometry';
import { Controls } from './scene/Controls';
import { Scene } from './scene/Scene';
import { StudioLights } from './scene/StudioLights';
import '@/styles/viewer.css';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

const FALLBACK = (
  <div className="v3d-fallback" role="alert">
    <strong>No s'ha pogut mostrar el cotxe en 3D.</strong>
    <span>El navegador no admet WebGL o el model no s'ha pogut carregar. Els danys continuen disponibles a la llista.</span>
  </div>
);

/**
 * Timamfaya 3D viewer: every damage found by the 360° AI on a 3D car (where, severity,
 * confirmed vs pending), tap → evidence. Default export so the UI can lazy() it.
 */
export default function Viewer3D(props: Viewer3DProps) {
  const {
    markers,
    selectedId = null,
    highlightGroup = null,
    unseenZones,
    focusZone = null,
    paintColor,
    bodyType = 'sedan',
    onSelect,
    onZoneSelect,
    className,
  } = props;

  const controlsRef = useRef<CameraControlsImpl | null>(null);
  const fitRef = useRef(9);
  const [autoRotate, setAutoRotate] = useState(false);
  const [view, setView] = useState<CameraView | null>('inicial');
  const webgl = useMemo(hasWebGL, []);
  const { progress, active } = useProgress();

  const stopAuto = useCallback(() => {
    setAutoRotate(false);
    setView(null);
  }, []);

  const goTo = (v: CameraView) => {
    const c = controlsRef.current;
    if (!c) return;
    setView(v);
    setAutoRotate(false);
    const { position: p, target: t } = presetPose(v, fitRef.current);
    void c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, true);
  };

  const select = useCallback((id: string | null) => onSelect?.(id), [onSelect]);
  const unseen = unseenZones ?? EMPTY;
  const hasPending = markers.some((m) => m.status === 'pendiente_verificar');

  return (
    <div className={cx('v3d', className)}>
      {webgl ? (
        <ErrorBoundary fallback={FALLBACK}>
          <div className="v3d-stage">
            <Canvas
              dpr={[1, 2]}
              performance={{ min: 0.5, debounce: 250 }}
              camera={{ fov: 30, near: 0.05, far: 100, position: [6, 3.4, 6.5] }}
              gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.9, powerPreference: 'high-performance' }}
              onPointerMissed={(e) => {
                if (e.type === 'click') select(null);
              }}
            >
              <AdaptiveDpr />
              <StudioLights />
              <Suspense fallback={null}>
                <Scene
                  markers={markers}
                  selectedId={selectedId}
                  highlightGroup={highlightGroup}
                  unseenZones={unseen}
                  focusZone={focusZone}
                  paintColor={paintColor}
                  bodyType={bodyType}
                  onSelect={select}
                  onZoneSelect={onZoneSelect}
                  controlsRef={controlsRef}
                  fitRef={fitRef}
                  onFocus={stopAuto}
                />
              </Suspense>
              <Controls controlsRef={controlsRef} fitRef={fitRef} autoRotate={autoRotate} onUserMove={stopAuto} />
            </Canvas>
          </div>
        </ErrorBoundary>
      ) : (
        FALLBACK
      )}

      {webgl && active && progress < 100 && (
        <div className="v3d-loading" role="status">
          <span className="v3d-spinner" aria-hidden />
          Carregant el model 3D… {Math.round(progress)} %
        </div>
      )}

      <div className="v3d-toolbar" role="toolbar" aria-label="Controls de la càmera">
        <div className="v3d-views" role="group" aria-label="Vistes">
          {CAMERA_VIEW_KEYS.map((v) => (
            <button key={v} type="button" className={cx(view === v && 'is-active')} aria-pressed={view === v} onClick={() => goTo(v)}>
              {CAMERA_VIEWS[v].label}
            </button>
          ))}
        </div>
        <div className="v3d-actions">
          <button
            type="button"
            className={cx('v3d-icon', autoRotate && 'is-active')}
            aria-pressed={autoRotate}
            aria-label={autoRotate ? 'Atura el gir automàtic' : 'Gir automàtic 360°'}
            title={autoRotate ? 'Atura el gir automàtic' : 'Gir automàtic 360°'}
            onClick={() => {
              setView(null);
              setAutoRotate((a) => !a);
            }}
          >
            {autoRotate ? <Pause size={16} /> : <RotateCw size={16} />}
          </button>
          <button type="button" className="v3d-icon" aria-label="Apropa" title="Apropa" onClick={() => void controlsRef.current?.dolly(1, true)}>
            <ZoomIn size={16} />
          </button>
          <button type="button" className="v3d-icon" aria-label="Allunya" title="Allunya" onClick={() => void controlsRef.current?.dolly(-1, true)}>
            <ZoomOut size={16} />
          </button>
          <button type="button" className="v3d-icon" aria-label="Restableix la càmera" title="Restableix la càmera" onClick={() => goTo('inicial')}>
            <Scan size={16} />
          </button>
        </div>
      </div>

      <ul className="v3d-legend" aria-label="Llegenda">
        {(['alta', 'media', 'baja'] as const).map((s) => (
          <li key={s}>
            <i className={`v3d-dot sev-${s}`} aria-hidden />
            {SEVERITY_LABEL[s]}
          </li>
        ))}
        {hasPending && (
          <li>
            <i className="v3d-dot is-pending" aria-hidden />
            Pendent
          </li>
        )}
        {unseen.length > 0 && (
          <li>
            <i className="v3d-swatch-unseen" aria-hidden />
            No revisat
          </li>
        )}
      </ul>

      {CALIB && <CalibLegend />}
    </div>
  );
}

const EMPTY: never[] = [];
