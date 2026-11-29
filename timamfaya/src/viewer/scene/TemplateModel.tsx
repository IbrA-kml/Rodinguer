import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { applyLook, type CarLook } from './materials';
import type { TemplateCar } from './useTemplateCar';

const TAP_SLOP_PX = 6;
const HEX_RE = /^#?[0-9a-f]{3}([0-9a-f]{3})?$/i;

interface TemplateModelProps {
  tpl: TemplateCar;
  /** Baked colours aligned with tpl.meshes (null = template look / manual paint). */
  colors: Float32Array[] | null;
  paintColor?: string;
  look: CarLook;
  /** Tap on the template (the ray of the tap, for zone picking on the hidden sedan). */
  onTap?: (ray: THREE.Ray, point: THREE.Vector3) => void;
}

/** Base colours with the paint vertices replaced by a manual paint colour. */
function paintedBase(tpl: TemplateCar, hex: string | undefined): Float32Array[] {
  const h = hex?.trim();
  if (!h || !HEX_RE.test(h)) return tpl.base;
  const c = new THREE.Color(h.startsWith('#') ? h : `#${h}`); // linear (colour management on)
  return tpl.base.map((base, mi) => {
    const out = base.slice();
    const paint = tpl.paint[mi];
    for (let i = 0; i < paint.length; i++) {
      if (!paint[i]) continue;
      out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b;
    }
    return out;
  });
}

/** A clean template from the library, coloured per vertex. */
export function TemplateModel({ tpl, colors, paintColor, look, onTap }: TemplateModelProps) {
  const manual = useMemo(() => paintedBase(tpl, paintColor), [tpl, paintColor]);
  const shown = colors ?? manual;

  useEffect(() => {
    tpl.meshes.forEach((mesh, i) => {
      const arr = shown[i];
      if (!arr) return;
      const attr = mesh.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (attr?.array !== arr) mesh.geometry.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    });
  }, [tpl, shown]);

  useEffect(() => {
    for (const mesh of tpl.meshes) applyLook(mesh, look);
  }, [tpl, look]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation(); // markers behind the car must not receive this tap
    if (e.delta > TAP_SLOP_PX) return; // orbit drag
    onTap?.(e.ray, e.point);
  };

  return <primitive object={tpl.root} onClick={onClick} />;
}
