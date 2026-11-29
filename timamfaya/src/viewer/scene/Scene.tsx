import { ContactShadows } from '@react-three/drei';
import type CameraControlsImpl from 'camera-controls';
import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import type { Zona } from '@/ficha/types';
import { CALIB, CalibOverlay } from '../CalibOverlay';
import { fitBodyScale } from '@/personalize/body';
import type { BodyType, DamageMarker, RealCarProps, SplatTransform, ViewerTemplate } from '../contract';
import { Markers } from '../markers/Markers';
import { useProjectedPlacements } from '../projectPins';
import { useCameraFocus } from '../useCameraFocus';
import { usePlacements } from '../usePlacements';
import { useZoneBoxes } from '../useZoneBoxes';
import { pickZone } from '../zonePick';
import type { BakeResult } from './bakeColors';
import type { BakeTarget } from './bakeFrames';
import { CarModel } from './CarModel';
import { carMaterialData, type CarLook } from './materials';
import { TemplateModel } from './TemplateModel';
import { hostOfMesh, useCar } from './useCar';
import { useCleanSplat } from './useCleanSplat';
import { useColorBake } from './useSplatBake';
import { ensureBvh, useTemplateCar } from './useTemplateCar';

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
  template?: ViewerTemplate | null;
  onSelect: (id: string | null) => void;
  onZoneSelect?: (zona: Zona | null) => void;
  controlsRef: MutableRefObject<CameraControlsImpl | null>;
  fitRef: MutableRefObject<number>;
  onFocus: () => void;
}

// The splat library (~300 kB gz) is only fetched when a reconstruction is shown.
import { HoleOverlay } from './HoleOverlay';
import { AppearFx } from './AppearFx';
const RealSplat = lazy(() => import('./RealSplat').then((m) => ({ default: m.RealSplat })));
/** The cleaned splat is written in the viewer frame already. */
const IDENTITY: SplatTransform = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 };

/** A template GLB that fails to load falls back to the sedan instead of killing the viewer. */
class TemplateBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn('[timamfaya] template failed to load, showing the sedan', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Visible car = the chosen template; the part-segmented sedan when it is the template (or none). */
export function Scene(props: SceneProps) {
  const t = props.template;
  const url = t && !t.partsZones ? t.url : null;
  if (!url) return <SceneBody {...props} templateUrl={null} />;
  return (
    <TemplateBoundary key={url} fallback={<SceneBody {...props} templateUrl={null} />}>
      <SceneBody {...props} templateUrl={url} />
    </TemplateBoundary>
  );
}

/** Sane range of the hidden sedan's per-axis scale when matched to another template. */
const REF_MIN = 0.6;
const REF_MAX = 1.6;
const clampRef = (v: number) => (Number.isFinite(v) && v > 0 ? Math.min(REF_MAX, Math.max(REF_MIN, v)) : 1);

const tapCaster = Object.assign(new THREE.Raycaster(), { firstHitOnly: true });

/** Everything that depends on the loaded GLBs (rendered inside <Suspense>). */
function SceneBody(props: SceneProps & { templateUrl: string | null }) {
  const car = useCar();
  const tpl = useTemplateCar(props.templateUrl);
  const { bodyScale, fitBox, realCar, onZoneSelect } = props;
  const fw = fitBox?.width, fh = fitBox?.height;

  // Template: scaled to the measured box (same clamped rule as the sedan), else as authored.
  const tplScale = useMemo<[number, number, number] | null>(() => {
    if (!tpl) return null;
    const s: [number, number, number] = fw && fh ? fitBodyScale({ width: fw, height: fh }, tpl.size) : [1, 1, 1];
    tpl.root.scale.set(...s);
    tpl.root.updateMatrixWorld(true);
    return s;
  }, [tpl, fw, fh]);
  // Hidden sedan (zones + pins) matched to the visible template's box.
  const refScale = useMemo<[number, number, number] | null>(
    () =>
      tpl && tplScale
        ? [
            clampRef((tpl.size.width * tplScale[0]) / car.size.width),
            clampRef((tpl.size.height * tplScale[1]) / car.size.height),
            clampRef((tpl.size.length * tplScale[2]) / car.size.length),
          ]
        : null,
    [car, tpl, tplScale],
  );
  const fitted = useMemo(() => (fw && fh ? fitBodyScale({ width: fw, height: fh }, car.size) : null), [car, fw, fh]);
  const boxes = useZoneBoxes(car, props.bodyType, refScale ?? bodyScale ?? fitted);

  // With a template the sedan is hidden (not in the scene graph, no <Bvh>): build its BVH here.
  // Also harmless with the sedan visible (runs after CarModel's <Bvh>; only patches raycast).
  useEffect(() => {
    car.meshes.forEach(ensureBvh);
  }, [car, tpl]);

  // ---- colours from the customer's video ----
  const target = useMemo<BakeTarget>(() => {
    if (tpl) return { meshes: tpl.meshes, paint: tpl.paint, base: tpl.base, occluders: tpl.meshes };
    const paint = car.meshes.filter((m) => carMaterialData(m.material as THREE.Material).isPaint);
    return { meshes: paint, paint: paint.map(() => null), base: paint.map(() => null), occluders: car.meshes };
  }, [car, tpl]);
  const targetKey = tpl && tplScale ? `${tpl.url}|${tplScale.join(',')}` : `sedan|${boxes.scale.join(',')}`;
  const bake = useColorBake(target, targetKey, realCar);
  const baked = useMemo<BakeResult | null>(
    () => (!tpl && bake ? { colors: new Map(target.meshes.map((m, i) => [m, bake.colors[i]])), dominant: bake.dominant, coverage: bake.coverage } : null),
    [tpl, bake, target],
  );

  // ---- "Combinat": the reconstruction cleaned + snapped onto the visible car ----
  const mode = realCar?.mode;
  const cleanMeshes = tpl ? tpl.meshes : car.meshes;
  const cleaned = useCleanSplat(cleanMeshes, targetKey, realCar, !!realCar && mode !== 'real');
  const cleanUrl = cleaned?.url ?? null;
  const combined = mode === 'combinat' && !!cleanUrl;
  // Appear animation per cleaned splat: points gather -> splat revealed -> overlay/slider live.
  const [fx, setFx] = useState<{ url: string; stage: 'run' | 'revealed' | 'done' } | null>(null);
  const fxStage = cleanUrl && fx?.url === cleanUrl ? fx.stage : 'run';
  const onReveal = useCallback(() => cleanUrl && setFx({ url: cleanUrl, stage: 'revealed' }), [cleanUrl]);
  const onFxDone = useCallback(() => cleanUrl && setFx({ url: cleanUrl, stage: 'done' }), [cleanUrl]);
  // Opaque car under the cleaned splat (holes show the car); raw splat only → invisible occluder.
  // Combinat: the reconstruction is the texture, the object only a faint corrector behind it.
  // The object itself is an invisible occluder; HoleOverlay shows it faintly only where the
  // reconstruction has no data.
  const look: CarLook = mode === 'real' || combined ? 'occluder' : 'solid';
  const onSedan = usePlacements(car, boxes, props.markers);
  const placements = useProjectedPlacements(onSedan, tpl, tplScale?.join(',') ?? '');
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

  // Zone taps on a template: the same tap ray, resolved on the hidden sedan.
  const onTemplateTap = useCallback(
    (ray: THREE.Ray) => {
      if (!onZoneSelect) return;
      tapCaster.ray.copy(ray);
      tapCaster.far = 20;
      const hit = tapCaster.intersectObjects(car.meshes, false)[0];
      onZoneSelect(hit ? pickZone(hostOfMesh(hit.object), hit.point, boxes) : null);
    },
    [car, boxes, onZoneSelect],
  );

  return (
    <>
      {tpl ? (
        <TemplateModel tpl={tpl} colors={bake?.colors ?? null} paintColor={props.paintColor} look={look} onTap={onTemplateTap} />
      ) : (
        <CarModel
          car={car}
          boxes={boxes}
          paintColor={props.paintColor}
          unseenZones={props.unseenZones}
          baked={baked}
          look={look}
          onZoneSelect={onZoneSelect}
        />
      )}
      {realCar && mode === 'real' && (
        <Suspense fallback={null}>
          <RealSplat
            key={`${realCar.splatUrl}|${JSON.stringify(realCar.transform)}`}
            url={realCar.splatUrl}
            transform={realCar.transform}
            visible
            onStatus={realCar.onStatus}
          />
        </Suspense>
      )}
      {realCar && cleaned && (
        <HoleOverlay meshes={cleanMeshes} centers={cleaned.centers} alphas={cleaned.alphas} visible={combined && fxStage === 'done'} mix={realCar.overlay ?? 0} />
      )}
      {realCar && mode !== 'real' && cleanUrl && (
        // Kept mounted in "Només model" (hidden) so switching back is instant.
        <Suspense fallback={null}>
          <RealSplat key={cleanUrl} url={cleanUrl} transform={IDENTITY} visible={combined && fxStage !== 'run'} onStatus={realCar.onStatus} />
        </Suspense>
      )}
      {combined && cleaned && fxStage !== 'done' && (
        <AppearFx key={cleanUrl} centers={cleaned.centers} colors={cleaned.colors} onReveal={onReveal} onDone={onFxDone} slow variant={realCar?.appear === 'quick' ? 'quick' : 'epic'} />
      )}
      <Markers
        markers={props.markers}
        placements={placements}
        selectedId={props.selectedId}
        highlightGroup={props.highlightGroup}
        onSelect={props.onSelect}
      />
      {CALIB && <CalibOverlay car={car} boxes={boxes} />}
      <ContactShadows
        key={`${boxes.scale.join(',')}|${props.templateUrl ?? ''}`}
        position={[0, 0.002, 0]}
        scale={12}
        blur={2.6}
        far={3}
        opacity={0.55}
        resolution={512}
        frames={1}
      />
    </>
  );
}
