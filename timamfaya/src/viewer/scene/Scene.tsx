import { ContactShadows } from '@react-three/drei';
import type CameraControlsImpl from 'camera-controls';
import type { MutableRefObject } from 'react';
import type { Zona } from '@/ficha/types';
import { CALIB, CalibOverlay } from '../CalibOverlay';
import type { BodyType, DamageMarker } from '../contract';
import { Markers } from '../markers/Markers';
import { useCameraFocus } from '../useCameraFocus';
import { usePlacements } from '../usePlacements';
import { useZoneBoxes } from '../useZoneBoxes';
import { CarModel } from './CarModel';
import { useCar } from './useCar';

export interface SceneProps {
  markers: DamageMarker[];
  selectedId: string | null;
  highlightGroup: string | null;
  unseenZones: Zona[];
  focusZone: Zona | null;
  paintColor?: string;
  bodyType: BodyType;
  onSelect: (id: string | null) => void;
  onZoneSelect?: (zona: Zona | null) => void;
  controlsRef: MutableRefObject<CameraControlsImpl | null>;
  fitRef: MutableRefObject<number>;
  onFocus: () => void;
}

/** Everything that depends on the loaded GLB (rendered inside <Suspense>). */
export function Scene(props: SceneProps) {
  const car = useCar();
  const boxes = useZoneBoxes(car, props.bodyType);
  const placements = usePlacements(car, boxes, props.markers);
  const selected = (props.selectedId && placements.get(props.selectedId)) || null;

  useCameraFocus({
    controlsRef: props.controlsRef,
    fitRef: props.fitRef,
    car,
    boxes,
    selected,
    focusZone: props.focusZone,
    onFocus: props.onFocus,
  });

  return (
    <>
      <CarModel car={car} boxes={boxes} paintColor={props.paintColor} unseenZones={props.unseenZones} onZoneSelect={props.onZoneSelect} />
      <Markers
        markers={props.markers}
        placements={placements}
        selectedId={props.selectedId}
        highlightGroup={props.highlightGroup}
        onSelect={props.onSelect}
      />
      {CALIB && <CalibOverlay car={car} boxes={boxes} />}
      <ContactShadows key={props.bodyType} position={[0, 0.002, 0]} scale={12} blur={2.6} far={3} opacity={0.55} resolution={512} frames={1} />
    </>
  );
}
