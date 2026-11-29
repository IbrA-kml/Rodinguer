import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * "The car materialises" — the reconstruction's own gaussians as white-hot sparks that spiral
 * in from a storm of dust, cool to amber and then to the car's real colours, bottom-up behind a
 * stack of scanning rings, with an energy shockwave on the ground; then the real splat takes
 * over (points fade out). Purely visual, skipped with prefers-reduced-motion.
 */
const FAST = { gather: 2.4, settle: 0.4, fade: 0.8, arrive: 0.9, swirl: 1.4, points: 40_000 };
/** Precomputed demo cars: ~5 s, epic. */
const EPIC = { gather: 3.4, settle: 0.35, fade: 1.2, arrive: 1.25, swirl: 2.6, points: 90_000 };
/**
 * Small viewer inside the Rodi web: ~2.3 s and louder — a tighter, faster vortex (more turns),
 * bigger sparks, and a second shockwave + flash when the car lands.
 */
const QUICK = { gather: 1.55, settle: 0.15, fade: 0.55, arrive: 0.6, swirl: 4.2, points: 60_000 };

export type AppearVariant = 'fast' | 'epic' | 'quick';
const VARIANTS = { fast: FAST, epic: EPIC, quick: QUICK };

const vertex = /* glsl */ `
  attribute vec3 color;
  attribute float delay;
  attribute vec3 scatter;
  attribute float spin;
  uniform float uTime;
  uniform float uArrive;
  uniform float uFade;
  uniform float uSize;
  uniform float uSwirl;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float t = clamp((uTime - delay) / uArrive, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - t, 4.0);                 // ease-out quart: fast streak, soft landing
    // spiral in: start scattered, rotated around the vertical axis, and pull in
    float ang = uSwirl * spin * (1.0 - e);
    vec3 s = scatter * (1.0 - e);
    vec3 p0 = position + s;
    float c = cos(ang), si = sin(ang);
    vec3 p = vec3(c * p0.x - si * p0.z, p0.y, si * p0.x + c * p0.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float pop = 1.0 + 3.0 * (1.0 - e) * e * 4.0;       // swell while flying in
    gl_PointSize = uSize * pop * (1.0 / -mv.z);
    // white-hot -> amber -> real colour
    vec3 hot = vec3(1.0, 0.97, 0.9);
    vec3 amber = vec3(1.0, 0.62, 0.18);
    vec3 col = mix(hot, amber, smoothstep(0.0, 0.45, t));
    vColor = mix(col * 1.6, color, smoothstep(0.45, 1.0, t));
    vAlpha = smoothstep(0.0, 0.1, t) * uFade;
  }
`;
const fragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c);
    if (d > 0.25) discard;
    float core = smoothstep(0.25, 0.0, d);
    gl_FragColor = vec4(vColor, vAlpha * core * core);
  }
`;

export interface AppearFxProps {
  centers: Float32Array;
  colors: Uint8Array;
  /** Called when the splat should become visible (points still fading over it). */
  onReveal: () => void;
  /** Called when the effect is completely over. */
  onDone: () => void;
  /** Epic ~5 s composition (precomputed reconstructions). */
  slow?: boolean;
  /** Overrides `slow`: 'quick' = the short, louder one of the small viewer. */
  variant?: AppearVariant;
}

const RING_COUNT = 3;

export function AppearFx({ centers, colors, onReveal, onDone, slow = false, variant }: AppearFxProps) {
  const kind: AppearVariant = variant ?? (slow ? 'epic' : 'fast');
  const T = VARIANTS[kind];
  const quick = kind === 'quick';
  // the storm (scatter) of the epic ones; the quick one starts wider and lands harder
  slow = kind !== 'fast';
  const reduced = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const { geometry, material, top, bottom } = useMemo(() => {
    const n = Math.min(centers.length / 3, T.points);
    const step = centers.length / 3 / n;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), delay = new Float32Array(n);
    const scatter = new Float32Array(n * 3), spin = new Float32Array(n);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < n; j++) { const y = centers[Math.floor(j * step) * 3 + 1]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const span = Math.max(hi - lo, 0.5);
    for (let j = 0; j < n; j++) {
      const k = Math.floor(j * step);
      pos[j * 3] = centers[k * 3]; pos[j * 3 + 1] = centers[k * 3 + 1]; pos[j * 3 + 2] = centers[k * 3 + 2];
      for (let c = 0; c < 3; c++) col[j * 3 + c] = Math.pow(colors[k * 3 + c] / 255, 2.2); // sRGB -> linear
      const h = (pos[j * 3 + 1] - lo) / span;
      delay[j] = h * (T.gather - T.arrive) + Math.random() * (slow ? 0.55 : 0.25); // bottom-up + jitter
      // a storm of dust around and below the car, pulled in
      const a = Math.random() * Math.PI * 2, r = (slow ? 0.6 : 0.25) + Math.random() * (slow ? 1.6 : 0.6);
      scatter[j * 3] = Math.cos(a) * r;
      scatter[j * 3 + 1] = (slow ? -0.2 : -0.4) - Math.random() * (slow ? 1.2 : 0.5) + (Math.random() < 0.25 ? 1.8 : 0);
      scatter[j * 3 + 2] = Math.sin(a) * r;
      spin[j] = 0.6 + Math.random() * 0.8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('delay', new THREE.BufferAttribute(delay, 1));
    g.setAttribute('scatter', new THREE.BufferAttribute(scatter, 3));
    g.setAttribute('spin', new THREE.BufferAttribute(spin, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uFade: { value: 1 }, uArrive: { value: T.arrive }, uSwirl: { value: T.swirl },
        uSize: { value: (quick ? 30 : slow ? 22 : 26) * Math.min(window.devicePixelRatio || 1, 2) },
      },
    });
    return { geometry: g, material: m, top: hi, bottom: lo };
  }, [centers, colors, slow, quick, T]);

  const t0 = useRef<number | null>(null);
  const revealed = useRef(false);
  const done = useRef(false);
  const rings = useRef<Array<THREE.Mesh | null>>([]);
  const wave = useRef<THREE.Mesh>(null);
  const landing = useRef<THREE.Mesh>(null);
  const flash = useRef<THREE.Mesh>(null);

  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useEffect(() => {
    if (reduced) { onReveal(); onDone(); done.current = true; }
  }, [reduced, onReveal, onDone]);

  useFrame((state) => {
    if (done.current) return;
    if (t0.current === null) t0.current = state.clock.elapsedTime;
    const t = state.clock.elapsedTime - t0.current;
    material.uniforms.uTime.value = t;
    // a stack of scanning rings climbing with the points, staggered
    rings.current.forEach((ring, i) => {
      if (!ring) return;
      const k = Math.min(1, Math.max(0, (t - i * 0.22) / T.gather));
      ring.position.y = bottom + (top - bottom) * k;
      const s = 1 + 0.08 * Math.sin(t * 6 + i);
      ring.scale.set(s, s, s);
      (ring.material as THREE.MeshBasicMaterial).opacity = (0.75 - i * 0.2) * Math.sin(Math.PI * Math.min(1, k * 1.02));
    });
    // ground shockwave in the first second
    if (wave.current) {
      const k = Math.min(1, t / 1.1);
      const s = 0.2 + 3.2 * (1 - Math.pow(1 - k, 3));
      wave.current.scale.set(s, s, s);
      (wave.current.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - k);
    }
    const end = T.gather + T.settle;
    // quick: the car "lands" — a second, wider shockwave and a white flash around the body
    if (quick && landing.current && flash.current) {
      const k = Math.min(1, Math.max(0, (t - (end - 0.12)) / 0.7));
      const s = 0.6 + 4.2 * (1 - Math.pow(1 - k, 3));
      landing.current.scale.set(s, s, s);
      (landing.current.material as THREE.MeshBasicMaterial).opacity = k > 0 ? 0.9 * (1 - k) : 0;
      const f = Math.max(0, 1 - Math.abs(t - end) / 0.22);
      (flash.current.material as THREE.MeshBasicMaterial).opacity = 0.55 * f;
      flash.current.scale.setScalar(1 + 0.25 * (1 - f));
    }
    if (!revealed.current && t > end) { revealed.current = true; onReveal(); }
    if (t > end) material.uniforms.uFade.value = Math.max(0, 1 - (t - end) / T.fade);
    if (t > end + T.fade) { done.current = true; onDone(); }
  });

  if (reduced) return null;
  return (
    <group>
      <points geometry={geometry} material={material} renderOrder={20} frustumCulled={false} />
      {Array.from({ length: RING_COUNT }, (_, i) => (
        <mesh key={i} ref={(m) => { rings.current[i] = m; }} rotation={[-Math.PI / 2, 0, 0]} renderOrder={21}>
          <ringGeometry args={[2.15 + i * 0.12, 2.24 + i * 0.12, 128]} />
          <meshBasicMaterial color={i === 0 ? '#ffd27a' : '#f0ad25'} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {quick && (
        <>
          <mesh ref={landing} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} renderOrder={19}>
            <ringGeometry args={[0.95, 1.0, 128]} />
            <meshBasicMaterial color="#fff1c9" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
          </mesh>
          <mesh ref={flash} position={[0, (top + bottom) / 2, 0]} renderOrder={22}>
            <sphereGeometry args={[2.6, 32, 16]} />
            <meshBasicMaterial color="#ffe7b0" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.BackSide} />
          </mesh>
        </>
      )}
      <mesh ref={wave} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} renderOrder={19}>
        <ringGeometry args={[0.9, 1.0, 128]} />
        <meshBasicMaterial color="#ffe2a0" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
