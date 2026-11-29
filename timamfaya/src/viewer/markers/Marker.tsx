import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { DamageMarker } from '../contract';
import type { Placement } from '../usePlacements';
import { MARKER_GEOMETRY, SEVERITY_COLOR } from './geometry';

export type Emphasis = 'normal' | 'dim' | 'focus';

/** On-screen radius of the dot (CSS px). */
const RADIUS_PX = { sure: 9, possible: 6.5, selected: 12.5 };
/** How far the selected marker rises off the surface on its stalk (metres). */
const STALK_LIFT = 0.24;
const TAP_SLOP_PX = 6;

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
const toCam = new THREE.Vector3();

interface MarkerProps {
  marker: DamageMarker;
  placement: Placement;
  selected: boolean;
  emphasis: Emphasis;
  onSelect: (id: string) => void;
}

/**
 * One damage marker: a camera-facing disc (severity colour) with a solid (confirmed) or
 * segmented (pending) white ring, kept at a constant on-screen size. It is depth-tested
 * against the car (hidden behind it) but nudged towards the camera so it never sinks into
 * the panel it sits on. Selected: bigger, pulsing, raised on a short stalk, with a card.
 */
export function Marker({ marker, placement, selected, emphasis, onSelect }: MarkerProps) {
  const billboard = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ripple = useRef<THREE.Mesh>(null);
  const rippleMat = useRef<THREE.MeshBasicMaterial>(null);
  const stalk = useRef<THREE.Mesh>(null);
  const lift = useRef(0);

  const faint = marker.possible || !!marker.doubtful;
  const opacity = emphasis === 'focus' ? 1 : (faint ? 0.5 : 1) * (emphasis === 'dim' ? 0.35 : 1);
  const radiusPx = selected ? RADIUS_PX.selected : faint ? RADIUS_PX.possible : RADIUS_PX.sure;
  const color = SEVERITY_COLOR[marker.severity] ?? SEVERITY_COLOR.media;
  const pending = marker.status === 'pendiente_verificar';

  // Stalk orientation: unit cylinder along +Y → along the surface normal.
  const stalkQuat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(UP, placement.normal), [placement.normal]);

  useFrame((state, delta) => {
    const g = billboard.current;
    if (!g) return;
    const cam = state.camera as THREE.PerspectiveCamera;
    // Rise / sink smoothly when (de)selected.
    const goal = selected ? STALK_LIFT : 0;
    lift.current += (goal - lift.current) * Math.min(1, delta * 9);

    tmp.copy(placement.point).addScaledVector(placement.normal, lift.current);
    const dist = Math.max(0.1, cam.position.distanceTo(tmp));
    const worldPerPx = (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov ?? 30) / 2)) / Math.max(1, state.size.height);
    const r = THREE.MathUtils.clamp(radiusPx * worldPerPx, 0.012, 0.14);

    toCam.subVectors(cam.position, tmp).normalize();
    g.position.copy(tmp).addScaledVector(toCam, r * 1.6);
    g.quaternion.copy(cam.quaternion);
    g.scale.setScalar(r);

    if (selected) {
      const t = state.clock.elapsedTime;
      ring.current?.scale.setScalar(1 + 0.1 * Math.sin(t * 4));
      const phase = (t * 0.9) % 1;
      ripple.current?.scale.setScalar(1 + phase * 1.6);
      if (rippleMat.current) rippleMat.current.opacity = 0.55 * (1 - phase) * opacity;
    } else {
      ring.current?.scale.setScalar(1);
    }
    const s = stalk.current;
    if (s) {
      s.visible = lift.current > 0.01;
      const w = Math.max(0.004, r * 0.14);
      s.scale.set(w, lift.current, w);
    }
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > TAP_SLOP_PX) return;
    onSelect(marker.id);
  };
  const setCursor = (e: ThreeEvent<PointerEvent>, c: string) => {
    const el = (e.nativeEvent.target as HTMLElement | null) ?? null;
    if (el?.style) el.style.cursor = c;
  };

  const order = selected ? 30 : emphasis === 'focus' ? 20 : 10;
  const mat = { transparent: true, depthWrite: false, toneMapped: false } as const;

  return (
    <group>
      <mesh ref={stalk} geometry={MARKER_GEOMETRY.stalk} position={placement.point} quaternion={stalkQuat} visible={false} renderOrder={order} raycast={noRaycast}>
        <meshBasicMaterial {...mat} color="#ffffff" opacity={0.9 * opacity} />
      </mesh>
      <group ref={billboard}>
        <mesh geometry={MARKER_GEOMETRY.halo} renderOrder={order} raycast={noRaycast}>
          <meshBasicMaterial {...mat} color="#0b0d10" opacity={0.32 * opacity} />
        </mesh>
        <mesh ref={ring} geometry={pending ? MARKER_GEOMETRY.dashedRing : MARKER_GEOMETRY.ring} renderOrder={order + 1} raycast={noRaycast}>
          <meshBasicMaterial {...mat} color="#ffffff" opacity={opacity} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={MARKER_GEOMETRY.dot} renderOrder={order + 2} raycast={noRaycast}>
          <meshBasicMaterial {...mat} color={color} opacity={opacity} />
        </mesh>
        {selected && (
          <mesh ref={ripple} geometry={MARKER_GEOMETRY.ripple} renderOrder={order} raycast={noRaycast}>
            <meshBasicMaterial ref={rippleMat} {...mat} color={color} opacity={0} />
          </mesh>
        )}
        {/* Invisible tap target: draws nothing but is raycast by R3F events. */}
        <mesh
          geometry={MARKER_GEOMETRY.hit}
          renderOrder={order}
          onClick={onClick}
          onPointerOver={(e) => setCursor(e, 'pointer')}
          onPointerOut={(e) => setCursor(e, '')}
        >
          <meshBasicMaterial colorWrite={false} depthWrite={false} transparent opacity={0} />
        </mesh>
        {selected && (
          <Html position={[2.2, 0, 0]} zIndexRange={[40, 0]} style={{ pointerEvents: 'none' }}>
            <div className="v3d-card">
              {marker.thumbUrl ? <img src={marker.thumbUrl} alt="" loading="lazy" draggable={false} /> : null}
              <span className="v3d-card-label">
                <i className={`v3d-dot sev-${marker.severity}`} aria-hidden />
                {marker.label}
              </span>
              {pending && <span className="v3d-card-meta">Pendent de verificar</span>}
              {marker.possible && <span className="v3d-card-meta">Possible</span>}
              {marker.doubtful && <span className="v3d-card-meta">Ubicació dubtosa</span>}
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

export const noRaycast = () => null;
