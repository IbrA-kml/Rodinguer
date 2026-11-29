/**
 * Inspecciones guardadas en Tiger Data por la IA de Rodi (tabla ai_inspection_reports,
 * contrato "rodi.inspection/v1"), leídas por la API (server/, GET /api/inspections).
 * Cada informe se convierte en un VehicleRecord, el mismo tipo que pinta el panel.
 */
import type { ActiveWorkOrderStatus, Ficha, SidewallResult, TireAnalysis, TirePosition, TreadDepthResult, VehicleRecord } from '@/data/types';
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
  damage_360: { id: string; status: string | null; ficha: Ficha | null; ficha_ia?: Ficha | null }[];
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

/** Matrícula española actual (1234-BCD) o antigua (B-1234-XY), con o sin espacios/guiones. */
const PLATE_RE = /^(\d{4}[\s-]?[B-DF-HJ-NP-TV-Z]{3}|[A-Z]{1,2}[\s-]?\d{4}[\s-]?[A-Z]{1,2})$/i;

const EMPTY_TREAD: TreadDepthResult = { inner_mm: null, center_mm: null, outer_mm: null, method: 'not_measured' };

export function toVehicleRecord(row: InspectionRow): VehicleRecord {
  const rep = row.report;
  const label = row.vehicle_label || rep.vehicle?.label || 'Vehicle sense nom';
  // la matrícula es la clave del panel: sin matrícula leída, la sesión hace de identificador
  // (el código de 6 caracteres que la demo del móvil enseña arriba a la derecha)
  // el panel crea la sesión de la IA con la matrícula como nombre del vehículo
  const labelPlate = PLATE_RE.test(label.trim()) ? label.trim().toUpperCase() : null;
  const plate = row.license_plate || rep.vehicle?.plate || labelPlate || row.session_id.slice(-6).toUpperCase();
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
          interval_estimate: tread.interval_estimate ?? null,
          notes: tread.notes,
        },
        requires_review: t?.requires_review ?? true,
        review_reasons: t?.review_reasons ?? ['sense dades de la IA'],
        model_versions: t?.model_versions,
      };
      return [p, analysis];
    }),
  ) as Record<TirePosition, TireAnalysis>;
  // el vídeo más reciente con resultado (ids video360_<epoch>, en orden)
  const video = [...(rep.damage_360 ?? [])].reverse().find((v) => v.ficha) ?? null;
  return {
    vehicle: { plate, make: label, model: '', year: null, odometer_km: null },
    history: [],
    session: row.session_id,
    tires,
    ficha: video?.ficha ?? null,
    fichaIa: video?.ficha_ia ?? null,
    evidenceBase: video ? evidenceBaseFor(row.session_id, video.id) : null,
    videoId: video?.id ?? rep.damage_360?.[0]?.id ?? null,
    approval: row.approved_at ? { at: row.approved_at, by: row.approved_by_name ?? null } : null,
    job: null,
    sample: false,
  };
}

/** Inspecciones de Tiger Data visibles para el usuario (mecánico/admin: todas; cliente: las suyas). */
export async function fetchInspections(apiFetch: (path: string, init?: RequestInit) => Promise<Response>, signal?: AbortSignal): Promise<VehicleRecord[]> {
  const res = await apiFetch('/api/inspections', { signal });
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

/* ---------- Vehículos registrados por los clientes (portal) ---------- */

interface ClientVehicleRow {
  id: string;
  license_plate: string;
  make: string;
  model: string;
  year: number | null;
  odometer_km: number | null;
  active_work_order?: {
    id: string;
    order_number: string;
    status: ActiveWorkOrderStatus;
    created_at: string;
    mechanic: string | null;
    mechanic_sub: string | null;
    mine?: boolean;
  } | null;
  last_service?: { id: string; order_number: string; completed_at: string; workshop: string } | null;
}

/** Ficha vacía de un vehículo que el cliente ha dado de alta y aún no se ha inspeccionado. */
function vehicleOnlyRecord(v: ClientVehicleRow): VehicleRecord {
  const empty = (p: TirePosition): TireAnalysis => ({
    tire_id: p,
    sidewall: null,
    tread_depth: { ...EMPTY_TREAD },
    requires_review: true,
    review_reasons: [],
  });
  const tires: Record<TirePosition, TireAnalysis> = {
    front_left: empty('front_left'),
    front_right: empty('front_right'),
    rear_left: empty('rear_left'),
    rear_right: empty('rear_right'),
  };
  return {
    vehicle: { plate: v.license_plate, make: v.make, model: v.model, year: v.year, odometer_km: v.odometer_km },
    history: [],
    session: null,
    tires,
    ficha: null,
    evidenceBase: null,
    job: null,
    sample: false,
  };
}

/**
 * Lo que el mecánico ve en el panel: las inspecciones de Tiger Data y los vehículos que los
 * clientes han registrado en su portal (aunque aún no tengan inspección). Una inspección con
 * la matrícula de un vehículo registrado se queda con su marca, modelo, año y km.
 */
export async function fetchWorkshopRecords(apiFetch: (path: string, init?: RequestInit) => Promise<Response>, signal?: AbortSignal): Promise<VehicleRecord[]> {
  const [insp, veh] = await Promise.allSettled([
    fetchInspections(apiFetch, signal),
    apiFetch('/api/client/vehicles', { signal }).then((r) => (r.ok ? (r.json() as Promise<{ vehicles: ClientVehicleRow[] }>) : Promise.reject(new Error(`HTTP ${r.status}`)))),
  ]);
  const records = insp.status === 'fulfilled' ? insp.value : [];
  const vehicles = veh.status === 'fulfilled' ? veh.value.vehicles : [];
  const key = (p: string) => p.toUpperCase().replace(/[\s-]/g, '');
  const byPlate = new Map<string, VehicleRecord>();
  for (const record of records) {
    const plateKey = key(record.vehicle.plate);
    if (!byPlate.has(plateKey)) byPlate.set(plateKey, record);
  }
  const registered = new Set<string>();
  for (const v of vehicles) {
    const plateKey = key(v.license_plate);
    if (registered.has(plateKey)) continue;
    registered.add(plateKey);
    const record = byPlate.get(plateKey) ?? vehicleOnlyRecord(v);
    byPlate.set(plateKey, {
      ...record,
      vehicleId: v.id,
      vehicle: { ...record.vehicle, plate: v.license_plate, make: v.make, model: v.model, year: v.year, odometer_km: v.odometer_km },
      job: v.active_work_order ? {
        orderId: v.active_work_order.id,
        orderNumber: v.active_work_order.order_number,
        mechanicSub: v.active_work_order.mechanic_sub,
        mine: Boolean(v.active_work_order.mine),
        mechanic: v.active_work_order.mechanic,
        bay: null,
        status: v.active_work_order.status,
        queued_at: v.active_work_order.created_at,
      } : null,
      history: v.last_service ? [{
        id: v.last_service.id,
        date: v.last_service.completed_at,
        title: `Ordre ${v.last_service.order_number}`,
        odometer_km: null,
        workshop: v.last_service.workshop,
      }] : [],
    });
  }
  return [...byPlate.values()];
}
