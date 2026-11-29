/**
 * Opinió de les persones sobre els danys del cotxe (API server/src/routes/damageFeedback.ts):
 *  - danys que el client afegeix (text + punt a l'esquema) perquè la IA no els ha vist;
 *  - «accepta / refuta» de cada problema, una opinió del client i una del taller.
 * Clau d'un dany de la IA o de l'informe: `<vídeo>:<origen>:<id>`; d'un dany del client: `client:<id>`.
 */
import type { Severidad } from '@/data/types';

type ApiFetch = (path: string, init?: RequestInit) => Promise<Response>;

export type Verdict = 'accepta' | 'refuta';
export type Side = 'cliente' | 'taller';

export interface ClientReport {
  id: string;
  zona: string;
  u: number;
  v: number;
  descripcion: string;
  severidad: Severidad;
  author_name: string | null;
  author_role: 'cliente' | 'mecanico' | 'admin';
  created_at: string;
}

export interface VerdictRow {
  dano_key: string;
  side: Side;
  verdict: Verdict;
  author_name: string | null;
  comment: string | null;
  updated_at: string;
}

export interface DamageFeedback {
  reports: ClientReport[];
  verdicts: VerdictRow[];
  /** L'informe de la revisió ja s'ha enviat: els danys no es poden modificar. */
  locked?: boolean;
}

export const EMPTY_FEEDBACK: DamageFeedback = { reports: [], verdicts: [] };

export const danoKey = (videoId: string | null | undefined, source: string, id: number) => `${videoId ?? 'sense-video'}:${source}:${id}`;
export const reportKey = (id: string) => `client:${id}`;

/** Opinions per clau i costat: verdicts.get(key)?.cliente */
export function verdictMap(rows: VerdictRow[]): Map<string, Partial<Record<Side, VerdictRow>>> {
  const m = new Map<string, Partial<Record<Side, VerdictRow>>>();
  for (const r of rows) m.set(r.dano_key, { ...m.get(r.dano_key), [r.side]: r });
  return m;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || body?.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const base = (vehicleId: string) => `/api/vehicles/${encodeURIComponent(vehicleId)}`;

export const getFeedback = (apiFetch: ApiFetch, vehicleId: string, signal?: AbortSignal) =>
  apiFetch(`${base(vehicleId)}/damage-feedback`, { signal }).then((r) => json<DamageFeedback>(r));

export const addReport = (
  apiFetch: ApiFetch,
  vehicleId: string,
  body: { zona: string; u: number; v: number; descripcion: string; severidad: Severidad },
) => apiFetch(`${base(vehicleId)}/damage-reports`, { method: 'POST', body: JSON.stringify(body) }).then((r) => json<{ report: ClientReport }>(r));

export const deleteReport = (apiFetch: ApiFetch, vehicleId: string, reportId: string) =>
  apiFetch(`${base(vehicleId)}/damage-reports/${encodeURIComponent(reportId)}`, { method: 'DELETE' }).then((r) => json<{ ok: true }>(r));

export const setVerdict = (apiFetch: ApiFetch, vehicleId: string, dano_key: string, verdict: Verdict | null) =>
  apiFetch(`${base(vehicleId)}/damage-verdicts`, { method: 'PUT', body: JSON.stringify({ dano_key, verdict }) }).then((r) =>
    json<{ verdict: VerdictRow | null }>(r),
  );
