import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { DropInViewer, LogLevel, SceneFormat } from '@mkkellogg/gaussian-splats-3d';
import { useEffect, useMemo, useState } from 'react';
import { MathUtils, type PerspectiveCamera } from 'three';

export interface SplatViewProps {
  url: string;
  /** Median camera distance to the loop centre, in SfM units (scale is arbitrary). */
  ringRadius: number;
  className?: string;
  onLoaded?: () => void;
  onError?: (message: string) => void;
}

// reconstruct.py writes z = up; three.js is y-up: rotate -90° about X.
const Z_UP_TO_Y_UP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];

function Splat({ url, onLoaded, onError }: Pick<SplatViewProps, 'url' | 'onLoaded' | 'onError'>) {
  const viewer = useMemo(
    () => new DropInViewer({
      sharedMemoryForWorkers: false, // no COOP/COEP headers on the demo server
      gpuAcceleratedSort: false,
      dynamicScene: false,
      sphericalHarmonicsDegree: 0,
      logLevel: LogLevel.None,
    }),
    [],
  );
  useEffect(() => {
    let cancelled = false;
    viewer
      .addSplatScene(url, { format: SceneFormat.Splat, showLoadingUI: false, progressiveLoad: false, rotation: Z_UP_TO_Y_UP, splatAlphaRemovalThreshold: 5 })
      .then(() => { if (!cancelled) onLoaded?.(); })
      .catch((e: unknown) => { if (!cancelled) onError?.(e instanceof Error ? e.message : String(e)); });
    return () => {
      cancelled = true;
      void viewer.dispose();
    };
  }, [viewer, url, onLoaded, onError]);
  return <primitive object={viewer} />;
}

function FitCamera({ r }: { r: number }) {
  const camera = useThree(s => s.camera) as PerspectiveCamera;
  const size = useThree(s => s.size);
  useEffect(() => {
    // The phone walked around the car at ~r, so the car fits in a sphere of ~0.8 r.
    // Frame that sphere on the narrowest side (portrait phones), from 3/4 front, slightly above.
    const vfov = MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / Math.max(size.height, 1)));
    const d = (0.8 * r) / Math.sin(Math.min(vfov, hfov) / 2);
    camera.position.set(d * 0.68, d * 0.3, d * 0.68);
    camera.near = r / 200;
    camera.far = r * 50;
    camera.updateProjectionMatrix();
  }, [camera, r, size.width, size.height]);
  return null;
}

/**
 * The customer's own car, reconstructed from the 360° video. Its scale and front/back
 * direction are not known, so it is a separate view (no damage pins on it).
 */
export default function SplatView({ url, ringRadius, className, onLoaded, onError }: SplatViewProps) {
  const r = ringRadius > 0 && Number.isFinite(ringRadius) ? ringRadius : 3;
  const [auto, setAuto] = useState(true);
  return (
    <div className={className} style={{ touchAction: 'none' }}>
      <Canvas dpr={[1, 2]} camera={{ fov: 45 }} gl={{ antialias: false, alpha: true }}>
        <FitCamera r={r} />
        <Splat url={url} onLoaded={onLoaded} onError={onError} />
        <OrbitControls
          makeDefault
          target={[0, -r * 0.12, 0]}
          enablePan={false}
          minDistance={r * 0.25}
          maxDistance={r * 6}
          autoRotate={auto}
          autoRotateSpeed={0.8}
          onStart={() => setAuto(false)}
        />
      </Canvas>
    </div>
  );
}
