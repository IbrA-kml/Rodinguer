import { DropInViewer, LogLevel, SceneFormat } from '@mkkellogg/gaussian-splats-3d';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import type { RealCarProps, SplatTransform } from '../contract';

/**
 * Layer of the splat objects. The main camera sees it; ContactShadows' own camera and the
 * placement raycaster (layer 0) don't, so the splat never casts a fake blob shadow nor gets
 * raycast.
 */
export const SPLAT_LAYER = 1;

const toLayer = (root: THREE.Object3D) => root.traverse((o) => o.layers.set(SPLAT_LAYER));

interface RealSplatProps {
  url: string;
  transform: SplatTransform;
  visible: boolean;
  onStatus?: RealCarProps['onStatus'];
}

/**
 * The customer's reconstructed car, inside the viewer's own scene, already moved into the
 * vehicle frame by the backend's alignment (`status.align.splat_transform`).
 * Mount with a key per (url, transform): the viewer is created once per splat.
 */
export function RealSplat({ url, transform, visible, onStatus }: RealSplatProps) {
  const camera = useThree((s) => s.camera);
  const [viewer, setViewer] = useState<DropInViewer | null>(null);
  const statusRef = useRef(onStatus);
  statusRef.current = onStatus;

  useEffect(() => {
    camera.layers.enable(SPLAT_LAYER);
  }, [camera]);

  useEffect(() => {
    let cancelled = false;
    const v = new DropInViewer({
      sharedMemoryForWorkers: false, // no COOP/COEP headers on the demo server
      gpuAcceleratedSort: false,
      dynamicScene: false,
      sphericalHarmonicsDegree: 0,
      logLevel: LogLevel.None,
    });
    toLayer(v);
    setViewer(v);
    statusRef.current?.('splat', 'loading');
    v.addSplatScene(url, {
      format: SceneFormat.Splat,
      showLoadingUI: false,
      progressiveLoad: false,
      splatAlphaRemovalThreshold: 5,
      position: transform.position,
      rotation: transform.quaternion,
      scale: [transform.scale, transform.scale, transform.scale],
    })
      .then(() => {
        if (cancelled) return;
        toLayer(v); // the splat mesh is (re)attached on load
        statusRef.current?.('splat', 'ready');
      })
      .catch((e: unknown) => {
        if (!cancelled) statusRef.current?.('splat', 'error', e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
      setViewer(null);
      void v.dispose();
    };
    // The transform is part of the mount key (see Scene); url alone re-creates here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  return viewer ? <primitive object={viewer} visible={visible} /> : null;
}
