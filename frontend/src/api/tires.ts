/**
 * Cliente tipado para la API de análisis de neumáticos (FastAPI).
 *
 * URL base configurable con `VITE_API_URL` (por defecto `http://localhost:8000`).
 * Mantiene todos los campos anulables (`| null`) fieles al contrato del backend:
 * un campo `null` nunca se convierte en `0` ni en cadena vacía.
 */

const DEFAULT_API_URL = 'http://localhost:8000';
const DEFAULT_TIMEOUT_MS = 10_000;
const SIDEWALL_TIMEOUT_MS = 25_000;

export interface DotInfo {
  raw: string | null;
  week: number | null;
  year: number | null;
  [key: string]: unknown;
}

export interface SidewallRegion {
  text?: string | null;
  confidence?: number | null;
  label?: string | null;
  bbox?: number[] | { x: number; y: number; w: number; h: number } | null;
  [key: string]: unknown;
}

export interface SidewallParseResult {
  raw_text: string | null;
  size_text: string | null;
  width_mm: number | null;
  aspect_ratio: number | null;
  construction: string | null;
  rim_inches: number | null;
  load_index: number | null;
  load_index_dual: number | null;
  load_kg: number | null;
  speed_rating: string | null;
  speed_kmh: number | null;
  brand: string | null;
  model: string | null;
  dot: DotInfo | null;
  flags: string[];
  confidence: number | null;
  warnings: string[];
  regions?: SidewallRegion[] | null;
  source?: string | null;
}

export type TreadDepthMethod = 'manual_gauge' | 'coin_reference' | 'not_measured' | (string & {});

export type TreadZone = 'inner' | 'center' | 'outer';

export type TreadCoinLineSource = 'auto' | 'manual';

export interface TreadCoinResult {
  zone: TreadZone;
  depth_mm: number | null;
  confidence: number | null;
  /** [cx, cy, r] en píxels de la imatge original (naturalWidth × naturalHeight). */
  coin: [number, number, number] | null;
  /** Posició Y de la línia de la goma en píxels de la imatge original (naturalHeight). */
  tread_line_y: number | null;
  line_source: TreadCoinLineSource | null;
  mm_per_px: number | null;
  method: 'coin_reference' | (string & {});
  warnings: string[];
}

export type TreadDepthInterval =
  | [number, number]
  | { min_mm?: number | null; max_mm?: number | null; [key: string]: unknown }
  | string
  | null;

export interface TreadDepthResult {
  inner_mm: number | null;
  center_mm: number | null;
  outer_mm: number | null;
  method: TreadDepthMethod;
  interval_estimate: TreadDepthInterval;
  notes: string | null;
}

export interface TireAnalysis {
  tire_id: string | null;
  sidewall: SidewallParseResult;
  tread_depth: TreadDepthResult;
  requires_review: boolean;
  review_reasons: string[];
  model_versions: Record<string, string | null>;
  processing_ms: number | null;
}

export interface ManualTreadInput {
  inner_mm?: number | null;
  center_mm?: number | null;
  outer_mm?: number | null;
}

export interface SidewallCorrectionInput {
  text: string;
  tire_id?: string;
}

export interface SidewallCorrectionResult {
  sidewall: SidewallParseResult;
  analysis: TireAnalysis | null;
  endpointUsed: '/tires/sidewall/correct' | '/tires/parse';
}

export interface TiresApiRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type TiresApiErrorKind = 'network' | 'timeout' | 'http' | 'parse';

export class TiresApiError extends Error {
  readonly kind: TiresApiErrorKind;
  readonly status: number | null;
  readonly detail: string | null;
  readonly warnings: string[];
  readonly endpoint: string;
  readonly rawBody?: unknown;

  constructor(params: {
    message: string;
    kind: TiresApiErrorKind;
    endpoint: string;
    status?: number | null;
    detail?: string | null;
    warnings?: string[];
    rawBody?: unknown;
    cause?: unknown;
  }) {
    super(params.message);
    this.name = 'TiresApiError';
    this.kind = params.kind;
    this.endpoint = params.endpoint;
    this.status = params.status ?? null;
    this.detail = params.detail ?? null;
    this.warnings = params.warnings ?? [];
    this.rawBody = params.rawBody;
    if (params.cause !== undefined) {
      (this as { cause?: unknown }).cause = params.cause;
    }
  }

  /** true cuando el backend no ha respondido (red caída, CORS/conexión rechazada o timeout). */
  get isUnavailable(): boolean {
    return this.kind === 'network' || this.kind === 'timeout';
  }
}

export function isBackendUnavailableError(err: unknown): err is TiresApiError {
  return err instanceof TiresApiError && err.isUnavailable;
}

export function getTiresApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return (trimmed || DEFAULT_API_URL).replace(/\/+$/, '');
}

/* ---------- Normalización segura de respuestas ---------- */

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asNullableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === 'string' ? item.trim() : String(item))).filter(Boolean);
}

function normalizeDotInfo(value: unknown): DotInfo | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const raw = value.trim();
    return raw ? { raw, week: null, year: null } : null;
  }
  const obj = asRecord(value);
  if (!obj) return null;
  const raw = asNullableString(obj.raw);
  const week = asNullableNumber(obj.week);
  const year = asNullableNumber(obj.year);
  if (raw === null && week === null && year === null) return null;
  return { ...obj, raw, week, year };
}

export function normalizeSidewallParseResult(value: unknown): SidewallParseResult {
  const obj = asRecord(value) ?? {};
  return {
    raw_text: asNullableString(obj.raw_text),
    size_text: asNullableString(obj.size_text),
    width_mm: asNullableNumber(obj.width_mm),
    aspect_ratio: asNullableNumber(obj.aspect_ratio),
    construction: asNullableString(obj.construction),
    rim_inches: asNullableNumber(obj.rim_inches),
    load_index: asNullableNumber(obj.load_index),
    load_index_dual: asNullableNumber(obj.load_index_dual),
    load_kg: asNullableNumber(obj.load_kg),
    speed_rating: asNullableString(obj.speed_rating),
    speed_kmh: asNullableNumber(obj.speed_kmh),
    brand: asNullableString(obj.brand),
    model: asNullableString(obj.model),
    dot: normalizeDotInfo(obj.dot),
    flags: asStringArray(obj.flags),
    confidence: asNullableNumber(obj.confidence),
    warnings: asStringArray(obj.warnings),
    regions: Array.isArray(obj.regions) ? (obj.regions as SidewallRegion[]) : null,
    source: asNullableString(obj.source),
  };
}

export function normalizeTreadDepthResult(value: unknown): TreadDepthResult {
  const obj = asRecord(value) ?? {};
  const inner_mm = asNullableNumber(obj.inner_mm);
  const center_mm = asNullableNumber(obj.center_mm);
  const outer_mm = asNullableNumber(obj.outer_mm);
  const hasAny = inner_mm !== null || center_mm !== null || outer_mm !== null;
  const method = asNullableString(obj.method) ?? (hasAny ? 'manual_gauge' : 'not_measured');
  const intervalRaw = obj.interval_estimate;
  const interval_estimate: TreadDepthInterval =
    intervalRaw === undefined || intervalRaw === null ? null : (intervalRaw as TreadDepthInterval);

  return {
    inner_mm,
    center_mm,
    outer_mm,
    method,
    interval_estimate,
    notes: asNullableString(obj.notes),
  };
}

function asTreadZone(value: unknown, fallback: TreadZone): TreadZone {
  if (value === 'inner' || value === 'center' || value === 'outer') return value;
  return fallback;
}

function asCoinTuple(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const cx = asNullableNumber(value[0]);
  const cy = asNullableNumber(value[1]);
  const r = asNullableNumber(value[2]);
  if (cx === null || cy === null || r === null || r <= 0) return null;
  return [cx, cy, r];
}

export function normalizeTreadCoinResult(value: unknown, fallbackZone: TreadZone): TreadCoinResult {
  const obj = asRecord(value) ?? {};
  const rawSource = asNullableString(obj.line_source);
  const line_source: TreadCoinLineSource | null =
    rawSource === 'auto' || rawSource === 'manual' ? rawSource : null;

  return {
    zone: asTreadZone(obj.zone, fallbackZone),
    depth_mm: asNullableNumber(obj.depth_mm),
    confidence: asNullableNumber(obj.confidence),
    coin: asCoinTuple(obj.coin),
    tread_line_y: asNullableNumber(obj.tread_line_y),
    line_source,
    mm_per_px: asNullableNumber(obj.mm_per_px),
    method: asNullableString(obj.method) ?? 'coin_reference',
    warnings: asStringArray(obj.warnings),
  };
}

export function normalizeTireAnalysis(value: unknown): TireAnalysis {
  const obj = asRecord(value) ?? {};
  const rawVersions = asRecord(obj.model_versions) ?? {};
  const model_versions: Record<string, string | null> = {};
  for (const [key, val] of Object.entries(rawVersions)) {
    model_versions[key] = val === null || val === undefined ? null : String(val);
  }
  const review_reasons = asStringArray(obj.review_reasons);
  const requires_review =
    typeof obj.requires_review === 'boolean' ? obj.requires_review : review_reasons.length > 0;

  return {
    tire_id: asNullableString(obj.tire_id),
    sidewall: normalizeSidewallParseResult(obj.sidewall),
    tread_depth: normalizeTreadDepthResult(obj.tread_depth),
    requires_review,
    review_reasons,
    model_versions,
    processing_ms: asNullableNumber(obj.processing_ms),
  };
}

/* ---------- Formateo de campos estructurados ---------- */

export function composeSidewallSize(sidewall: SidewallParseResult): string | null {
  if (sidewall.size_text) return sidewall.size_text;
  if (sidewall.width_mm !== null && sidewall.aspect_ratio !== null && sidewall.rim_inches !== null) {
    const construction = sidewall.construction ?? 'R';
    return `${sidewall.width_mm}/${sidewall.aspect_ratio} ${construction}${sidewall.rim_inches}`;
  }
  return null;
}

export function formatDotInfo(dot: DotInfo | null | undefined): string | null {
  if (!dot) return null;
  if (dot.raw) return dot.raw;
  if (dot.week !== null && dot.year !== null) {
    const weekStr = String(dot.week).padStart(2, '0');
    const yearStr = String(dot.year).slice(-2).padStart(2, '0');
    return `${weekStr}${yearStr}`;
  }
  return null;
}

export function formatIntervalEstimate(interval: TreadDepthInterval | undefined): string | null {
  if (interval === null || interval === undefined) return null;
  if (typeof interval === 'string') return interval.trim() || null;
  if (Array.isArray(interval) && interval.length >= 2) {
    const [a, b] = interval;
    if (typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b)) {
      return `${a.toFixed(1).replace('.', ',')} – ${b.toFixed(1).replace('.', ',')} mm`;
    }
  }
  const obj = asRecord(interval);
  if (obj) {
    const min = asNullableNumber(obj.min_mm ?? obj.min);
    const max = asNullableNumber(obj.max_mm ?? obj.max);
    if (min !== null && max !== null) {
      return `${min.toFixed(1).replace('.', ',')} – ${max.toFixed(1).replace('.', ',')} mm`;
    }
  }
  return null;
}

/* ---------- Transporte HTTP con timeout y errores tipados ---------- */

function extractFastApiError(body: unknown, status: number): { detail: string | null; warnings: string[] } {
  if (typeof body === 'string') {
    const trimmed = body.trim();
    return { detail: trimmed || `Error HTTP ${status}`, warnings: [] };
  }
  const obj = asRecord(body);
  if (!obj) return { detail: `Error HTTP ${status}`, warnings: [] };

  const warnings = asStringArray(obj.warnings);
  const rawDetail = obj.detail;

  if (typeof rawDetail === 'string' && rawDetail.trim()) {
    return { detail: rawDetail.trim(), warnings };
  }
  if (Array.isArray(rawDetail)) {
    const messages = rawDetail
      .map((entry) => {
        const item = asRecord(entry);
        if (!item) return String(entry);
        const msg = typeof item.msg === 'string' ? item.msg : JSON.stringify(item);
        const loc = Array.isArray(item.loc)
          ? item.loc.filter((part) => part !== 'body').map(String).join('.')
          : '';
        return loc ? `${loc}: ${msg}` : msg;
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return { detail: messages.join(' · '), warnings };
    }
  }
  if (typeof obj.message === 'string' && obj.message.trim()) {
    return { detail: obj.message.trim(), warnings };
  }
  if (typeof obj.error === 'string' && obj.error.trim()) {
    return { detail: obj.error.trim(), warnings };
  }
  return { detail: `Error HTTP ${status}`, warnings };
}

/**
 * Detecta si FastAPI rechazó el cuerpo entero porque esperaba JSON en lugar de Form
 * (evitando reintentar en errores 422 de validación de campos individuales).
 */
function isBodyFormatMismatchError(err: unknown): boolean {
  if (!(err instanceof TiresApiError) || err.kind !== 'http') return false;
  if (err.status === 415) return true;
  if (err.status !== 422) return false;
  const obj = asRecord(err.rawBody);
  if (!obj || !Array.isArray(obj.detail)) return false;
  return obj.detail.some((entry) => {
    const item = asRecord(entry);
    if (!item) return false;
    const loc = Array.isArray(item.loc) ? item.loc.map(String) : [];
    const type = typeof item.type === 'string' ? item.type : '';
    return (
      (loc.length === 1 && loc[0] === 'body') ||
      type === 'json_invalid' ||
      type === 'model_attributes_type' ||
      type === 'dict_type'
    );
  });
}

async function requestJson(
  endpoint: string,
  init: RequestInit,
  options?: TiresApiRequestOptions,
): Promise<unknown> {
  const url = `${getTiresApiBaseUrl()}${endpoint}`;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new TiresApiError({
        kind: 'timeout',
        endpoint,
        message: `Tiempo de espera agotado (${Math.round(timeoutMs / 1000)} s) al contactar con el backend.`,
        cause: err,
      });
    }
    throw new TiresApiError({
      kind: 'network',
      endpoint,
      message: 'No se pudo conectar con el backend de neumáticos.',
      cause: err,
    });
  } finally {
    window.clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onCallerAbort);
  }

  const contentType = response.headers.get('content-type') ?? '';
  let body: unknown = null;
  try {
    if (contentType.includes('application/json')) {
      body = await response.json();
    } else {
      const text = await response.text();
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
    }
  } catch (err) {
    if (response.ok) {
      throw new TiresApiError({
        kind: 'parse',
        endpoint,
        status: response.status,
        message: 'La respuesta del backend no tiene un formato JSON válido.',
        cause: err,
      });
    }
  }

  if (!response.ok) {
    const { detail, warnings } = extractFastApiError(body, response.status);
    throw new TiresApiError({
      kind: 'http',
      endpoint,
      status: response.status,
      detail,
      warnings,
      rawBody: body,
      message: detail ?? `Error HTTP ${response.status} en ${endpoint}`,
    });
  }

  return body;
}

/* ---------- Endpoints públicos ---------- */

/**
 * Envía la fotografía del flanco de un neumático (`POST /tires/sidewall`).
 */
export async function analyzeTireSidewall(
  image: File,
  tireId?: string,
  options?: TiresApiRequestOptions,
): Promise<TireAnalysis> {
  const form = new FormData();
  form.append('image', image);
  if (tireId && tireId.trim()) {
    form.append('tire_id', tireId.trim());
  }

  const data = await requestJson(
    '/tires/sidewall',
    { method: 'POST', body: form },
    { timeoutMs: SIDEWALL_TIMEOUT_MS, ...options },
  );
  return normalizeTireAnalysis(data);
}

/**
 * Interpreta y valida un texto de flanco/medida (`POST /tires/parse`).
 */
export async function parseTireText(
  text: string,
  options?: TiresApiRequestOptions,
): Promise<SidewallParseResult> {
  const endpoint = '/tires/parse';
  const form = new URLSearchParams();
  form.set('text', text);

  let data: unknown;
  try {
    data = await requestJson(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      options,
    );
  } catch (err) {
    if (!isBodyFormatMismatchError(err)) throw err;
    data = await requestJson(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      },
      options,
    );
  }

  const obj = asRecord(data);
  if (obj && asRecord(obj.sidewall)) {
    return normalizeSidewallParseResult(obj.sidewall);
  }
  return normalizeSidewallParseResult(data);
}

/**
 * Envía una corrección manual de la medida (`POST /tires/sidewall/correct`)
 * y hace fallback transparente a `POST /tires/parse` si el endpoint no existe (404/405/501).
 */
export async function correctTireSidewall(
  input: SidewallCorrectionInput,
  options?: TiresApiRequestOptions,
): Promise<SidewallCorrectionResult> {
  const endpoint = '/tires/sidewall/correct';
  const form = new URLSearchParams();
  form.set('text', input.text);
  if (input.tire_id && input.tire_id.trim()) {
    form.set('tire_id', input.tire_id.trim());
  }

  let data: unknown;
  try {
    data = await requestJson(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      options,
    );
  } catch (err) {
    if (
      err instanceof TiresApiError &&
      err.kind === 'http' &&
      (err.status === 404 || err.status === 405 || err.status === 501)
    ) {
      const sidewall = await parseTireText(input.text, options);
      return { sidewall, analysis: null, endpointUsed: '/tires/parse' };
    }
    if (!isBodyFormatMismatchError(err)) throw err;

    try {
      data = await requestJson(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: input.text,
            ...(input.tire_id ? { tire_id: input.tire_id } : {}),
          }),
        },
        options,
      );
    } catch (jsonErr) {
      if (
        jsonErr instanceof TiresApiError &&
        jsonErr.kind === 'http' &&
        (jsonErr.status === 404 || jsonErr.status === 405 || jsonErr.status === 501)
      ) {
        const sidewall = await parseTireText(input.text, options);
        return { sidewall, analysis: null, endpointUsed: '/tires/parse' };
      }
      throw jsonErr;
    }
  }

  const obj = asRecord(data);
  if (obj && asRecord(obj.sidewall)) {
    const analysis = normalizeTireAnalysis(obj);
    return { sidewall: analysis.sidewall, analysis, endpointUsed: '/tires/sidewall/correct' };
  }
  return {
    sidewall: normalizeSidewallParseResult(data),
    analysis: null,
    endpointUsed: '/tires/sidewall/correct',
  };
}

/**
 * Registra profundidades medidas con profundímetro (`POST /tires/tread/manual`).
 * Soporta tanto `Form(...)` como cuerpo JSON en FastAPI.
 */
export async function submitManualTread(
  input: ManualTreadInput,
  options?: TiresApiRequestOptions,
): Promise<TreadDepthResult> {
  const endpoint = '/tires/tread/manual';
  const normalizedInput = {
    inner_mm: typeof input.inner_mm === 'number' && Number.isFinite(input.inner_mm) ? input.inner_mm : null,
    center_mm: typeof input.center_mm === 'number' && Number.isFinite(input.center_mm) ? input.center_mm : null,
    outer_mm: typeof input.outer_mm === 'number' && Number.isFinite(input.outer_mm) ? input.outer_mm : null,
  };

  const form = new URLSearchParams();
  if (normalizedInput.inner_mm !== null) form.set('inner_mm', String(normalizedInput.inner_mm));
  if (normalizedInput.center_mm !== null) form.set('center_mm', String(normalizedInput.center_mm));
  if (normalizedInput.outer_mm !== null) form.set('outer_mm', String(normalizedInput.outer_mm));

  let data: unknown;
  try {
    data = await requestJson(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      options,
    );
  } catch (err) {
    if (!isBodyFormatMismatchError(err)) throw err;
    data = await requestJson(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(normalizedInput),
      },
      options,
    );
  }

  return normalizeTreadDepthResult(data);
}

/**
 * Mesura la profunditat del solc amb una moneda d'1 € com a referència (`POST /tires/tread/coin`).
 * `treadLineY` (opcional) indica la posició Y en píxels de la imatge original (`naturalHeight`).
 */
export async function measureTreadWithCoin(
  image: File,
  zone: TreadZone,
  treadLineY?: number,
  options?: TiresApiRequestOptions,
): Promise<TreadCoinResult> {
  const form = new FormData();
  form.append('image', image);
  form.append('zone', zone);
  if (typeof treadLineY === 'number' && Number.isFinite(treadLineY)) {
    form.append('tread_line_y', String(Math.round(treadLineY)));
  }

  const data = await requestJson(
    '/tires/tread/coin',
    { method: 'POST', body: form },
    { timeoutMs: SIDEWALL_TIMEOUT_MS, ...options },
  );
  return normalizeTreadCoinResult(data, zone);
}
