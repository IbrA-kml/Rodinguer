/**
 * Contrato con el backend FastAPI para los daños de TIMAMFAYA.
 *
 * La API habla en inglés y snake_case; la interfaz usa el modelo de dominio en
 * español (`Damage`). Este módulo es el único punto de traducción entre ambos:
 * el visor 3D solo recibe `Damage[]` y representa los marcadores automáticamente.
 *
 * Endpoint esperado (configurable con VITE_API_URL):
 *   GET {VITE_API_URL}/vehicles/{vehicle_id}/damages  →  VehicleDamagesDTO
 */
import type { Damage, DamageType, Severity, VehiclePart, VehiclePoint } from '@/data/types';

/* ---------- DTO de la API ---------- */

export type ApiDamageType = 'scratch' | 'dent' | 'crack' | 'paint_damage' | 'broken_part' | 'other';
export type ApiSeverity = 'low' | 'medium' | 'high';
export type ApiPart =
  | 'front_bumper'
  | 'rear_bumper'
  | 'hood'
  | 'roof'
  | 'trunk'
  | 'windshield'
  | 'front_left_door'
  | 'front_right_door'
  | 'rear_left_door'
  | 'rear_right_door'
  | 'front_left_fender'
  | 'front_right_fender'
  | 'rear_left_fender'
  | 'rear_right_fender'
  | 'left_mirror'
  | 'right_mirror'
  | 'left_headlight'
  | 'right_headlight'
  | 'left_taillight'
  | 'right_taillight'
  | 'front_left_wheel'
  | 'front_right_wheel'
  | 'rear_left_wheel'
  | 'rear_right_wheel';

export interface DamageDTO {
  id: string;
  type: ApiDamageType;
  severity: ApiSeverity;
  part: ApiPart;
  /** Coordenadas normalizadas 0–1 (x: derecha→izquierda, y: suelo→techo, z: trasera→frontal). */
  position: VehiclePoint | null;
  /** Confianza del modelo de IA (0–1). */
  confidence: number;
  image_url: string | null;
  description?: string | null;
  detected_at?: string | null;
}

export interface VehicleDamagesDTO {
  vehicle_id: string;
  model: string;
  damages: DamageDTO[];
}

/* ---------- Equivalencias ---------- */

export const API_PART_TO_PART: Record<ApiPart, VehiclePart> = {
  front_bumper: 'parachoques_delantero',
  rear_bumper: 'parachoques_trasero',
  hood: 'capo',
  roof: 'techo',
  trunk: 'maletero',
  windshield: 'parabrisas',
  front_left_door: 'puerta_delantera_izquierda',
  front_right_door: 'puerta_delantera_derecha',
  rear_left_door: 'puerta_trasera_izquierda',
  rear_right_door: 'puerta_trasera_derecha',
  front_left_fender: 'aleta_delantera_izquierda',
  front_right_fender: 'aleta_delantera_derecha',
  rear_left_fender: 'aleta_trasera_izquierda',
  rear_right_fender: 'aleta_trasera_derecha',
  left_mirror: 'retrovisor_izquierdo',
  right_mirror: 'retrovisor_derecho',
  left_headlight: 'faro_izquierdo',
  right_headlight: 'faro_derecho',
  left_taillight: 'piloto_izquierdo',
  right_taillight: 'piloto_derecho',
  front_left_wheel: 'llanta_delantera_izquierda',
  front_right_wheel: 'llanta_delantera_derecha',
  rear_left_wheel: 'llanta_trasera_izquierda',
  rear_right_wheel: 'llanta_trasera_derecha',
};

export const API_TYPE_TO_TYPE: Record<ApiDamageType, DamageType> = {
  scratch: 'aranazo',
  dent: 'abolladura',
  crack: 'grieta',
  paint_damage: 'pintura',
  broken_part: 'rotura',
  other: 'otro',
};

export const API_SEVERITY_TO_SEVERITY: Record<ApiSeverity, Severity> = {
  low: 'leve',
  medium: 'moderada',
  high: 'grave',
};

const invert = <K extends string, V extends string>(r: Record<K, V>) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [v, k])) as Record<V, K>;
const PART_TO_API = invert(API_PART_TO_PART);
const SEVERITY_TO_API = invert(API_SEVERITY_TO_SEVERITY);
/** Tipos del dominio sin equivalente directo en la API se envían como `other`. */
const typeToApi = (t: DamageType): ApiDamageType => invert(API_TYPE_TO_TYPE)[t] ?? 'other';

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/* ---------- Conversión ---------- */

/** Daño de la API → daño del dominio. Los daños de la IA entran pendientes de revisión. */
export function damageFromApi(dto: DamageDTO): Damage {
  return {
    id: dto.id,
    part: API_PART_TO_PART[dto.part],
    type: API_TYPE_TO_TYPE[dto.type] ?? 'otro',
    severity: API_SEVERITY_TO_SEVERITY[dto.severity] ?? 'moderada',
    source: 'ia',
    confidence: dto.confidence,
    status: 'pendiente',
    position: dto.position
      ? { x: clamp01(dto.position.x), y: clamp01(dto.position.y), z: clamp01(dto.position.z) }
      : undefined,
    photoUrl: dto.image_url ?? undefined,
    notes: dto.description ?? undefined,
    detectedAt: dto.detected_at ?? new Date().toISOString(),
  };
}

/** Daño del dominio → DTO de la API (p. ej. para guardar daños añadidos por un técnico). */
export function damageToApi(d: Damage): DamageDTO {
  return {
    id: d.id,
    type: typeToApi(d.type),
    severity: SEVERITY_TO_API[d.severity],
    part: PART_TO_API[d.part],
    position: d.position ?? null,
    confidence: d.confidence ?? 1,
    image_url: d.photoUrl ?? null,
    description: d.notes ?? null,
    detected_at: d.detectedAt,
  };
}

/** Descarga los daños de un vehículo desde el backend y los convierte al dominio. */
export async function fetchVehicleDamages(
  vehicleId: string,
  baseUrl: string = import.meta.env.VITE_API_URL ?? '',
  init?: RequestInit,
): Promise<Damage[]> {
  const res = await fetch(`${baseUrl}/vehicles/${encodeURIComponent(vehicleId)}/damages`, init);
  if (!res.ok) throw new Error(`La API respondió ${res.status} al pedir los daños de ${vehicleId}`);
  const body = (await res.json()) as VehicleDamagesDTO;
  return body.damages.map(damageFromApi);
}

/* ---------- Ejemplo ---------- */

/**
 * DATOS FICTICIOS DE DEMOSTRACIÓN. Respuesta de ejemplo de la API, útil para
 * probar el visor o el backend; no corresponde a ningún vehículo real.
 */
export const DEMO_VEHICLE_DAMAGES: VehicleDamagesDTO = {
  vehicle_id: 'vehicle_001',
  model: 'sedan',
  damages: [
    {
      id: 'damage_001',
      type: 'scratch',
      severity: 'medium',
      part: 'front_left_door',
      position: { x: 0.97, y: 0.42, z: 0.55 },
      confidence: 0.94,
      image_url: null,
      description: 'Demo: arañazo horizontal bajo la manilla.',
    },
    {
      id: 'damage_002',
      type: 'dent',
      severity: 'high',
      part: 'rear_bumper',
      position: { x: 0.35, y: 0.3, z: 0.0 },
      confidence: 0.88,
      image_url: null,
      description: 'Demo: abolladura en la esquina trasera derecha.',
    },
    {
      id: 'damage_003',
      type: 'paint_damage',
      severity: 'low',
      part: 'hood',
      position: { x: 0.5, y: 0.6, z: 0.85 },
      confidence: 0.71,
      image_url: null,
      description: 'Demo: pérdida de barniz.',
    },
  ],
};
