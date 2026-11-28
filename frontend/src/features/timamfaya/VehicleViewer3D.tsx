import { Box, Maximize2, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { VEHICLE_PART_LABEL, VEHICLE_PARTS } from '@/data/labels';
import type { VehiclePart } from '@/data/types';
import { cx } from '@/lib/format';
import { buildCarModel, PART_NORMALS, type VehicleModel } from './carModel';
import { VEHICLE_MODEL } from './modelConfig';
import type { VehicleViewerProps, ViewerMarker } from './types';

/**
 * Visor 3D del vehículo (Three.js).
 *
 * - Sin `modelUrl` usa la berlina gris provisional generada en `carModel.ts`.
 * - Con `modelUrl` carga el GLB y asigna piezas según `VEHICLE_MODEL.partNodes`.
 *
 * Rotar: arrastrar · Zoom: rueda o pellizco · Seleccionar pieza: clic.
 * Los marcadores son botones HTML proyectados sobre la escena (accesibles con teclado).
 */

const TARGET = new THREE.Vector3(0, 0.7, 0);
const HOME_DIR = new THREE.Vector3(1.05, 0.62, 1.15).normalize();
const MIN_DIST = 3.6;
const MAX_DIST = 14;

const C_SELECTED = new THREE.Color('#f5c400');
const C_DAMAGED = new THREE.Color('#ffd21f');
const C_HOVER = new THREE.Color('#1c1f24');

const MARKER_OFFSETS: Array<[number, number]> = [
  [0, 0],
  [0.2, 0.1],
  [-0.2, 0.1],
  [0, -0.16],
];

interface Scene3D {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  model: VehicleModel | null;
  pickables: THREE.Mesh[];
  home: () => void;
}

export default function VehicleViewer3D({
  modelUrl,
  markers,
  selectedMarkerId,
  selectedPart,
  onMarkerSelect,
  onPartSelect,
  className,
}: VehicleViewerProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const markerEls = useRef(new Map<string, HTMLButtonElement>());
  const anchors = useRef(new Map<string, THREE.Vector3>());
  const ctx = useRef<Scene3D | null>(null);
  const hovered = useRef<VehiclePart | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);

  // Callbacks y estado actuales, leídos desde los manejadores de Three.js.
  const live = useRef({ onPartSelect, selectedPart, markers });
  live.current = { onPartSelect, selectedPart, markers };

  /* ---------- Escena: se crea una vez por modelo ---------- */
  useEffect(() => {
    const stage = stageRef.current!;
    let disposed = false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (err) {
      console.error('WebGL no disponible', err);
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.domElement.className = 'viewer3d-canvas';
    stage.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

    // Iluminación de estudio suave para el acabado gris tipo maqueta.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environment = envTexture;
    scene.environmentIntensity = 0.75;
    scene.add(new THREE.HemisphereLight('#ffffff', '#c9ced5', 0.7));
    const key = new THREE.DirectionalLight('#ffffff', 1.4);
    key.position.set(4, 7, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#ffffff', 0.45);
    fill.position.set(-5, 3, -4);
    scene.add(fill);

    scene.add(contactShadow());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = MIN_DIST;
    controls.maxDistance = MAX_DIST;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.autoRotateSpeed = 1.2;

    let homeDistance = 9;
    const home = () => {
      camera.position.copy(TARGET).addScaledVector(HOME_DIR, homeDistance);
      controls.target.copy(TARGET);
      controls.update();
    };

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = stage;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Encaja el coche (radio ≈ 2,2 m) en el lado más estrecho.
      const vfov = THREE.MathUtils.degToRad(camera.fov);
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      const fit = 2.2 / Math.sin(Math.min(vfov, hfov) / 2);
      const prevHome = homeDistance;
      homeDistance = THREE.MathUtils.clamp(fit, MIN_DIST + 1, MAX_DIST);
      controls.maxDistance = Math.max(MAX_DIST, homeDistance * 1.5);
      camera.updateProjectionMatrix();
      if (!ctx.current?.model || Math.abs(camera.position.distanceTo(controls.target) - prevHome) < 0.01) home();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    ctx.current = { renderer, scene, camera, controls, model: null, pickables: [], home };
    resize();
    home();

    /* Interacción: hover y clic sobre piezas */
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pick = (e: PointerEvent): VehiclePart | null => {
      const c = ctx.current;
      if (!c?.pickables.length) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObject(c.model!.root, true)[0];
      return (hit?.object.userData.part as VehiclePart | undefined) ?? null;
    };

    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      setAutoRotate(false);
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6) return; // fue un arrastre para rotar
      const part = pick(e);
      if (!part) return;
      const { selectedPart: current, onPartSelect: select } = live.current;
      select?.(current === part ? null : part);
    };
    const onMove = (e: PointerEvent) => {
      if (e.buttons) return hideTooltip();
      const part = pick(e);
      if (part !== hovered.current) {
        hovered.current = part;
        paint();
      }
      renderer.domElement.style.cursor = part ? 'pointer' : 'grab';
      const tip = tooltipRef.current;
      if (!tip) return;
      if (!part) return hideTooltip();
      const rect = stage.getBoundingClientRect();
      tip.textContent = VEHICLE_PART_LABEL[part];
      tip.style.transform = `translate(${e.clientX - rect.left + 14}px, ${e.clientY - rect.top + 14}px)`;
      tip.hidden = false;
    };
    const hideTooltip = () => {
      if (tooltipRef.current) tooltipRef.current.hidden = true;
      if (hovered.current) {
        hovered.current = null;
        paint();
      }
    };
    const el = renderer.domElement;
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', hideTooltip);

    /* Carga del modelo */
    const loaded = (model: VehicleModel) => {
      if (disposed) return disposeObject(model.root);
      scene.add(model.root);
      ctx.current!.model = model;
      ctx.current!.pickables = [...model.parts.values()].flat();
      setReady(true);
    };
    if (modelUrl) {
      loadGlbModel(modelUrl).then(loaded, (err) => {
        console.error('No se pudo cargar el modelo 3D', err);
        if (!disposed) loaded(buildCarModel());
      });
    } else {
      loaded(buildCarModel());
    }

    /* Bucle de render */
    const projected = new THREE.Vector3();
    const toAnchor = new THREE.Vector3();
    const occluder = new THREE.Raycaster();
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);

      // Coloca los marcadores HTML sobre su punto 3D.
      const { clientWidth: w, clientHeight: h } = stage;
      const model = ctx.current?.model;
      for (const [id, btn] of markerEls.current) {
        const anchor = anchors.current.get(id);
        if (!anchor || !model) {
          btn.style.visibility = 'hidden';
          continue;
        }
        projected.copy(anchor).project(camera);
        btn.style.visibility = projected.z < 1 ? 'visible' : 'hidden';
        btn.style.transform = `translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * h}px)`;
        // ¿Lo tapa la carrocería?
        toAnchor.subVectors(anchor, camera.position);
        const dist = toAnchor.length();
        occluder.set(camera.position, toAnchor.normalize());
        occluder.far = dist - 0.06;
        btn.classList.toggle('is-occluded', occluder.intersectObject(model.root, true).length > 0);
      }
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', hideTooltip);
      controls.dispose();
      disposeObject(scene);
      envTexture.dispose();
      renderer.dispose();
      el.remove();
      ctx.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelUrl]);

  /* ---------- Colores de las piezas (seleccionada, dañada, hover) ---------- */
  const paint = () => {
    const model = ctx.current?.model;
    if (!model) return;
    const { selectedPart: sel, markers: ms } = live.current;
    const damaged = new Set(ms.filter((m) => !m.dimmed).map((m) => m.part));
    for (const [part, meshes] of model.parts) {
      for (const mesh of meshes) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        const base = mesh.userData.baseColor as THREE.Color;
        material.color.copy(base);
        material.emissive.setRGB(0, 0, 0);
        if (part === sel) {
          material.color.lerp(C_SELECTED, 0.85);
          material.emissive.copy(C_SELECTED).multiplyScalar(0.12);
        } else if (damaged.has(part)) {
          material.color.lerp(C_DAMAGED, 0.3);
          material.emissive.copy(C_DAMAGED).multiplyScalar(0.18);
        }
        if (part === hovered.current && part !== sel) material.emissive.add(C_HOVER);
      }
    }
  };

  useEffect(paint, [ready, selectedPart, markers]);

  /* ---------- Puntos de anclaje de los marcadores ---------- */
  useEffect(() => {
    anchors.current = ready && ctx.current?.model ? computeAnchors(ctx.current.model, markers) : new Map();
  }, [ready, markers]);

  useEffect(() => {
    if (ctx.current) ctx.current.controls.autoRotate = autoRotate;
  }, [autoRotate, ready]);

  const zoom = (factor: number) => {
    const c = ctx.current;
    if (!c) return;
    setAutoRotate(false);
    const offset = c.camera.position.clone().sub(c.controls.target);
    const d = THREE.MathUtils.clamp(offset.length() * factor, c.controls.minDistance, c.controls.maxDistance);
    c.camera.position.copy(c.controls.target).addScaledVector(offset.normalize(), d);
    c.controls.update();
  };

  return (
    <div className={cx('viewer viewer-3d', className)}>
      <div className="viewer-top">
        <span className="viewer-chip">
          <Box size={14} aria-hidden />
          {modelUrl ? 'Modelo 3D' : 'Modelo provisional'}
        </span>
        <select
          className="select viewer-part-select"
          aria-label="Seleccionar pieza"
          value={selectedPart ?? ''}
          onChange={(e) => onPartSelect?.((e.target.value || null) as VehiclePart | null)}
        >
          <option value="">Todas las piezas</option>
          {VEHICLE_PARTS.map((p) => (
            <option key={p} value={p}>
              {VEHICLE_PART_LABEL[p]}
            </option>
          ))}
        </select>
      </div>

      <div className="viewer3d-stage" ref={stageRef}>
        <div className="viewer3d-markers">
          {markers.map((m) => (
            <MarkerButton
              key={m.id}
              marker={m}
              selected={selectedMarkerId === m.id}
              onSelect={() => onMarkerSelect?.(m.id)}
              setRef={(el) => {
                if (el) markerEls.current.set(m.id, el);
                else markerEls.current.delete(m.id);
              }}
            />
          ))}
        </div>
        <div className="viewer3d-tooltip" ref={tooltipRef} hidden />
        {!ready && !failed && <div className="viewer3d-loading">Cargando modelo…</div>}
        {failed && <div className="viewer3d-loading">No se pudo iniciar el visor 3D</div>}
      </div>

      <p className="viewer-hint viewer3d-help">Arrastra para girar · Rueda o pellizco para acercar · Clic en una pieza para filtrar</p>

      <div className="viewer-controls" aria-label="Controles del visor 3D">
        <button
          className={cx('icon-btn', autoRotate && 'is-active')}
          aria-label="Girar automáticamente"
          aria-pressed={autoRotate}
          title="Girar automáticamente"
          onClick={() => setAutoRotate((v) => !v)}
        >
          <RotateCw />
        </button>
        <button className="icon-btn" aria-label="Acercar" title="Acercar" onClick={() => zoom(0.8)}>
          <ZoomIn />
        </button>
        <button className="icon-btn" aria-label="Alejar" title="Alejar" onClick={() => zoom(1.25)}>
          <ZoomOut />
        </button>
        <button
          className="icon-btn"
          aria-label="Centrar vista"
          title="Centrar vista"
          onClick={() => {
            setAutoRotate(false);
            ctx.current?.home();
          }}
        >
          <Maximize2 />
        </button>
      </div>
    </div>
  );
}

/* ---------- Marcador ---------- */
const MarkerButton = ({
  marker,
  selected,
  onSelect,
  setRef,
}: {
  marker: ViewerMarker;
  selected: boolean;
  onSelect: () => void;
  setRef: (el: HTMLButtonElement | null) => void;
}) => (
  <button
    ref={setRef}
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
);

/* ---------- Utilidades ---------- */

/** Punto 3D de cada marcador: su posición exacta o la superficie de la pieza. */
function computeAnchors(model: VehicleModel, markers: ViewerMarker[]): Map<string, THREE.Vector3> {
  model.root.updateMatrixWorld(true);
  const result = new Map<string, THREE.Vector3>();
  const perPart = new Map<VehiclePart, number>();
  const ray = new THREE.Raycaster();
  const up = new THREE.Vector3(0, 1, 0);

  for (const m of markers) {
    if (m.position) {
      result.set(m.id, new THREE.Vector3(...m.position));
      continue;
    }
    const meshes = model.parts.get(m.part);
    if (!meshes?.length) continue;

    const bbox = new THREE.Box3();
    meshes.forEach((mesh) => bbox.expandByObject(mesh));
    const center = bbox.getCenter(new THREE.Vector3());
    const n = new THREE.Vector3(...PART_NORMALS[m.part]).normalize();

    // Varios daños en la misma pieza: se reparten sobre su superficie.
    const i = perPart.get(m.part) ?? 0;
    perPart.set(m.part, i + 1);
    const [du, dv] = MARKER_OFFSETS[i % MARKER_OFFSETS.length]!;
    const t1 = Math.abs(n.dot(up)) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(up, n).normalize();
    const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
    const size = bbox.getSize(new THREE.Vector3());
    const scale = Math.min(1, Math.max(size.x, size.y, size.z) / 0.9);
    center.addScaledVector(t1, du * scale).addScaledVector(t2, dv * scale);

    // Se proyecta sobre la superficie de la pieza desde fuera.
    ray.set(center.clone().addScaledVector(n, 3), n.clone().negate());
    const hit = ray.intersectObjects(meshes, false)[0];
    result.set(m.id, (hit ? hit.point : center).addScaledVector(n, 0.03));
  }
  return result;
}

/** Sombra de contacto suave bajo el coche. */
function contactShadow(): THREE.Mesh {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(23,25,28,0.32)');
  grad.addColorStop(0.55, 'rgba(23,25,28,0.12)');
  grad.addColorStop(1, 'rgba(23,25,28,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 6.2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.002;
  plane.renderOrder = -1;
  return plane;
}

/** Carga un GLB, lo normaliza (largo 4,4 m, centrado, en el suelo) y asigna sus piezas. */
async function loadGlbModel(url: string): Promise<VehicleModel> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = new THREE.Group();
  root.add(gltf.scene);

  const bbox = new THREE.Box3().setFromObject(gltf.scene);
  const size = bbox.getSize(new THREE.Vector3());
  const s = 4.4 / Math.max(size.x, size.z);
  gltf.scene.scale.setScalar(s);
  const scaled = new THREE.Box3().setFromObject(gltf.scene);
  const c = scaled.getCenter(new THREE.Vector3());
  gltf.scene.position.sub(new THREE.Vector3(c.x, scaled.min.y, c.z));

  const parts = new Map<VehiclePart, THREE.Mesh[]>();
  const nodeToPart = new Map<string, VehiclePart>();
  for (const [part, names] of Object.entries(VEHICLE_MODEL.partNodes) as Array<[VehiclePart, string[]]>) {
    names.forEach((n) => nodeToPart.set(n, part));
  }
  gltf.scene.traverse((obj) => {
    let part: VehiclePart | undefined;
    for (let o: THREE.Object3D | null = obj; o && !part; o = o.parent) part = nodeToPart.get(o.name);
    if (!part || !(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const material = (Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material).clone() as THREE.MeshStandardMaterial;
    mesh.material = material;
    mesh.userData.part = part;
    mesh.userData.baseColor = material.color?.clone() ?? new THREE.Color('#ffffff');
    parts.set(part, [...(parts.get(part) ?? []), mesh]);
  });

  return { root, parts };
}

function disposeObject(obj: THREE.Object3D) {
  const seen = new Set<unknown>();
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!seen.has(mesh.geometry)) {
      seen.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (seen.has(m)) continue;
      seen.add(m);
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
  });
}
