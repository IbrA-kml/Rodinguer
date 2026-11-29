/**
 * Inspecciones guardadas en Tiger Data por la IA de Rodi (tabla ai_inspection_reports,
 * contrato "rodi.inspection/v1"), leídas por la API (server/, GET /api/inspections).
 * Cada informe se convierte en un VehicleRecord, el mismo tipo que pinta el panel.
 */
import type { Ficha, SidewallResult, TireAnalysis, TirePosition, TreadDepthResult, VehicleRecord } from '@/data/types';
import { evidenceBaseFor } from '@/services/rodiApi';

const POSITIONS: TirePosition[] = ['front_left', 'front_right', 'rear_left', 'rear_right'];

interface ReportTire {
  sidewall: SidewallResult | null;
  tread_depth: TreadDepthResult;
  requires_review: boolean;
  review_reasons: string[];
  model_versions?: Record<string, string>;
  copied_from?: string | null;
}

export interface InspectionReport {
  schema: string;
  session: string;
  created?: string | null;
  updated?: string | null;
  vehicle: { label: string | null; plate: string | null };
  tires: Record<TirePosition, ReportTire>;
  damage_360: { id: string; status: string | null; ficha: Ficha | null }[];
}

export interface InspectionRow {
  session_id: string;
  license_plate: string | null;
  vehicle_label: string | null;
  updated_at: string;
  report: InspectionReport;
  approved_at?: string | null;
  approved_by_name?: string | null;
}

const EMPTY_TREAD: TreadDepthResult = { inner_mm: null, center_mm: null, outer_mm: null, method: 'not_measured' };

export function toVehicleRecord(row: InspectionRow): VehicleRecord {
  const rep = row.report;
  const label = row.vehicle_label || rep.vehicle?.label || 'Vehículo sin nombre';
  // la matrícula es la clave del panel: sin matrícula leída, la sesión hace de identificador
  // (el código de 6 caracteres que la demo del móvil enseña arriba a la derecha)
  const plate = row.license_plate || rep.vehicle?.plate || row.session_id.slice(-6).toUpperCase();
  const tires = Object.fromEntries(
    POSITIONS.map((p) => {
      const t = rep.tires?.[p];
      const tread = t?.tread_depth ?? EMPTY_TREAD;
      const analysis: TireAnalysis = {
        tire_id: p,
        sidewall: t?.sidewall ?? null,
        tread_depth: {
          inner_mm: tread.inner_mm ?? null,
          center_mm: tread.center_mm ?? null,
          outer_mm: tread.outer_mm ?? null,
          method: tread.method ?? 'not_measured',
          notes: tread.notes,
        },
        requires_review: t?.requires_review ?? true,
        review_reasons: t?.review_reasons ?? ['sin datos de la IA'],
        model_versions: t?.model_versions,
      };
      return [p, analysis];
    }),
  ) as Record<TirePosition, TireAnalysis>;
  const video = rep.damage_360?.find((v) => v.ficha) ?? null;
  return {
    vehicle: { plate, make: label, model: '', year: null, odometer_km: null },
    history: [],
    session: row.session_id,
    tires,
    ficha: video?.ficha ?? null,
    evidenceBase: video ? evidenceBaseFor(row.session_id, video.id) : null,
    videoId: video?.id ?? rep.damage_360?.[0]?.id ?? null,
    approval: row.approved_at ? { at: row.approved_at, by: row.approved_by_name ?? null } : null,
    job: null,
    sample: false,
  };
}

/** Inspecciones de Tiger Data visibles para el usuario (mecánico/admin: todas; cliente: las suyas). */
export async function fetchInspections(apiFetch: (path: string, init?: RequestInit) => Promise<Response>): Promise<VehicleRecord[]> {
  const res = await apiFetch('/api/inspections');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { inspections: InspectionRow[] };
  const seen = new Set<string>();
  const out: VehicleRecord[] = [];
  for (const row of body.inspections) {
    const r = toVehicleRecord(row);
    if (seen.has(r.vehicle.plate)) continue; // la más reciente de cada coche
    seen.add(r.vehicle.plate);
    out.push(r);
  }
  return out;
}
