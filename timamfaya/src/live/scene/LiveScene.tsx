import { Canvas } from '@react-three/fiber';
import type { SfmPreview } from '../api';
import { CameraRig, type ScenePhase } from './CameraRig';
import { Frustums, PointCloud } from './SfmCloud';
import { SplatSwap } from './SplatSwap';

export interface LiveSceneProps {
  phase: ScenePhase;
  sfm: SfmPreview | null;
  /** Splat to show: latest checkpoint while training, model.splat when done. */
  splatUrl: string | null;
  /** True once at least one splat is on screen (fades the cloud out). */
  splatShown: boolean;
  ringRadius: number;
  aspect: number;
  reduced: boolean;
  onSplatShown?: (url: string) => void;
  onSplatError?: (message: string) => void;
  onCurrentCamera?: (index: number) => void;
  className?: string;
}

/**
 * One persistent canvas for the 3D part of the live page, so the point cloud, the camera
 * walk and the splats morph into each other instead of swapping canvases.
 * The car frame is z-up; the SfM group is rotated −90° about X (the splat loader applies
 * the same rotation itself, see SplatLayer).
 */
export default function LiveScene(p: LiveSceneProps) {
  const r = p.ringRadius > 0 && Number.isFinite(p.ringRadius) ? p.ringRadius : 3;
  const cloudOpacity = p.phase === 'sfm' ? 1 : p.splatShown ? 0 : 0.55;
  const frustumOpacity = p.phase === 'sfm' ? 1 : p.phase === 'splat' ? (p.splatShown ? 0.25 : 0.7) : 0;
  return (
    <div className={p.className} style={{ touchAction: 'none' }}>
      <Canvas dpr={[1, 2]} camera={{ fov: 45 }} gl={{ antialias: false, alpha: true, powerPreference: 'high-performance' }}>
        <CameraRig r={r} phase={p.phase} reduced={p.reduced} />
        {p.sfm && (
          <group rotation={[-Math.PI / 2, 0, 0]}>
            <PointCloud sfm={p.sfm} r={r} opacity={cloudOpacity} reduced={p.reduced} />
            <Frustums
              sfm={p.sfm}
              r={r}
              aspect={p.aspect}
              opacity={frustumOpacity}
              reduced={p.reduced}
              onCurrent={p.onCurrentCamera}
            />
          </group>
        )}
        <SplatSwap url={p.splatUrl} onShown={p.onSplatShown} onError={p.onSplatError} />
      </Canvas>
    </div>
  );
}
