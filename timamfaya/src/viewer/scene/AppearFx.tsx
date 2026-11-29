import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * "The car materialises": the reconstruction's own gaussians as glowing points that rise from
 * the ground and gather into the car, bottom-up behind a scanning plane; then the real splat
 * takes over (points fade out). Purely visual, ~3 s, skipped with prefers-reduced-motion.
 */
const GATHER_S = 2.4;   // points flying in
const SETTLE_S = 0.5;   // hold, then hand over to the splat
const FADE_S = 0.8;     // points fade while the splat is already visible
const MAX_POINTS = 40_000;

const vertex = /* glsl */ `
  attribute vec3 color;
  attribute float delay;
  attribute vec3 scatter;
  uniform float uTime;
  uniform float uFade;
  uniform float uSize;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float t = clamp((uTime - delay) / 0.9, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - t, 3.0);               // ease-out cubic
    vec3 p = position + scatter * (1.0 - e);          // fly in from a scattered start
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float pop = 1.0 + 1.8 * (1.0 - e) * e * 4.0;     // brief swell while arriving
    gl_PointSize = uSize * pop * (1.0 / -mv.z);
    vColor = mix(vec3(1.0, 0.78, 0.35), color, smoothstep(0.35, 1.0, t)); // amber spark -> real colour
    vAlpha = smoothstep(0.0, 0.15, t) * uFade;
  }
`;
const fragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c);
    if (d > 0.25) discard;
    float soft = smoothstep(0.25, 0.0, d);
    gl_FragColor = vec4(vColor, vAlpha * soft);
  }
`;

export interface AppearFxProps {
  centers: Float32Array;
  colors: Uint8Array;
  /** Called when the splat should become visible (points still fading over it). */
  onReveal: () => void;
  /** Called when the effect is completely over. */
  onDone: () => void;
}

export function AppearFx({ centers, colors, onReveal, onDone }: AppearFxProps) {
  const reduced = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const { geometry, material, top, bottom } = useMemo(() => {
    const n = Math.min(centers.length / 3, MAX_POINTS);
    const step = centers.length / 3 / n;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), delay = new Float32Array(n), scatter = new Float32Array(n * 3);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < n; j++) { const y = centers[Math.floor(j * step) * 3 + 1]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const span = Math.max(hi - lo, 0.5);
    for (let j = 0; j < n; j++) {
      const k = Math.floor(j * step);
      pos[j * 3] = centers[k * 3]; pos[j * 3 + 1] = centers[k * 3 + 1]; pos[j * 3 + 2] = centers[k * 3 + 2];
      for (let c = 0; c < 3; c++) col[j * 3 + c] = Math.pow(colors[k * 3 + c] / 255, 2.2); // sRGB -> linear
      const h = (pos[j * 3 + 1] - lo) / span;
      delay[j] = h * (GATHER_S - 0.9) + Math.random() * 0.25;  // bottom-up scan + jitter
      // start scattered outward and below, like dust being pulled in
      const a = Math.random() * Math.PI * 2, r = 0.25 + Math.random() * 0.6;
      scatter[j * 3] = Math.cos(a) * r; scatter[j * 3 + 1] = -0.4 - Math.random() * 0.5; scatter[j * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('delay', new THREE.BufferAttribute(delay, 1));
    g.setAttribute('scatter', new THREE.BufferAttribute(scatter, 3));
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 }, uSize: { value: 26 * Math.min(window.devicePixelRatio || 1, 2) } },
    });
    return { geometry: g, material: m, top: hi, bottom: lo };
  }, [centers, colors]);

  const t0 = useRef<number | null>(null);
  const revealed = useRef(false);
  const done = useRef(false);
  const ring = useRef<THREE.Mesh>(null);

  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useEffect(() => {
    if (reduced) { onReveal(); onDone(); done.current = true; }
  }, [reduced, onReveal, onDone]);

  useFrame((state) => {
    if (done.current) return;
    if (t0.current === null) t0.current = state.clock.elapsedTime;
    const t = state.clock.elapsedTime - t0.current;
    material.uniforms.uTime.value = t;
    // scanning plane rising with the points
    if (ring.current) {
      const k = Math.min(1, t / GATHER_S);
      ring.current.position.y = bottom + (top - bottom) * k;
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.02));
    }
    if (!revealed.current && t > GATHER_S + SETTLE_S) { revealed.current = true; onReveal(); }
    if (t > GATHER_S + SETTLE_S) material.uniforms.uFade.value = Math.max(0, 1 - (t - GATHER_S - SETTLE_S) / FADE_S);
    if (t > GATHER_S + SETTLE_S + FADE_S) { done.current = true; onDone(); }
  });

  if (reduced) return null;
  return (
    <group>
      <points geometry={geometry} material={material} renderOrder={20} frustumCulled={false} />
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={21}>
        <ringGeometry args={[2.2, 2.32, 96]} />
        <meshBasicMaterial color="#f0ad25" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
