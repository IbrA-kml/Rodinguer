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

/** "Net" = clean generic car only, "Mixt" = reconstruction + translucent generic ghost, "Real" = reconstruction only. */
export type RealCarMode = 'net' | 'mixt' | 'real';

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
  /** Paint the generic body with the reconstruction's colours (default true). */
  bakeColors?: boolean;
  /** Optional progress of the splat load / colour baking (keep it referentially stable). */
  onStatus?: (part: 'splat' | 'bake', status: RealCarStatus, message?: string) => void;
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
  onSelect?: (markerId: string | null) => void;
  onZoneSelect?: (zona: Zona | null) => void;
  className?: string;
}
