import { Bvh } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type * as THREE from 'three';
import type { Zona } from '@/ficha/types';
import { ZONE_SPECS, type ZoneHost } from '@/ficha/zones';
import type { ZoneBoxes } from '../useZoneBoxes';
import { pickZone, zonesOfHost } from '../zonePick';
import type { BakeResult } from './bakeColors';
import { applyLook, applyPaint, carMaterialData, setBakedColors, type CarLook } from './materials';
import { hostOfMesh, type LoadedCar } from './useCar';

const TAP_SLOP_PX = 6;

interface CarModelProps {
  car: LoadedCar;
  boxes: ZoneBoxes;
  paintColor?: string;
  unseenZones: Zona[];
  /** Reconstruction colours for the body paint (null = paint colour). */
  baked?: BakeResult | null;
  /** How the car is drawn next to the reconstruction splat. */
  look?: CarLook;
  onZoneSelect?: (zona: Zona | null) => void;
}

/**
 * Hosts that read as "not reviewed": every whole-panel zone on that host is unseen.
 * Strip zones (vRange, the sills) never tint a whole door; split bumpers need all thirds.
 */
function unseenHosts(car: LoadedCar, unseen: Zona[]): Set<ZoneHost> {
  const set = new Set(unseen);
  const out = new Set<ZoneHost>();
  for (const host of car.hosts.keys()) {
    const panelZones = zonesOfHost(host).filter((z) => !ZONE_SPECS[z].vRange);
    if (panelZones.length && panelZones.every((z) => set.has(z))) out.add(host);
  }
  return out;
}

/** The car itself: paint, "not reviewed" hatch, BVH-accelerated picking of zones. */
export function CarModel({ car, boxes, paintColor, unseenZones, baked = null, look = 'solid', onZoneSelect }: CarModelProps) {
  useEffect(() => {
    for (const mesh of car.meshes) {
      setBakedColors(mesh, baked?.colors.get(mesh) ?? null);
      applyPaint(mesh.material as THREE.Material, paintColor);
    }
  }, [car, paintColor, baked]);

  useEffect(() => {
    for (const mesh of car.meshes) applyLook(mesh, look);
  }, [car, look]);

  const unseenKey = [...unseenZones].sort().join(',');
  const tinted = useMemo(() => unseenHosts(car, unseenKey ? (unseenKey.split(',') as Zona[]) : []), [car, unseenKey]);
  useEffect(() => {
    for (const mesh of car.meshes) {
      const host = hostOfMesh(mesh);
      carMaterialData(mesh.material as THREE.Material).hatch.value = host && tinted.has(host) ? 1 : 0;
    }
  }, [car, tinted]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    // Nearest hit is the car: markers behind it must not receive this tap.
    e.stopPropagation();
    if (e.delta > TAP_SLOP_PX) return; // it was an orbit drag
    onZoneSelect?.(pickZone(hostOfMesh(e.object), e.point, boxes));
  };

  return (
    <Bvh firstHitOnly>
      <primitive object={car.root} onClick={onClick} />
    </Bvh>
  );
}
