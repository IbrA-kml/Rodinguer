import {
  composeSidewallSize,
  formatDotInfo,
  formatIntervalEstimate,
  type SidewallParseResult,
  type TireAnalysis,
  type TreadCoinResult,
  type TreadDepthResult,
} from '@/api/tires';
import type { Tire, TireDataOrigin, TireDepth, TireStatus, TreadZoneKey } from '@/data/types';
import { formatMm } from './format';

/** Profundidad mínima legal del dibujo en España (mm). */
export const LEGAL_MIN_DEPTH_MM = 1.6;
/** Por debajo de este valor se recomienda vigilar el neumático (mm). */
export const WARNING_DEPTH_MM = 3;
/** Profundidad de un neumático nuevo de turismo, para escalar las barras (mm). */
export const NEW_TIRE_DEPTH_MM = 8;

/** Regla d'or: els camps null o undefined es mostren sempre així, mai com a 0 ni cadenes buides. */
export const NOT_READ_LABEL = 'No llegit';
export const NOT_MEASURED_LABEL = 'No mesurat';

export const TREAD_ZONE_LABEL: Record<TreadZoneKey, string> = {
  inner: 'Interior',
  center: 'Central',
  outer: 'Exterior',
};

export const TREAD_ZONES: TreadZoneKey[] = ['inner', 'center', 'outer'];

export function isMeasuredValue(mm: number | null | undefined): mm is number {
  return typeof mm === 'number' && Number.isFinite(mm);
}

export function measuredDepths(depth: TireDepth): number[] {
  return [depth.inner, depth.center, depth.outer].filter(isMeasuredValue);
}

export function hasAnyDepth(depth: TireDepth): boolean {
  return measuredDepths(depth).length > 0;
}

export function hasAllDepths(depth: TireDepth): boolean {
  return isMeasuredValue(depth.inner) && isMeasuredValue(depth.center) && isMeasuredValue(depth.outer);
}

export function minDepth(depth: TireDepth): number | null {
  const values = measuredDepths(depth);
  return values.length > 0 ? Math.min(...values) : null;
}

export function depthStatus(mm: number | null | undefined): TireStatus | null {
  if (!isMeasuredValue(mm)) return null;
  if (mm < LEGAL_MIN_DEPTH_MM) return 'sustituir';
  if (mm < WARNING_DEPTH_MM) return 'atencion';
  return 'correcto';
}

export function tireStatus(tire: Tire): TireStatus | null {
  return depthStatus(minDepth(tire.depth));
}

/** Diferencia entre hombros: indica desgaste irregular (alineación, presión). */
export function irregularWear(depth: TireDepth): boolean {
  if (!isMeasuredValue(depth.inner) || !isMeasuredValue(depth.outer)) return false;
  return Math.abs(depth.inner - depth.outer) >= 1.5;
}

/* ---------- Regla d'or: formateig segur ---------- */

export function formatSidewallValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return NOT_READ_LABEL;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : NOT_READ_LABEL;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : NOT_READ_LABEL;
}

export function formatTireBrandModel(tire: Pick<Tire, 'brand' | 'model'>): string {
  const parts = [tire.brand, tire.model]
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    .map((p) => p.trim());
  return parts.length > 0 ? parts.join(' ') : NOT_READ_LABEL;
}

export function formatLoadIndex(
  loadIndex: number | null | undefined,
  loadIndexDual?: number | null,
  loadKg?: number | null,
): string {
  if (!isMeasuredValue(loadIndex)) return NOT_READ_LABEL;
  const base = isMeasuredValue(loadIndexDual) ? `${loadIndex}/${loadIndexDual}` : `${loadIndex}`;
  return isMeasuredValue(loadKg) ? `${base} (${loadKg} kg)` : base;
}

export function formatSpeedCode(speedCode: string | null | undefined, speedKmh?: number | null): string {
  const code = typeof speedCode === 'string' ? speedCode.trim() : '';
  if (!code) return NOT_READ_LABEL;
  return isMeasuredValue(speedKmh) ? `${code} (${speedKmh} km/h)` : code;
}

export function formatLoadSpeedCompact(tire: Pick<Tire, 'loadIndex' | 'speedCode' | 'analysis'>): string {
  const hasLoad = isMeasuredValue(tire.loadIndex);
  const code = typeof tire.speedCode === 'string' ? tire.speedCode.trim() : '';
  if (!hasLoad && !code) return NOT_READ_LABEL;
  const loadPart = hasLoad
    ? isMeasuredValue(tire.analysis?.loadIndexDual)
      ? `${tire.loadIndex}/${tire.analysis?.loadIndexDual}`
      : `${tire.loadIndex}`
    : NOT_READ_LABEL;
  const speedPart = code || NOT_READ_LABEL;
  return `${loadPart} ${speedPart}`;
}

export function formatDotWithDate(
  dot: string | null | undefined,
  week?: number | null,
  year?: number | null,
): string {
  const raw = typeof dot === 'string' ? dot.trim() : '';
  if (!raw) return NOT_READ_LABEL;
  if (isMeasuredValue(week) && isMeasuredValue(year)) {
    return `${raw} (setm. ${String(week).padStart(2, '0')}/${year})`;
  }
  return raw;
}

export function formatTreadDepth(mm: number | null | undefined): string {
  if (!isMeasuredValue(mm)) return NOT_MEASURED_LABEL;
  return formatMm(mm);
}

export function formatTreadMethod(method: string | null | undefined): string {
  if (!method) return NOT_MEASURED_LABEL;
  switch (method) {
    case 'manual_gauge':
      return 'Profundímetre manual (manual_gauge)';
    case 'coin_reference':
      return "Moneda d'1 € (coin_reference)";
    case 'not_measured':
      return 'No mesurat (not_measured)';
    case 'estimated':
      return 'Estimació visual (estimated)';
    default:
      return method;
  }
}

const REVIEW_REASON_LABELS: Record<string, string> = {
  size_not_detected: "No s'ha detectat la mida del pneumàtic a la imatge.",
  low_confidence: 'Confiança baixa del model: cal verificar la lectura del flanc.',
  dot_not_detected: 'Codi DOT no detectat.',
  missing_dot: 'Codi DOT no detectat.',
  brand_not_detected: 'Marca no identificada al flanc.',
  tread_not_measured: 'Profunditat del dibuix encara no mesurada.',
  partial_sidewall: 'Lectura parcial del flanc: falten camps per confirmar.',
  ocr_failed: "No s'ha pogut llegir text clar al flanc.",
  simulated_fallback: 'Dades simulades perquè el backend no estava disponible.',
};

export function formatReviewReason(reason: string): string {
  const trimmed = reason.trim();
  if (REVIEW_REASON_LABELS[trimmed]) {
    return `${REVIEW_REASON_LABELS[trimmed]} (${trimmed})`;
  }
  return trimmed;
}

export interface CoinWarningAdvice {
  advice: string;
  raw: string;
  mapped: boolean;
}

/**
 * Converteix warnings tècnics de `/tires/tread/coin` en consells clars i accionables en català,
 * conservant sempre el text original quan sigui útil o desconegut.
 */
export function formatCoinWarning(warning: string): CoinWarningAdvice {
  const raw = warning.trim();
  const lower = raw.toLowerCase();

  if (/simulat|backend no disponible|offline/.test(lower)) {
    return {
      advice: 'Mesura simulada perquè el backend no respon (mode simulat).',
      raw,
      mapped: true,
    };
  }
  if (/coin_not_found|coin_not_detected|no_coin|no coin|not.*detect.*coin|hough/.test(lower)) {
    return {
      advice: "No s'ha detectat la moneda d'1 €. Assegura't que es vegi sencera i ben contrastada dins del solc.",
      raw,
      mapped: true,
    };
  }
  if (/line_not_found|line_not_detected|no_tread_line|tread_line.*not|groove.*not/.test(lower)) {
    return {
      advice: "No s'ha detectat la línia de la goma automàticament. Toca sobre la foto per marcar-la.",
      raw,
      mapped: true,
    };
  }
  if (/small|too_far|far|radius.*small|petit|lluny|peque|lejos|low_res/.test(lower)) {
    return {
      advice: "Acosta't més a la moneda perquè ocupi una part més gran de la foto.",
      raw,
      mapped: true,
    };
  }
  if (/perspectiv|tilt|ellip|angle|skew|obliqu|inclin|oval/.test(lower)) {
    return {
      advice: 'Posa el mòbil paral·lel a la moneda i fes la foto ben de cara.',
      raw,
      mapped: true,
    };
  }
  if (/dark|low_light|underexpos|fosc|oscur|dim|shadow/.test(lower)) {
    return {
      advice: 'Hi ha poca llum. Activa el flaix o il·lumina millor el solc i la moneda.',
      raw,
      mapped: true,
    };
  }
  if (/glare|overexpos|bright|reflex|reflect/.test(lower)) {
    return {
      advice: 'Hi ha massa reflex sobre la moneda. Evita la llum directa perpendicular al metall.',
      raw,
      mapped: true,
    };
  }
  if (/blur|focus|desenfoc|sharp|motion/.test(lower)) {
    return {
      advice: 'La foto està desenfocada. Mantén el mòbil ferm i enfoca la moneda abans de disparar.',
      raw,
      mapped: true,
    };
  }
  if (/low_confidence|confidence/.test(lower)) {
    return {
      advice: 'Confiança baixa. Comprova que el cercle i la línia de la goma coincideixin i ajusta la línia si cal.',
      raw,
      mapped: true,
    };
  }
  if (/range|implausib|negative|clip|clamp|invalid.*depth/.test(lower)) {
    return {
      advice: 'La profunditat calculada sembla fora de rang. Toca la foto per situar manualment la línia de la goma.',
      raw,
      mapped: true,
    };
  }

  return { advice: raw, raw, mapped: false };
}

/* ---------- Origen i estat simulat ---------- */

export function isTireSimulated(tire: Tire): boolean {
  if (tire.analysis?.origin === 'simulated' || tire.depth.source === 'simulated') return true;
  if (tire.depth.coinZones) {
    return Object.values(tire.depth.coinZones).some((z) => z?.source === 'simulated');
  }
  return false;
}

export function isTireDemo(tire: Tire): boolean {
  return tire.analysis?.origin === 'demo' || tire.depth.source === 'demo';
}

export function isTireRealApi(tire: Tire): boolean {
  if (tire.analysis?.origin === 'api' || tire.analysis?.origin === 'manual' || tire.depth.source === 'api') {
    return true;
  }
  if (tire.depth.coinZones) {
    return Object.values(tire.depth.coinZones).some((z) => z?.source === 'api');
  }
  return false;
}

/* ---------- Conversió de respostes de la API al model de domini ---------- */

export function treadResultToTireDepth(result: TreadDepthResult, source: TireDataOrigin): TireDepth {
  return {
    inner: result.inner_mm,
    center: result.center_mm,
    outer: result.outer_mm,
    method: result.method,
    intervalEstimate: formatIntervalEstimate(result.interval_estimate),
    notes: result.notes,
    source,
  };
}

export function applyCoinMeasurementToTire(
  current: Tire,
  result: TreadCoinResult,
  source: TireDataOrigin,
  photoUrl?: string,
): Tire {
  const prevZones = current.depth.coinZones ?? {};
  const nextZoneRecord = {
    zone: result.zone,
    depthMm: result.depth_mm,
    confidence: result.confidence,
    coin: result.coin,
    treadLineY: result.tread_line_y,
    lineSource: result.line_source,
    mmPerPx: result.mm_per_px,
    warnings: result.warnings,
    photoUrl: photoUrl ?? prevZones[result.zone]?.photoUrl,
    source,
  };

  const nextCoinZones = {
    ...prevZones,
    [result.zone]: nextZoneRecord,
  };

  // Si veníem de profunditats demo o manual sense dades de moneda prèvies, conservem només
  // zones ja mesurades prèviament (excepte la zona actualitzada ara).
  const nextInner = result.zone === 'inner' ? result.depth_mm : current.depth.inner;
  const nextCenter = result.zone === 'center' ? result.depth_mm : current.depth.center;
  const nextOuter = result.zone === 'outer' ? result.depth_mm : current.depth.outer;

  const anyMeasured = isMeasuredValue(nextInner) || isMeasuredValue(nextCenter) || isMeasuredValue(nextOuter);
  const anySimulated = Object.values(nextCoinZones).some((z) => z?.source === 'simulated');
  const anyManualLine = Object.values(nextCoinZones).some((z) => z?.lineSource === 'manual');

  const notesParts: string[] = [];
  if (anySimulated) {
    notesParts.push('Mode simulat (backend no disponible)');
  }
  if (anyManualLine) {
    notesParts.push('Línia de la goma ajustada manualment');
  }

  return {
    ...current,
    depth: {
      ...current.depth,
      inner: nextInner,
      center: nextCenter,
      outer: nextOuter,
      method: anyMeasured ? result.method || 'coin_reference' : 'not_measured',
      notes: notesParts.length > 0 ? notesParts.join(' · ') : current.depth.notes ?? null,
      source: anySimulated ? 'simulated' : source,
      coinZones: nextCoinZones,
    },
  };
}

export function applyTireAnalysisToTire(
  current: Tire,
  analysis: TireAnalysis,
  origin: TireDataOrigin,
  extra?: { photoUrl?: string; fallbackReason?: string | null },
): Tire {
  const sw = analysis.sidewall;
  const incomingDepth = treadResultToTireDepth(analysis.tread_depth, origin);
  const keepExistingDepth =
    !hasAnyDepth(incomingDepth) &&
    (hasAnyDepth(current.depth) || Boolean(current.depth.coinZones && Object.keys(current.depth.coinZones).length > 0)) &&
    (current.depth.source === 'api' || current.depth.source === 'manual' || current.depth.source === 'simulated');

  return {
    ...current,
    brand: sw.brand,
    model: sw.model,
    size: composeSidewallSize(sw),
    loadIndex: sw.load_index,
    speedCode: sw.speed_rating,
    dot: formatDotInfo(sw.dot),
    photoUrl: extra?.photoUrl ?? current.photoUrl,
    depth: keepExistingDepth ? current.depth : incomingDepth,
    analysis: {
      origin,
      tireId: analysis.tire_id,
      rawText: sw.raw_text,
      widthMm: sw.width_mm,
      aspectRatio: sw.aspect_ratio,
      construction: sw.construction,
      rimInches: sw.rim_inches,
      loadIndexDual: sw.load_index_dual,
      loadKg: sw.load_kg,
      speedKmh: sw.speed_kmh,
      dotWeek: sw.dot?.week ?? null,
      dotYear: sw.dot?.year ?? null,
      flags: sw.flags,
      confidence: sw.confidence,
      warnings: sw.warnings,
      requiresReview: analysis.requires_review,
      reviewReasons: analysis.review_reasons,
      modelVersions: analysis.model_versions,
      processingMs: analysis.processing_ms,
      sidewallSource: sw.source ?? null,
      endpointUsed: '/tires/sidewall',
      fallbackReason: extra?.fallbackReason ?? null,
    },
  };
}

export function applySidewallParseToTire(
  current: Tire,
  parsed: SidewallParseResult,
  origin: TireDataOrigin,
  meta?: {
    analysis?: TireAnalysis | null;
    endpointUsed?: string;
    fallbackReason?: string | null;
  },
): Tire {
  if (meta?.analysis) {
    const applied = applyTireAnalysisToTire(current, meta.analysis, origin, {
      fallbackReason: meta.fallbackReason,
    });
    return {
      ...applied,
      brand: applied.brand ?? current.brand,
      model: applied.model ?? current.model ?? null,
      dot: applied.dot ?? current.dot ?? null,
      analysis: {
        ...applied.analysis!,
        endpointUsed: meta.endpointUsed ?? '/tires/sidewall/correct',
      },
    };
  }

  const nextSize = composeSidewallSize(parsed);
  const nextDot = formatDotInfo(parsed.dot);
  const previousReasons = (current.analysis?.reviewReasons ?? []).filter(
    (r) =>
      r !== 'size_not_detected' &&
      r !== 'ocr_failed' &&
      !r.toLowerCase().includes('medida no detectada') &&
      !r.toLowerCase().includes('mida no detectada'),
  );
  const reviewReasons = [...previousReasons];
  if (nextSize === null && !reviewReasons.includes('size_not_detected')) {
    reviewReasons.push('size_not_detected');
  }
  if (origin === 'simulated' && !reviewReasons.includes('simulated_fallback')) {
    reviewReasons.push('simulated_fallback');
  }

  const requiresReview = nextSize === null || origin === 'simulated' || reviewReasons.length > 0;

  return {
    ...current,
    brand: parsed.brand ?? current.brand,
    model: parsed.model ?? current.model ?? null,
    size: nextSize,
    loadIndex: parsed.load_index ?? (nextSize !== null ? current.loadIndex : null),
    speedCode: parsed.speed_rating ?? (nextSize !== null ? current.speedCode : null),
    dot: nextDot ?? current.dot ?? null,
    analysis: {
      ...(current.analysis ?? { origin }),
      origin,
      rawText: parsed.raw_text,
      widthMm: parsed.width_mm,
      aspectRatio: parsed.aspect_ratio,
      construction: parsed.construction,
      rimInches: parsed.rim_inches,
      loadIndexDual: parsed.load_index_dual,
      loadKg: parsed.load_kg,
      speedKmh: parsed.speed_kmh,
      dotWeek: parsed.dot?.week ?? current.analysis?.dotWeek ?? null,
      dotYear: parsed.dot?.year ?? current.analysis?.dotYear ?? null,
      flags: parsed.flags,
      confidence: parsed.confidence,
      warnings: parsed.warnings,
      requiresReview,
      reviewReasons,
      sidewallSource: parsed.source ?? (origin === 'simulated' ? 'simulated' : 'manual_correction'),
      endpointUsed: meta?.endpointUsed ?? '/tires/parse',
      fallbackReason: meta?.fallbackReason ?? null,
    },
  };
}
