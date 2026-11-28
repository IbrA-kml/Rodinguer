import { Bvh, CameraControls, ContactShadows, Environment, Html, Lightformer, useGLTF, useProgress } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import CameraControlsImpl from 'camera-controls';
import { Palette, RotateCw, Scan, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { VEHICLE_PART_LABEL } from '@/legacy/labels';
import type { VehiclePart } from '@/legacy/types';
import { cx } from '@/legacy/format';
import { VEHICLE_MODEL } from './modelConfig';
import { CAMERA_VIEWS, PART_NORMALS, type CameraView } from './parts';
import type { VehicleViewerProps, ViewerMarker } from './types';

/**
 * Visor 3D de TIMAMFAYA (React Three Fiber + Drei).
 *
 * - Carga el GLB de `modelConfig.ts`, lo normaliza (largo ≈ 4,5 m, centrado, en el suelo)
 *   y asigna cada malla a su pieza (`VehiclePart`).
 * - Navegación orbital con ratón y táctil, zoom, vistas predefinidas y giro automático.
 * - Selección de piezas por raycast (acelerado con BVH) y resaltado de su superficie.
 * - Marcadores de daños anclados a la superficie real de la pieza a partir de sus
 *   coordenadas normalizadas; se atenúan cuando la carrocería los tapa.
 */

const CAR_LENGTH = 4.5;
const TARGET = new THREE.Vector3(0, 0.62, 0);
const FIT_RADIUS = 2.25;

const C_SELECTED = new THREE.Color('#f5c400');
const C_DAMAGED = new THREE.Color('#ff9f0a');
const C_HOVER = new THREE.Color('#ffffff');

type Paint = 'plata' | 'grafito';
const DEBUG_PARTS = import.meta.env.DEV && new URLSearchParams(window.location.search).has('debugParts');
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
// Multiplica la textura gris plata para obtener gris grafito.
const GRAPHITE = new THREE.Color('#5a5e66');

interface LoadedCar {
  root: THREE.Group;
  parts: Map<VehiclePart, THREE.Mesh[]>;
  meshes: THREE.Mesh[];
  /** Caja del coche normalizado: referencia de las coordenadas 0–1 de los daños. */
  box: THREE.Box3;
}

export default function VehicleViewer3D(props: VehicleViewerProps & { fallback?: ReactNode }) {
  const { markers, selectedMarkerId, selectedPart, onMarkerSelect, onPartSelect, className, fallback } = props;
  const controls = useRef<CameraControlsImpl | null>(null);
  const fit = useRef(9);
  const [autoRotate, setAutoRotate] = useState(false);
  const [paint, setPaint] = useState<Paint>('plata');
  const [view, setView] = useState<CameraView>('inicial');
  const [hovered, setHovered] = useState<VehiclePart | null>(null);
  const [missing, setMissing] = useState<Set<VehiclePart>>(new Set());
  const { progress, active } = useProgress();

  const goTo = (v: CameraView) => {
    const c = controls.current;
    if (!c) return;
    setView(v);
    setAutoRotate(false);
    const dir = new THREE.Vector3(...CAMERA_VIEWS[v].dir).normalize();
    const pos = TARGET.clone().addScaledVector(dir, fit.current);
    void c.setLookAt(pos.x, pos.y, pos.z, TARGET.x, TARGET.y, TARGET.z, true);
  };

  return (
    <div className={cx('viewer viewer-3d', className)}>
      <div className="viewer3d-toolbar" role="toolbar" aria-label="Controles de cámara">
        <div className="viewer3d-views" role="group" aria-label="Vistas predefinidas">
          {(Object.keys(CAMERA_VIEWS) as CameraView[]).map((v) => (
            <button key={v} type="button" className={cx(view === v && 'is-active')} aria-pressed={view === v} onClick={() => goTo(v)}>
              {CAMERA_VIEWS[v].label}
            </button>
          ))}
        </div>
      </div>

      <ErrorBoundary fallback={fallback ?? <div className="viewer3d-loading">No se pudo cargar el modelo 3D</div>}>
        <div className="viewer3d-stage">
          <Canvas
            dpr={[1, 2]}
            camera={{ fov: 30, near: 0.1, far: 100, position: [6, 3.4, 6.5] }}
            gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.9 }}
            onPointerMissed={() => setHovered(null)}
          >
            <StudioLights />
            <Suspense fallback={null}>
              <Bvh firstHitOnly>
                <Car
                  paint={paint}
                  markers={markers}
                  selectedPart={selectedPart ?? null}
                  selectedMarkerId={selectedMarkerId ?? null}
                  hovered={hovered}
                  onHover={setHovered}
                  onPartSelect={(p) => onPartSelect?.(selectedPart === p ? null : p)}
                  onMarkerSelect={(id) => onMarkerSelect?.(id)}
                  onMissingParts={setMissing}
                />
              </Bvh>
              <ContactShadows position={[0, 0.002, 0]} scale={12} blur={2.6} far={3} opacity={0.55} resolution={1024} frames={1} />
            </Suspense>
            <Controls controlsRef={controls} fitRef={fit} autoRotate={autoRotate} onUserMove={() => setAutoRotate(false)} />
          </Canvas>
        </div>
      </ErrorBoundary>

      {active && progress < 100 && (
        <div className="viewer3d-loading" role="status">
          Cargando modelo 3D… {Math.round(progress)} %
        </div>
      )}

      <div className="viewer3d-status" aria-live="polite">
        {selectedPart ? (
          <span className="viewer3d-part">
            <span className="grow">
              {VEHICLE_PART_LABEL[selectedPart]}
              {missing.has(selectedPart) && <em> · no modelada en este vehículo</em>}
            </span>
            <button type="button" aria-label="Quitar selección de pieza" onClick={() => onPartSelect?.(null)}>
              <X size={14} />
            </button>
          </span>
        ) : hovered ? (
          <span className="viewer3d-part is-hover">{VEHICLE_PART_LABEL[hovered]}</span>
        ) : (
          <span className="viewer-hint">Arrastra para girar · Rueda o pellizco para el zoom · Toca una pieza para filtrar</span>
        )}
      </div>

      <div className="viewer-controls" aria-label="Controles del visor 3D">
        <button
          className={cx('icon-btn', paint === 'grafito' && 'is-active')}
          aria-label={paint === 'plata' ? 'Pintura gris grafito' : 'Pintura gris plata'}
          title={paint === 'plata' ? 'Pintura gris grafito' : 'Pintura gris plata'}
          onClick={() => setPaint((p) => (p === 'plata' ? 'grafito' : 'plata'))}
        >
          <Palette />
        </button>
        <button
          className={cx('icon-btn', autoRotate && 'is-active')}
          aria-label="Giro automático"
          aria-pressed={autoRotate}
          title="Giro automático 360°"
          onClick={() => setAutoRotate((v) => !v)}
        >
          <RotateCw />
        </button>
        <button className="icon-btn" aria-label="Acercar" title="Acercar" onClick={() => void controls.current?.dolly(1.2, true)}>
          <ZoomIn />
        </button>
        <button className="icon-btn" aria-label="Alejar" title="Alejar" onClick={() => void controls.current?.dolly(-1.2, true)}>
          <ZoomOut />
        </button>
        <button className="icon-btn" aria-label="Restablecer cámara" title="Restablecer cámara" onClick={() => goTo('inicial')}>
          <Scan />
        </button>
      </div>

    </div>
  );
}

/* ---------- Escena ---------- */

/** Iluminación de estudio sin descargas externas: paneles de luz + luz principal. */
function StudioLights() {
  return (
    <>
      <ambientLight intensity={0.25} />
      <directionalLight position={[5, 8, 4]} intensity={1.1} />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#e9ebee']} />
        <Lightformer intensity={2.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer intensity={1.4} position={[-6, 2, 1]} rotation-y={Math.PI / 2} scale={[12, 2.5, 1]} />
        <Lightformer intensity={1.4} position={[6, 2, -1]} rotation-y={-Math.PI / 2} scale={[12, 2.5, 1]} />
        <Lightformer intensity={0.9} position={[0, 2, 8]} scale={[8, 2, 1]} />
        <Lightformer intensity={0.6} position={[0, 2, -8]} rotation-y={Math.PI} scale={[8, 2, 1]} />
        <Lightformer form="ring" color="#ffffff" intensity={1.2} position={[3, 4, 4]} scale={2} />
      </Environment>
    </>
  );
}

function Controls({
  controlsRef,
  fitRef,
  autoRotate,
  onUserMove,
}: {
  controlsRef: RefObject<CameraControlsImpl | null>;
  fitRef: { current: number };
  autoRotate: boolean;
  onUserMove: () => void;
}) {
  const { size, camera } = useThree();
  const ref = controlsRef as { current: CameraControlsImpl | null };
  const placed = useRef(false);

  // Distancia que encaja el coche en el lado más estrecho del visor.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const vfov = THREE.MathUtils.degToRad(cam.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / size.height));
    fitRef.current = THREE.MathUtils.clamp(FIT_RADIUS / Math.sin(Math.min(vfov, hfov) / 2), 5, 16);
    const c = ref.current;
    if (!c) return;
    c.maxDistance = fitRef.current * 1.6;
    if (!placed.current) {
      placed.current = true;
      const dir = new THREE.Vector3(...CAMERA_VIEWS.inicial.dir).normalize();
      const p = TARGET.clone().addScaledVector(dir, fitRef.current);
      void c.setLookAt(p.x, p.y, p.z, TARGET.x, TARGET.y, TARGET.z, false);
    }
  }, [size.width, size.height, camera, fitRef, ref]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.mouseButtons.right = CameraControlsImpl.ACTION.NONE; // sin desplazamiento lateral
    c.mouseButtons.middle = CameraControlsImpl.ACTION.DOLLY;
    c.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    c.touches.three = CameraControlsImpl.ACTION.NONE;
    const stop = () => onUserMove();
    c.addEventListener('controlstart', stop);
    return () => c.removeEventListener('controlstart', stop);
  }, [ref, onUserMove]);

  useFrame((_, delta) => {
    if (autoRotate) ref.current?.rotate(delta * 0.35, 0, false);
  });

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={3.2}
      maxDistance={18}
      minPolarAngle={0}
      maxPolarAngle={Math.PI / 2 - 0.02}
      smoothTime={0.35}
      draggingSmoothTime={0.08}
      dollyToCursor={false}
    />
  );
}

/* ---------- Coche ---------- */

function useCar(): LoadedCar {
  const gltf = useGLTF(VEHICLE_MODEL.url);
  return useMemo(() => {
    const root = new THREE.Group();
    const model = gltf.scene.clone(true);
    root.add(model);

    // Normaliza tamaño y posición.
    const raw = new THREE.Box3().setFromObject(model);
    const size = raw.getSize(new THREE.Vector3());
    model.scale.setScalar(CAR_LENGTH / Math.max(size.x, size.z));
    const scaled = new THREE.Box3().setFromObject(model);
    const center = scaled.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, scaled.min.y, center.z));
    root.updateMatrixWorld(true);

    // Pieza de cada nodo: convención `part__<pieza>` y tabla de modelConfig.
    const byNode = new Map<string, VehiclePart>();
    for (const [part, names] of Object.entries(VEHICLE_MODEL.partNodes) as Array<[VehiclePart, string[]]>) {
      names.forEach((n) => byNode.set(n, part));
    }
    const partOf = (o: THREE.Object3D | null): VehiclePart | undefined => {
      for (; o; o = o.parent) {
        if (o.name.startsWith('part__')) return o.name.slice(6).replace(/_\d+$/, '') as VehiclePart;
        const p = byNode.get(o.name);
        if (p) return p;
      }
      return undefined;
    };

    const parts = new Map<VehiclePart, THREE.Mesh[]>();
    const meshes: THREE.Mesh[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshes.push(mesh);
      // Material propio por malla: el resaltado de una pieza no afecta a las demás.
      const material = (mesh.material as THREE.MeshStandardMaterial).clone();
      material.userData.baseColor = material.color.clone();
      material.userData.baseEmissive = material.emissive.clone();
      material.userData.baseEmissiveIntensity = material.emissiveIntensity;
      mesh.material = material;
      const part = partOf(mesh);
      if (part) {
        mesh.userData.part = part;
        parts.set(part, [...(parts.get(part) ?? []), mesh]);
      }
    });

    return { root, parts, meshes, box: new THREE.Box3().setFromObject(model) };
  }, [gltf]);
}

function Car({
  paint,
  markers,
  selectedPart,
  selectedMarkerId,
  hovered,
  onHover,
  onPartSelect,
  onMarkerSelect,
  onMissingParts,
}: {
  paint: Paint;
  markers: ViewerMarker[];
  selectedPart: VehiclePart | null;
  selectedMarkerId: string | null;
  hovered: VehiclePart | null;
  onHover: (p: VehiclePart | null) => void;
  onPartSelect: (p: VehiclePart) => void;
  onMarkerSelect: (id: string) => void;
  onMissingParts: (s: Set<VehiclePart>) => void;
}) {
  const car = useCar();
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const all = Object.keys(VEHICLE_PART_LABEL) as VehiclePart[];
    onMissingParts(new Set(all.filter((p) => !car.parts.has(p))));
  }, [car, onMissingParts]);

  // Pintura y resaltado.
  const damaged = useMemo(() => new Set(markers.filter((m) => !m.dimmed).map((m) => m.part)), [markers]);
  useEffect(() => {
    for (const mesh of car.meshes) {
      const m = mesh.material as THREE.MeshStandardMaterial;
      const lamp = /^(faro|piloto)_/.test((mesh.userData.part as string | undefined) ?? '');
      const isPaint = VEHICLE_MODEL.paintMaterials.includes(m.name) && !lamp;
      m.color.copy(isPaint && paint === 'grafito' ? GRAPHITE : (m.userData.baseColor as THREE.Color));
      m.emissive.copy(m.userData.baseEmissive as THREE.Color);
      m.emissiveIntensity = m.userData.baseEmissiveIntensity as number;
      const part = mesh.userData.part as VehiclePart | undefined;
      if (DEBUG_PARTS) {
        // Desarrollo: ?debugParts colorea cada pieza para revisar el reparto del GLB.
        m.color.setRGB(0.05, 0.05, 0.05);
        m.emissive.setHSL(part ? (hash(part) % 360) / 360 : 0, part ? 0.9 : 0, part ? 0.5 : 0.05);
        m.emissiveIntensity = 1;
        continue;
      }
      if (!part) continue;
      if (part === selectedPart) {
        m.emissive.copy(C_SELECTED);
        m.emissiveIntensity = 0.55;
      } else if (part === hovered) {
        m.emissive.copy(C_HOVER);
        m.emissiveIntensity = 0.12;
      } else if (damaged.has(part)) {
        m.emissive.copy(C_DAMAGED);
        m.emissiveIntensity = 0.16;
      }
    }
  }, [car, paint, selectedPart, hovered, damaged]);

  // Puntos de anclaje de los marcadores (coordenadas del coche normalizado).
  const anchors = useMemo(() => computeAnchors(car, markers), [car, markers]);

  const partFromEvent = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.object.userData.part as VehiclePart | undefined) ?? null;

  return (
    <group>
      <primitive
        object={car.root}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          const p = partFromEvent(e);
          if (p !== hovered) onHover(p);
          gl.domElement.style.cursor = p ? 'pointer' : 'grab';
        }}
        onPointerOut={() => {
          onHover(null);
          gl.domElement.style.cursor = 'grab';
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 6) return; // fue un arrastre para girar
          const p = partFromEvent(e);
          if (p) onPartSelect(p);
        }}
      />
      {markers.map((m) => {
        const anchor = anchors.get(m.id);
        if (!anchor) return null;
        return (
          <Marker
            key={m.id}
            marker={m}
            anchor={anchor}
            occluders={car.meshes}
            selected={selectedMarkerId === m.id}
            onSelect={() => onMarkerSelect(m.id)}
          />
        );
      })}
    </group>
  );
}

/* ---------- Marcadores ---------- */

// `firstHitOnly` lo usa three-mesh-bvh (activado por <Bvh>) para cortar en el primer impacto.
const ray = Object.assign(new THREE.Raycaster(), { firstHitOnly: true });
const tmp = new THREE.Vector3();

function Marker({
  marker,
  anchor,
  occluders,
  selected,
  onSelect,
}: {
  marker: ViewerMarker;
  anchor: THREE.Vector3;
  occluders: THREE.Mesh[];
  selected: boolean;
  onSelect: () => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const frame = useRef(0);

  // ¿Lo tapa la carrocería? (comprobación ligera, cada pocos fotogramas)
  useFrame(({ camera }) => {
    if (++frame.current % 4 || !btn.current) return;
    tmp.subVectors(anchor, camera.position);
    const dist = tmp.length();
    ray.set(camera.position, tmp.normalize());
    ray.far = dist - 0.05;
    btn.current.classList.toggle('is-occluded', ray.intersectObjects(occluders, false).length > 0);
  });

  return (
    <Html position={anchor} center zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
      <button
        ref={btn}
        type="button"
        className={cx('marker3d', `sev-${marker.severity}`, selected && 'is-selected', marker.dimmed && 'is-dimmed')}
        aria-label={marker.label}
        aria-pressed={selected}
        title={marker.label}
        onClick={onSelect}
      >
        {selected && <span className="marker3d-halo" aria-hidden />}
        <span className="marker3d-dot" aria-hidden />
      </button>
    </Html>
  );
}

/**
 * Convierte la posición normalizada (0–1) de cada daño a la caja del modelo y la
 * apoya sobre la superficie de su pieza lanzando un rayo desde fuera, en la
 * dirección "hacia fuera" de la pieza. Sin posición usa el centro de la pieza.
 */
function computeAnchors(car: LoadedCar, markers: ViewerMarker[]): Map<string, THREE.Vector3> {
  const result = new Map<string, THREE.Vector3>();
  const size = car.box.getSize(new THREE.Vector3());
  const caster = new THREE.Raycaster();

  for (const m of markers) {
    const n = new THREE.Vector3(...PART_NORMALS[m.part]).normalize();
    const meshes = car.parts.get(m.part);
    let target: THREE.Vector3;
    if (m.position) {
      // x normalizada: 0 = lado derecho (−X) → 1 = lado izquierdo (+X).
      target = new THREE.Vector3(
        car.box.min.x + m.position.x * size.x,
        car.box.min.y + m.position.y * size.y,
        car.box.min.z + m.position.z * size.z,
      );
    } else if (meshes?.length) {
      const b = new THREE.Box3();
      meshes.forEach((mesh) => b.expandByObject(mesh));
      target = b.getCenter(new THREE.Vector3());
    } else {
      continue;
    }

    const targets = meshes?.length ? meshes : car.meshes;
    caster.set(target.clone().addScaledVector(n, 6), n.clone().negate());
    let hit = caster.intersectObjects(targets, false)[0];
    if (!hit && meshes?.length) {
      // Si el rayo no cruza la pieza, se apunta a su centro.
      const b = new THREE.Box3();
      meshes.forEach((mesh) => b.expandByObject(mesh));
      const c = b.getCenter(new THREE.Vector3());
      caster.set(c.clone().addScaledVector(n, 6), n.clone().negate());
      hit = caster.intersectObjects(meshes, false)[0];
    }
    result.set(m.id, (hit ? hit.point.clone() : target).addScaledVector(n, 0.015));
  }
  return result;
}

/* ---------- Errores de carga ---------- */

class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('Visor 3D: no se pudo cargar el modelo', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

useGLTF.preload(VEHICLE_MODEL.url);
