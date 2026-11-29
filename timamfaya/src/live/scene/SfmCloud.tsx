import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Line, LineBasicMaterial, Quaternion,
  Vector3, type PointsMaterial,
} from 'three';
import type { SfmPreview } from '../api';

const MAX_POINTS = 6000;
const POINTS_REVEAL_S = 3;
const ACCENT = new Color('#f0ad25');

const easeOut = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** Soft round sprite so points read as glowing dots instead of squares. */
function useDotTexture() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    if (g) {
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.35, 'rgba(255,255,255,0.85)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
    }
    return new CanvasTexture(c);
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

interface CloudProps {
  sfm: SfmPreview;
  r: number;
  /** Target opacity; the cloud eases toward it (fade-out when the splat takes over). */
  opacity: number;
  reduced: boolean;
}

/** SfM sparse point cloud (car frame, z up — the parent group rotates it to y-up). */
export function PointCloud({ sfm, r, opacity, reduced }: CloudProps) {
  const tex = useDotTexture();
  const mat = useRef<PointsMaterial>(null);
  const t0 = useRef<number | null>(null);

  const geom = useMemo(() => {
    const xyz = sfm.points.xyz;
    const rgb = sfm.points.rgb ?? [];
    const n = Math.min(MAX_POINTS, Math.floor(xyz.length / 3));
    // Random order so the cloud "condenses" everywhere at once rather than sweeping by index.
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    order.forEach((src, dst) => {
      for (let k = 0; k < 3; k++) {
        pos[dst * 3 + k] = xyz[src * 3 + k];
        const c = rgb[src * 3 + k];
        // Lift dark colours a bit and warm them toward the accent: reads as light, not dirt.
        const v = c == null ? 0.8 : c / 255;
        col[dst * 3 + k] = Math.min(1, v * 0.75 + 0.18 + [ACCENT.r, ACCENT.g, ACCENT.b][k] * 0.12);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setDrawRange(0, reduced ? n : 0);
    return g;
  }, [sfm, reduced]);
  useEffect(() => () => geom.dispose(), [geom]);

  useFrame((state, dt) => {
    const n = geom.attributes.position.count;
    if (t0.current == null) t0.current = state.clock.elapsedTime;
    const t = (state.clock.elapsedTime - t0.current) / POINTS_REVEAL_S;
    geom.setDrawRange(0, reduced ? n : Math.floor(n * easeOut(t)));
    const m = mat.current;
    if (m) {
      const k = reduced ? 1 : 1 - Math.exp(-dt * 2.2);
      m.opacity += (opacity - m.opacity) * k;
      m.visible = m.opacity > 0.01;
    }
  });

  return (
    <points geometry={geom} frustumCulled={false}>
      <pointsMaterial
        ref={mat}
        map={tex}
        size={r * 0.055}
        sizeAttenuation
        vertexColors
        transparent
        opacity={0}
        depthWrite={false}
        blending={AdditiveBlending}
        alphaTest={0.02}
      />
    </points>
  );
}

interface FrustumProps {
  sfm: SfmPreview;
  r: number;
  /** Image aspect (width / height) for the frustum base; phones film portrait. */
  aspect: number;
  opacity: number;
  reduced: boolean;
  /** Fires when the "current" camera (the last one placed) changes. */
  onCurrent?: (index: number) => void;
}

const SEGS_PER_CAM = 8; // 4 apex→corner + 4 base edges
const DELAY_S = 0.9; // let the cloud start condensing first

/**
 * Camera poses as small pyramids (OpenCV camera: +z forward, +y down; q = camera→car),
 * placed one by one in chronological order with a glowing trail along the walk.
 */
export function Frustums({ sfm, r, aspect, opacity, reduced, onCurrent }: FrustumProps) {
  const lineMat = useRef<LineBasicMaterial>(null);
  const headMat = useRef<LineBasicMaterial>(null);
  const t0 = useRef<number | null>(null);
  const lastIdx = useRef(-1);
  const cb = useRef(onCurrent);
  cb.current = onCurrent;

  const n = sfm.cameras.length;
  const { frustums, trail, head, corners } = useMemo(() => {
    const s = r * 0.05;
    const h = s * 0.55;
    const w = h * Math.min(2, Math.max(0.3, aspect));
    const local = [new Vector3(-w, -h, s), new Vector3(w, -h, s), new Vector3(w, h, s), new Vector3(-w, h, s)];
    const q = new Quaternion();
    const tmp = new Vector3();
    const all = new Float32Array(n * SEGS_PER_CAM * 2 * 3);
    const trailPos = new Float32Array(Math.max(1, n) * 3);
    const perCam: Float32Array[] = [];
    sfm.cameras.forEach((cam, i) => {
      const [qw, qx, qy, qz] = cam.q;
      q.set(qx, qy, qz, qw).normalize();
      const p = new Vector3(...cam.p);
      const c = local.map(l => tmp.copy(l).applyQuaternion(q).add(p).clone());
      const segs: Vector3[] = [p, c[0], p, c[1], p, c[2], p, c[3], c[0], c[1], c[1], c[2], c[2], c[3], c[3], c[0]];
      const arr = new Float32Array(segs.length * 3);
      segs.forEach((v, k) => { arr[k * 3] = v.x; arr[k * 3 + 1] = v.y; arr[k * 3 + 2] = v.z; });
      all.set(arr, i * arr.length);
      perCam.push(arr);
      trailPos.set([p.x, p.y, p.z], i * 3);
    });
    const f = new BufferGeometry();
    f.setAttribute('position', new BufferAttribute(all, 3));
    const t = new BufferGeometry();
    t.setAttribute('position', new BufferAttribute(trailPos, 3));
    const hd = new BufferGeometry();
    hd.setAttribute('position', new BufferAttribute(new Float32Array(SEGS_PER_CAM * 2 * 3), 3));
    return { frustums: f, trail: t, head: hd, corners: perCam };
  }, [sfm, r, aspect, n]);
  // <line> clashes with the SVG JSX element in TS, so the trail is a primitive.
  const trailLine = useMemo(() => new Line(trail, new LineBasicMaterial({
    color: '#f0ad25', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending,
  })), [trail]);
  useEffect(() => () => {
    frustums.dispose(); trail.dispose(); head.dispose(); (trailLine.material as LineBasicMaterial).dispose();
  }, [frustums, trail, head, trailLine]);

  // ~4.5 s for the whole walk, whatever the number of cameras.
  const interval = Math.min(0.09, Math.max(0.025, 4.5 / Math.max(1, n)));

  useFrame((state, dt) => {
    if (t0.current == null) t0.current = state.clock.elapsedTime;
    const t = state.clock.elapsedTime - t0.current - DELAY_S;
    const shown = reduced ? n : Math.max(0, Math.min(n, Math.floor(t / interval) + 1));
    const visibleCams = t < 0 && !reduced ? 0 : shown;
    frustums.setDrawRange(0, visibleCams * SEGS_PER_CAM * 2);
    trail.setDrawRange(0, visibleCams);
    const idx = visibleCams - 1;
    if (idx !== lastIdx.current && idx >= 0) {
      lastIdx.current = idx;
      (head.attributes.position as BufferAttribute).set(corners[idx]);
      head.attributes.position.needsUpdate = true;
      cb.current?.(idx);
    }
    const k = reduced ? 1 : 1 - Math.exp(-dt * 2.2);
    for (const [m, max] of [[lineMat.current, 0.42], [trailLine.material as LineBasicMaterial, 0.85], [headMat.current, 1]] as const) {
      if (!m) continue;
      m.opacity += (opacity * max - m.opacity) * k;
      m.visible = m.opacity > 0.01;
    }
    if (headMat.current) headMat.current.visible = headMat.current.visible && idx >= 0;
  });

  return (
    <group>
      <lineSegments geometry={frustums} frustumCulled={false}>
        <lineBasicMaterial ref={lineMat} color="#ffd88a" transparent opacity={0} depthWrite={false} blending={AdditiveBlending} />
      </lineSegments>
      <primitive object={trailLine} frustumCulled={false} />
      <lineSegments geometry={head} frustumCulled={false}>
        <lineBasicMaterial ref={headMat} color="#ffffff" transparent opacity={0} depthWrite={false} />
      </lineSegments>
    </group>
  );
}
