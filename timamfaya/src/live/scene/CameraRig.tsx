import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three';

export type ScenePhase = 'sfm' | 'splat' | 'done';

interface Props {
  r: number;
  phase: ScenePhase;
  reduced: boolean;
}

interface Move { t0: number; dur: number; from: Spherical; to: Spherical; sweep: number }

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Slow automatic orbit + one cinematic move per phase change:
 *  - sfm:   glide in from high above while the cloud condenses (cameras ring must fit);
 *  - splat: settle closer, the car fills the frame;
 *  - done:  a wide sweeping arc that lands on the 3/4 front view.
 * Touching the scene cancels the move and hands control to the user.
 */
export function CameraRig({ r, phase, reduced }: Props) {
  const camera = useThree(s => s.camera) as PerspectiveCamera;
  const size = useThree(s => s.size);
  const target = useRef(new Vector3(0, -r * 0.12, 0));
  const move = useRef<Move | null>(null);
  const [userDriven, setUserDriven] = useState(false);
  const [moving, setMoving] = useState(false);
  const placed = useRef(false);

  useEffect(() => { target.current.set(0, -r * 0.12, 0); }, [r]);

  // Distance that frames a sphere of radius `k·r` on the narrowest side (portrait phones).
  const fitDist = (k: number) => {
    const vfov = MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / Math.max(size.height, 1)));
    return (k * r) / Math.sin(Math.max(0.2, Math.min(vfov, hfov)) / 2);
  };

  useEffect(() => {
    camera.near = r / 200;
    camera.far = r * 60;
    camera.updateProjectionMatrix();
    const dEnd = phase === 'sfm' ? fitDist(1.2) : fitDist(0.8);
    const polEnd = phase === 'sfm' ? 1.0 : 1.18; // radians from +y
    const to = new Spherical(dEnd, polEnd, 0);
    const cur = new Spherical().setFromVector3(camera.position.clone().sub(target.current));
    if (!placed.current) {
      // First frame: start high and far, looking down on the scene.
      placed.current = true;
      cur.set(dEnd * 1.6, 0.35, Math.PI * 0.25);
      camera.position.setFromSpherical(cur).add(target.current);
      camera.lookAt(target.current);
    }
    to.theta = cur.theta;
    if (reduced) {
      camera.position.setFromSpherical(to).add(target.current);
      move.current = null;
      setMoving(false);
      return;
    }
    if (phase === 'done') {
      // Back up and rise first, then the sweep brings it down onto the model.
      const from = cur.clone();
      from.radius = Math.max(cur.radius, dEnd * 1.7);
      from.phi = Math.min(cur.phi, 0.55);
      move.current = { t0: -1, dur: 3.6, from, to, sweep: Math.PI * 0.9 };
    } else {
      move.current = { t0: -1, dur: phase === 'sfm' ? 4.2 : 2.6, from: cur, to, sweep: phase === 'sfm' ? 0.6 : 0.3 };
    }
    setUserDriven(false);
    setMoving(true);
    // fitDist depends on size/camera/r, captured at phase change on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, r, reduced, camera]);

  useFrame(state => {
    const m = move.current;
    if (!m || userDriven) return;
    if (m.t0 < 0) m.t0 = state.clock.elapsedTime;
    const t = Math.min(1, (state.clock.elapsedTime - m.t0) / m.dur);
    const e = easeInOut(t);
    const s = new Spherical(
      MathUtils.lerp(m.from.radius, m.to.radius, e),
      MathUtils.lerp(m.from.phi, m.to.phi, e),
      m.from.theta + m.sweep * e,
    );
    camera.position.setFromSpherical(s).add(target.current);
    camera.lookAt(target.current);
    if (t >= 1) { move.current = null; setMoving(false); }
  });

  return (
    <OrbitControls
      makeDefault
      target={target.current}
      enablePan={false}
      enableDamping
      minDistance={r * 0.25}
      maxDistance={r * 8}
      autoRotate={!reduced && !moving && !userDriven}
      autoRotateSpeed={phase === 'done' ? 0.7 : 0.45}
      onStart={() => { move.current = null; setMoving(false); setUserDriven(true); }}
    />
  );
}
