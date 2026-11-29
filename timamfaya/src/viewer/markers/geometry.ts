import * as THREE from 'three';
import type { Severidad } from '@/ficha/types';

/** Severity colours (shared with the CSS legend in viewer.css). */
export const SEVERITY_COLOR: Record<Severidad, string> = {
  alta: '#ef4444',
  media: '#f59e0b',
  baja: '#facc15',
};

export const SEVERITY_LABEL: Record<Severidad, string> = {
  alta: 'Greu',
  media: 'Moderat',
  baja: 'Lleu',
};

/**
 * Ring made of `segments` arcs with gaps (the "pending verification" ring).
 * Built once as a single indexed geometry: one draw call per marker.
 */
function segmentedRing(inner: number, outer: number, segments: number, fill = 0.6, steps = 6): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const arc = (Math.PI * 2) / segments;
  for (let s = 0; s < segments; s++) {
    const a0 = s * arc;
    const a1 = a0 + arc * fill;
    const base = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const c = Math.cos(a), sn = Math.sin(a);
      pos.push(c * inner, sn * inner, 0, c * outer, sn * outer, 0);
    }
    for (let i = 0; i < steps; i++) {
      const k = base + i * 2;
      idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Unit-radius marker parts, shared by every marker (scaled per marker in screen space). */
export const MARKER_GEOMETRY = {
  dot: new THREE.CircleGeometry(1, 32),
  halo: new THREE.CircleGeometry(1.75, 32),
  ring: new THREE.RingGeometry(1.12, 1.45, 48),
  dashedRing: segmentedRing(1.12, 1.45, 8),
  ripple: new THREE.RingGeometry(1.35, 1.5, 48),
  /** Invisible, generous tap target (fingers are ~9 mm wide). */
  hit: new THREE.CircleGeometry(2.6, 16),
  /** Unit cylinder along +Y, base at y = 0: the stalk of the selected marker. */
  stalk: new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0),
};
