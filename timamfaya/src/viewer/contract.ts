import type { Estado, Severidad, Zona } from '@/ficha/types';

/**
 * The only thing the 3D viewer knows about damages. Built by the UI from the ficha
 * (`src/ficha/markers.ts`), consumed by `Viewer3D`.
 */
export interface DamageMarker {
  id: string;
  zona: Zona;
  /** 0–1 inside the zone, as the AI gives them (see ZoneSpec.axis). */
  u: number;
  v: number;
  severity: Severidad;
  status: Estado;
  /** confianza < SURE_CONFIDENCE: drawn smaller / translucent, labelled "possible". */
  possible: boolean;
  group: string | null;
  label: string;
  /** Evidence crop URL (shown floating next to the selected marker). */
  thumbUrl?: string | null;
  /** Zone contradicts the view the AI saw it from: placement needs human review. */
  doubtful?: boolean;
}

export type BodyType = 'sedan' | 'familiar' | 'compacte' | 'suv';

/**
 * "combinat" = the cleaned reconstruction snapped onto the coloured car object (the object fills
 * the holes), "model" = the coloured car object only, "real" = the raw reconstruction only
 * (kept as a code path, not offered in the UI).
 */
export type RealCarMode = 'combinat' | 'model' | 'real';

/** Splat (recon frame) → viewer frame: translate · rotate (x, y, z, w) · uniform scale. */
export interface SplatTransform {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: number;
}

export type RealCarStatus = 'loading' | 'ready' | 'error';

/** The customer's own car (Gaussian-Splatting reconstruction) aligned to the generic car. */
export interface RealCarProps {
  /** antimatter15 .splat (32 B/gaussian), z-up recon frame. */
  splatUrl: string;
  transform: SplatTransform;
  mode: RealCarMode;
  /** Combinat: how much the 3D model covers the reconstruction (0 = only in the holes, 1 = opaque on top). */
  overlay?: number;
  /** Precomputed reconstruction: play the long (~12 s) "composing" reveal. */
  slowReveal?: boolean;
  /** Appear animation: 'epic' (~5 s, default) or 'quick' (~2.3 s, louder; small viewer in the Rodi web). */
  appear?: 'epic' | 'quick';
  /** Paint the generic body with the reconstruction's colours (default true). */
  bakeColors?: boolean;
  /**
   * `sfm.json` of the reconstruction. When it has `intrinsics` + texture cameras the car is
   * coloured from the video frames; otherwise (or on failure) from the splat.
   */
  sfmUrl?: string;
  /** URL prefix the sfm.json `tex/fNNNN.jpg` paths are appended to (the preview folder). */
  texBase?: string;
  /**
   * Optional progress of the splat load / colour baking / splat clean + snap (keep it
   * referentially stable).
   */
  onStatus?: (part: 'splat' | 'bake' | 'clean', status: RealCarStatus, message?: string) => void;
  /** Colour-bake progress 0–1 (frame bake only; keep it referentially stable). */
  onProgress?: (fraction: number) => void;
  /** Splat clean + snap progress 0–1 (keep it referentially stable). */
  onCleanProgress?: (fraction: number) => void;
}

/** Clean car template shown as the visible car (see src/viewer/templates.ts). */
export interface ViewerTemplate {
  /** GLB URL (normalised: +Z front, +X driver's left, +Y up, metres, ground y = 0). */
  url: string;
  /** True for the part-segmented sedan: zones/pins work on it directly. */
  partsZones?: boolean;
}

export interface Viewer3DProps {
  markers: DamageMarker[];
  selectedId?: string | null;
  /** Markers of this group are emphasised and linked; others dimmed. */
  highlightGroup?: string | null;
  /** Zones the video did not cover: tinted grey / hatched as "not reviewed". */
  unseenZones?: Zona[];
  /** Zone to frame with the camera (e.g. picked in the list). */
  focusZone?: Zona | null;
  /** Body paint colour (hex, e.g. "#b8bcc2"). Undefined = default silver. */
  paintColor?: string;
  bodyType?: BodyType;
  /**
   * Custom per-axis scale (x = width, y = height, z = length) overriding the bodyType preset,
   * applied on top of the 4.5 m normalisation.
   */
  bodyScale?: [number, number, number];
  /**
   * Measured box of the real car (metres). When `bodyScale` is not given, the viewer derives it
   * from this box against its own normalised GLB box (width/height ratios, clamped; length stays 1).
   */
  fitBox?: { length: number; width: number; height: number };
  /** Customer's reconstructed car, shown in the same scene (pins keep working). */
  realCar?: RealCarProps;
  /**
   * Visible car. Undefined / `partsZones` → the part-segmented sedan as before. Any other
   * template is drawn instead, scaled like the sedan (fitBox), with the sedan kept hidden for
   * zones and pins (projected onto the template). Keep it referentially stable.
   */
  template?: ViewerTemplate | null;
  onSelect?: (markerId: string | null) => void;
  onZoneSelect?: (zona: Zona | null) => void;
  /** Inside the Rodi web: no view/zoom toolbar, only a "recentre" button (drag/pinch to move). */
  minimal?: boolean;
  className?: string;
}
