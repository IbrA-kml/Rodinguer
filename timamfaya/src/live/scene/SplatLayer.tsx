import { DropInViewer, LogLevel, SceneFormat } from '@mkkellogg/gaussian-splats-3d';
import { useEffect, useRef, useState } from 'react';

// reconstruct.py writes z = up; three.js is y-up: rotate -90° about X (same as SplatView).
const Z_UP_TO_Y_UP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];

interface Props {
  url: string;
  visible: boolean;
  onLoaded: (url: string) => void;
  onError: (url: string, message: string) => void;
}

/**
 * One .splat file in its own DropInViewer. The viewer is created inside the effect (not in
 * render) so StrictMode's mount/unmount/mount never reuses a disposed viewer.
 */
export function SplatLayer({ url, visible, onLoaded, onError }: Props) {
  const [viewer, setViewer] = useState<DropInViewer | null>(null);
  const cb = useRef({ onLoaded, onError });
  cb.current = { onLoaded, onError };

  useEffect(() => {
    let cancelled = false;
    const v = new DropInViewer({
      sharedMemoryForWorkers: false, // no COOP/COEP headers on the demo server
      gpuAcceleratedSort: false,
      dynamicScene: false,
      sphericalHarmonicsDegree: 0,
      logLevel: LogLevel.None,
    });
    setViewer(v);
    v.addSplatScene(url, {
      format: SceneFormat.Splat,
      showLoadingUI: false,
      progressiveLoad: false,
      rotation: Z_UP_TO_Y_UP,
      splatAlphaRemovalThreshold: 5,
    })
      .then(() => { if (!cancelled) cb.current.onLoaded(url); })
      .catch((e: unknown) => { if (!cancelled) cb.current.onError(url, e instanceof Error ? e.message : String(e)); });
    return () => {
      cancelled = true;
      setViewer(null);
      void v.dispose();
    };
  }, [url]);

  return viewer ? <primitive object={viewer} visible={visible} /> : null;
}
