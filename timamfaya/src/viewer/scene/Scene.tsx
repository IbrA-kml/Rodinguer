import { ContactShadows } from '@react-three/drei';
import type CameraControlsImpl from 'camera-controls';
import { Suspense, lazy, useMemo, type MutableRefObject } from 'react';
import type { Zona } from '@/ficha/types';
import { CALIB, CalibOverlay } from '../CalibOverlay';
import { fitBodyScale } from '@/personalize/body';
import type { BodyType, DamageMarker, RealCarProps } from '../contract';
import { Markers } from '../markers/Markers';
import { useCameraFocus } from '../useCameraFocus';
import { usePlacements } from '../usePlacements';
import { useZoneBoxes } from '../useZoneBoxes';
import { CarModel } from './CarModel';
import type { CarLook } from './materials';
import { useCar } from './useCar';
import { useSplatBake } from './useSplatBake';

export interface SceneProps {
  markers: DamageMarker[];
  selectedId: string | null;
  highlightGroup: string | null;
  unseenZones: Zona[];
  focusZone: Zona | null;
  paintColor?: string;
  bodyType: BodyType;
  bodyScale?: [number, number, number];
  fitBox?: { length: number; width: number; height: number };
  realCar?: RealCarProps;
  onSelect: (id: string | null) => void;
  onZoneSelect?: (zona: Zona | null) => void;
  controlsRef: MutableRefObject<CameraControlsImpl | null>;
  fitRef: MutableRefObject<number>;
  onFocus: () => void;
}

// The splat library (~300 kB gz) is only fetched when a reconstruction is shown.
const RealSplat = lazy(() => import('./RealSplat').then((m) => ({ default: m.RealSplat })));

/** Everything that depends on the loaded GLB (rendered inside <Suspense>). */
export function Scene(props: SceneProps) {
  const car = useCar();
  const { bodyScale, fitBox, realCar } = props;
  const fw = fitBox?.width, fh = fitBox?.height;
  const fitted = useMemo(
    () => (fw && fh ? fitBodyScale({ width: fw, height: fh }, car.size) : null),
    [car, fw, fh],
  );
  const boxes = useZoneBoxes(car, props.bodyType, bodyScale ?? fitted);
  const baked = useSplatBake(car, boxes, realCar);
  const mode = realCar?.mode;
  const look: CarLook = mode === 'mixt' ? 'ghost' : mode === 'real' ? 'occluder' : 'solid';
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
      <CarModel
        car={car}
        boxes={boxes}
        paintColor={props.paintColor}
        unseenZones={props.unseenZones}
        baked={baked}
        look={look}
        onZoneSelect={props.onZoneSelect}
      />
      {realCar && (
        <Suspense fallback={null}>
          <RealSplat
            key={`${realCar.splatUrl}|${JSON.stringify(realCar.transform)}`}
            url={realCar.splatUrl}
            transform={realCar.transform}
            visible={realCar.mode !== 'net'}
            onStatus={realCar.onStatus}
          />
        </Suspense>
      )}
      <Markers
        markers={props.markers}
        placements={placements}
        selectedId={props.selectedId}
        highlightGroup={props.highlightGroup}
        onSelect={props.onSelect}
      />
      {CALIB && <CalibOverlay car={car} boxes={boxes} />}
      <ContactShadows key={boxes.scale.join(',')} position={[0, 0.002, 0]} scale={12} blur={2.6} far={3} opacity={0.55} resolution={512} frames={1} />
    </>
  );
}
