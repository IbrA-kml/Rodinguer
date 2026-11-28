/**
 * Implementación en memoria con DATOS DE DEMOSTRACIÓN.
 * Los cambios se pierden al recargar la página. Ver repository.ts.
 */
import { DEMO_ACTIVITY, DEMO_INSPECTIONS, DEMO_NOTIFICATIONS, DEMO_TECHNICIAN } from '@/data/demo';
import type { Activity, AppNotification, Damage, Inspection } from '@/data/types';
import { normalizePlate } from '@/lib/format';
import type { InspectionRepository } from './repository';

/** Latencia artificial para que se vean los estados de carga. No simula IA. */
const LATENCY_MS = Number(import.meta.env.VITE_DEMO_LATENCY_MS ?? 280);

const clone = <T,>(v: T): T => structuredClone(v);
const wait = <T,>(value: T) =>
  LATENCY_MS > 0
    ? new Promise<T>((r) => setTimeout(() => r(clone(value)), LATENCY_MS))
    : Promise.resolve(clone(value));

let inspections: Inspection[] = clone(DEMO_INSPECTIONS);
let activity: Activity[] = clone(DEMO_ACTIVITY);
let notifications: AppNotification[] = clone(DEMO_NOTIFICATIONS);
const listeners = new Set<() => void>();
let seq = 149;

function emit() {
  listeners.forEach((l) => l());
}

function log(kind: Activity['kind'], message: string, inspectionId?: string) {
  activity = [{ id: `act-${Date.now()}`, kind, message, at: new Date().toISOString(), inspectionId }, ...activity];
}

function find(id: string): Inspection {
  const ins = inspections.find((i) => i.id === id);
  if (!ins) throw new Error(`Inspección ${id} no encontrada`);
  return ins;
}

export const demoRepository: InspectionRepository = {
  isDemo: true,
  aiConnected: false,

  listInspections: () =>
    wait([...inspections].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),

  getInspection: (id) => wait(inspections.find((i) => i.id === id)),

  createInspection: async (input) => {
    const n = seq++;
    const nowIso = new Date().toISOString();
    const ins: Inspection = {
      id: `ins-${String(n).padStart(4, '0')}`,
      code: `INS-2026-${String(n).padStart(4, '0')}`,
      vehicle: {
        id: `veh-${n}`,
        plate: normalizePlate(input.plate),
        brand: input.brand.trim(),
        model: input.model.trim(),
        year: input.year,
        mileage: input.mileage,
        client: { name: input.clientName.trim(), phone: input.clientPhone, email: input.clientEmail },
      },
      type: input.type,
      status: 'en_curso',
      step: 0,
      technician: DEMO_TECHNICIAN,
      createdAt: nowIso,
      updatedAt: nowIso,
      media: [],
      tires: [],
      damages: [],
      notes: input.notes,
    };
    inspections = [ins, ...inspections];
    log('inspeccion_creada', `Nueva inspección creada para ${ins.vehicle.plate}`, ins.id);
    emit();
    return wait(ins);
  },

  updateInspection: async (id, patch) => {
    const current = find(id);
    const next: Inspection = { ...current, ...clone(patch), updatedAt: new Date().toISOString() };
    inspections = inspections.map((i) => (i.id === id ? next : i));
    if (patch.status === 'completada' && current.status !== 'completada') {
      log('inspeccion_completada', `Inspección completada: ${next.vehicle.plate}`, id);
    }
    emit();
    return wait(next);
  },

  setDamageStatus: async (inspectionId, damageId, status) => {
    const ins = find(inspectionId);
    let updated: Damage | undefined;
    const damages = ins.damages.map((dm) => {
      if (dm.id !== damageId) return dm;
      updated = { ...dm, status };
      return updated;
    });
    if (!updated) throw new Error(`Daño ${damageId} no encontrado`);
    inspections = inspections.map((i) =>
      i.id === inspectionId ? { ...i, damages, updatedAt: new Date().toISOString() } : i,
    );
    if (status !== 'pendiente') {
      log(
        status === 'confirmada' ? 'danio_confirmado' : 'danio_descartado',
        `${DEMO_TECHNICIAN} ${status === 'confirmada' ? 'confirmó' : 'descartó'} un daño en ${ins.vehicle.plate}`,
        inspectionId,
      );
    }
    emit();
    return wait(updated);
  },

  addDamage: async (inspectionId, input) => {
    const ins = find(inspectionId);
    const dm: Damage = { ...input, id: `dmg-${Date.now()}`, detectedAt: new Date().toISOString() };
    inspections = inspections.map((i) =>
      i.id === inspectionId ? { ...i, damages: [...ins.damages, dm], updatedAt: dm.detectedAt } : i,
    );
    emit();
    return wait(dm);
  },

  listActivity: () => wait(activity.slice(0, 12)),
  listNotifications: () => wait(notifications),
  markNotificationsRead: async () => {
    notifications = notifications.map((n) => ({ ...n, read: true }));
    emit();
    await wait(null);
  },

  subscribe: (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
