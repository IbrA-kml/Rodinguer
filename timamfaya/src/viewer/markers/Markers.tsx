import { Line } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { DamageMarker } from '../contract';
import type { Placement } from '../usePlacements';
import { Marker, noRaycast, type Emphasis } from './Marker';

interface MarkersProps {
  markers: DamageMarker[];
  placements: Map<string, Placement>;
  selectedId: string | null;
  highlightGroup: string | null;
  onSelect: (id: string) => void;
}

/** All damage markers + the polyline linking the highlighted group. */
export function Markers({ markers, placements, selectedId, highlightGroup, onSelect }: MarkersProps) {
  const groupPath = useMemo(() => {
    if (!highlightGroup) return null;
    const pts = markers
      .filter((m) => m.group === highlightGroup)
      .map((m) => placements.get(m.id))
      .filter((p): p is Placement => !!p)
      .map((p) => p.point.clone().addScaledVector(p.normal, 0.02));
    return pts.length >= 2 ? chain(pts) : null;
  }, [markers, placements, highlightGroup]);

  return (
    <group>
      {groupPath && (
        <Line
          points={groupPath}
          color="#f5c400"
          lineWidth={3}
          dashed
          dashSize={0.08}
          gapSize={0.05}
          transparent
          opacity={0.9}
          depthTest={false}
          renderOrder={9}
          raycast={noRaycast}
        />
      )}
      {markers.map((m) => {
        const p = placements.get(m.id);
        if (!p) return null;
        const emphasis: Emphasis = !highlightGroup ? 'normal' : m.group === highlightGroup ? 'focus' : 'dim';
        return <Marker key={m.id} marker={m} placement={p} selected={m.id === selectedId} emphasis={emphasis} onSelect={onSelect} />;
      })}
    </group>
  );
}

/** Greedy nearest-neighbour ordering, so the link reads as one path instead of a zig-zag. */
function chain(points: THREE.Vector3[]): THREE.Vector3[] {
  const rest = points.slice();
  // Start from an extreme point (largest distance from the centroid).
  const c = rest.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(rest.length);
  let start = 0;
  rest.forEach((p, i) => {
    if (p.distanceToSquared(c) > rest[start].distanceToSquared(c)) start = i;
  });
  const out = [rest.splice(start, 1)[0]];
  while (rest.length) {
    const last = out[out.length - 1];
    let best = 0;
    rest.forEach((p, i) => {
      if (p.distanceToSquared(last) < rest[best].distanceToSquared(last)) best = i;
    });
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
}
