import { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import CameraControlsImpl from 'camera-controls';
import { useEffect, useRef, type MutableRefObject } from 'react';
import { CAR_FIT_RADIUS, fitDistance, presetPose } from '../camera';

interface ControlsProps {
  controlsRef: MutableRefObject<CameraControlsImpl | null>;
  /** Distance that frames the whole car on the current viewport (kept up to date here). */
  fitRef: MutableRefObject<number>;
  autoRotate: boolean;
  onUserMove: () => void;
}

/** Touch-friendly orbit controls: 1 finger orbit, 2 fingers pinch-zoom, no pan, no going under the car. */
export function Controls({ controlsRef, fitRef, autoRotate, onUserMove }: ControlsProps) {
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  /** Until the user moves the camera, keep re-fitting the initial pose on every resize. */
  const moved = useRef(false);

  useEffect(() => {
    fitRef.current = Math.min(Math.max(fitDistance(CAR_FIT_RADIUS, camera, size.width, size.height), 5), 16);
    const c = controlsRef.current;
    if (!c) return;
    c.maxDistance = fitRef.current * 1.6;
    if (!moved.current) {
      const { position: p, target: t } = presetPose('inicial', fitRef.current);
      void c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, false);
    }
  }, [size.width, size.height, camera, fitRef, controlsRef]);

  useEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    c.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    c.mouseButtons.middle = CameraControlsImpl.ACTION.DOLLY;
    c.mouseButtons.wheel = CameraControlsImpl.ACTION.DOLLY;
    c.touches.one = CameraControlsImpl.ACTION.TOUCH_ROTATE;
    c.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    c.touches.three = CameraControlsImpl.ACTION.NONE;
    const stop = () => {
      moved.current = true;
      onUserMove();
    };
    c.addEventListener('controlstart', stop);
    return () => c.removeEventListener('controlstart', stop);
  }, [controlsRef, onUserMove]);

  useFrame((_, delta) => {
    if (autoRotate) controlsRef.current?.rotate(delta * 0.35, 0, false);
  });

  return (
    <CameraControls
      ref={controlsRef}
      makeDefault
      regress
      minDistance={1.2}
      maxDistance={18}
      minPolarAngle={0}
      maxPolarAngle={Math.PI / 2 - 0.02}
      smoothTime={0.35}
      draggingSmoothTime={0.08}
      dollyToCursor={false}
    />
  );
}
