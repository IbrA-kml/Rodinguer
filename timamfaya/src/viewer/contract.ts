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
  onSelect?: (markerId: string | null) => void;
  onZoneSelect?: (zona: Zona | null) => void;
  className?: string;
}
