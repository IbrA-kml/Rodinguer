/**
 * Fallback resilient en mode simulat quan el backend de pneumàtics no respon
 * (error de xarxa, connexió rebutjada o timeout).
 *
 * REGLA CRÍTICA: Tots els resultats generats aquí porten marques explícites de
 * simulació (`source: 'simulated'`, avisos i `requires_review: true`) perquè la UI
 * els etiqueti sempre com a "Mode simulat (backend no disponible)" / "Dades simulades"
 * i mai es barregin sense avisar amb dades reals de l'API.
 */

import type {
  ManualTreadInput,
  SidewallParseResult,
  TireAnalysis,
  TreadCoinResult,
  TreadDepthResult,
  TreadZone,
} from '@/api/tires';
import type { TirePosition } from '@/data/types';

const ONE_EURO_DIAMETER_MM = 23.25;

const SPEED_KMH_TABLE: Record<string, number> = {
  Q: 160,
  R: 170,
  S: 180,
  T: 190,
  H: 210,
  V: 240,
  W: 270,
  Y: 300,
};

const LOAD_KG_TABLE: Record<number, number> = {
  82: 475,
  84: 500,
  86: 530,
  88: 560,
  89: 580,
  91: 615,
  92: 630,
  94: 670,
  95: 690,
  96: 710,
  98: 750,
  100: 800,
  102: 850,
  104: 900,
};

const POSITION_DOT: Record<TirePosition, { raw: string; week: number; year: number }> = {
  del_izq: { raw: '1423', week: 14, year: 2023 },
  del_der: { raw: '1423', week: 14, year: 2023 },
  tras_izq: { raw: '2222', week: 22, year: 2022 },
  tras_der: { raw: '2222', week: 22, year: 2022 },
};

const SIMULATED_COIN_DEPTHS: Record<TirePosition, Record<TreadZone, number>> = {
  del_izq: { inner: 5.4, center: 5.8, outer: 5.2 },
  del_der: { inner: 5.3, center: 5.6, outer: 5.1 },
  tras_izq: { inner: 2.7, center: 2.9, outer: 2.2 },
  tras_der: { inner: 3.1, center: 2.4, outer: 1.4 },
};

function readImageNaturalSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof URL === 'undefined') {
      resolve({ width: 1000, height: 750 });
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth > 0 ? img.naturalWidth : 1000;
      const height = img.naturalHeight > 0 ? img.naturalHeight : 750;
      URL.revokeObjectURL(url);
      resolve({ width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 1000, height: 750 });
    };
    img.src = url;
  });
}

/**
 * Genera una anàlisi de flanc simulada (manté `tread_depth` com a `not_measured` / `null`).
 */
export function buildSimulatedSidewallAnalysis(
  position: TirePosition,
  tireId: string,
): TireAnalysis {
  const dot = POSITION_DOT[position];
  return {
    tire_id: tireId,
    sidewall: {
      raw_text: `MICHELIN PRIMACY 4 205/55 R16 91V DOT ${dot.raw}`,
      size_text: '205/55 R16',
      width_mm: 205,
      aspect_ratio: 55,
      construction: 'R',
      rim_inches: 16,
      load_index: 91,
      load_index_dual: null,
      load_kg: 615,
      speed_rating: 'V',
      speed_kmh: 240,
      brand: 'Michelin',
      model: 'Primacy 4',
      dot,
      flags: ['SIMULAT'],
      confidence: 0.86,
      warnings: ['Mode simulat (backend no disponible): lectura de demostració generada localment.'],
      regions: null,
      source: 'simulated',
    },
    tread_depth: {
      inner_mm: null,
      center_mm: null,
      outer_mm: null,
      method: 'not_measured',
      interval_estimate: null,
      notes: 'Profunditat no mesurada (mode simulat).',
    },
    requires_review: true,
    review_reasons: ['simulated_fallback'],
    model_versions: { mode: 'simulated-local-fallback' },
    processing_ms: 340,
  };
}

/**
 * Parser local bàsic per a correcció manual quan el backend no respon.
 * Si el text no conté cap mida reconeixible retorna `size_text: null` (mai inventa una mida).
 */
export function buildSimulatedSidewallParse(rawInput: string): SidewallParseResult {
  const clean = rawInput.trim().toUpperCase().replace(/\s+/g, ' ');
  const sizeMatch = clean.match(
    /\b(\d{3})\s*\/\s*(\d{2})\s*(ZR|R|D|B|-)?\s*(\d{2})(?:\s+(\d{2,3})(?:\/(\d{2,3}))?\s*([A-Z]{1,2})\b)?/,
  );

  const flags: string[] = [];
  for (const token of ['XL', 'RF', 'M+S', '3PMSF', 'SSR', 'ROF', 'ZP']) {
    if (clean.includes(token)) flags.push(token);
  }

  if (!sizeMatch) {
    return {
      raw_text: rawInput.trim() || null,
      size_text: null,
      width_mm: null,
      aspect_ratio: null,
      construction: null,
      rim_inches: null,
      load_index: null,
      load_index_dual: null,
      load_kg: null,
      speed_rating: null,
      speed_kmh: null,
      brand: null,
      model: null,
      dot: null,
      flags,
      confidence: null,
      warnings: [
        'Mode simulat (backend no disponible): no s’ha pogut reconèixer una mida vàlida (ex.: 205/55 R16 91V).',
      ],
      regions: null,
      source: 'simulated',
    };
  }

  const width_mm = Number(sizeMatch[1]);
  const aspect_ratio = Number(sizeMatch[2]);
  const construction = sizeMatch[3] && sizeMatch[3] !== '-' ? sizeMatch[3] : 'R';
  const rim_inches = Number(sizeMatch[4]);
  const load_index = sizeMatch[5] ? Number(sizeMatch[5]) : null;
  const load_index_dual = sizeMatch[6] ? Number(sizeMatch[6]) : null;
  const speed_rating = sizeMatch[7] ?? null;

  return {
    raw_text: rawInput.trim(),
    size_text: `${width_mm}/${aspect_ratio} ${construction}${rim_inches}`,
    width_mm,
    aspect_ratio,
    construction,
    rim_inches,
    load_index,
    load_index_dual,
    load_kg: load_index !== null ? (LOAD_KG_TABLE[load_index] ?? null) : null,
    speed_rating,
    speed_kmh: speed_rating ? (SPEED_KMH_TABLE[speed_rating] ?? null) : null,
    brand: null,
    model: null,
    dot: null,
    flags,
    confidence: 1,
    warnings: ['Validació simulada localment (backend no disponible).'],
    regions: null,
    source: 'simulated',
  };
}

/**
 * Fallback local per a `/tires/tread/manual` quan el backend no respon.
 */
export function buildSimulatedManualTread(input: ManualTreadInput): TreadDepthResult {
  const inner_mm =
    typeof input.inner_mm === 'number' && Number.isFinite(input.inner_mm) ? input.inner_mm : null;
  const center_mm =
    typeof input.center_mm === 'number' && Number.isFinite(input.center_mm) ? input.center_mm : null;
  const outer_mm =
    typeof input.outer_mm === 'number' && Number.isFinite(input.outer_mm) ? input.outer_mm : null;
  const hasAny = inner_mm !== null || center_mm !== null || outer_mm !== null;

  return {
    inner_mm,
    center_mm,
    outer_mm,
    method: hasAny ? 'manual_gauge' : 'not_measured',
    interval_estimate: null,
    notes: hasAny
      ? 'Mode simulat (backend no disponible): profunditats del profundímetre guardades localment.'
      : 'No mesurat (mode simulat, backend no disponible).',
  };
}

/**
 * Fallback local per a `/tires/tread/coin` (Moneda d'1 €) quan el backend no respon.
 * Usa les dimensions naturals reals de la imatge i permet provar el toc per recol·locar
 * `tread_line_y` recalculant la profunditat en mm a partir del diàmetre real d'1 € (23,25 mm).
 */
export async function buildSimulatedCoinMeasurement(
  position: TirePosition,
  zone: TreadZone,
  file: File,
  treadLineY?: number,
): Promise<TreadCoinResult> {
  const { width, height } = await readImageNaturalSize(file);
  const r = Math.max(24, Math.round(Math.min(width, height) * 0.24));
  const cx = Math.round(width * 0.5);
  const cy = Math.round(height * 0.56);
  const mmPerPx = Number((ONE_EURO_DIAMETER_MM / (2 * r)).toFixed(5));
  const coinBottomY = cy + r;

  if (typeof treadLineY === 'number' && Number.isFinite(treadLineY)) {
    const clampedY = Math.round(Math.max(0, Math.min(height, treadLineY)));
    const submergedPx = coinBottomY - clampedY;
    const validRange = submergedPx > 0 && submergedPx <= 2 * r;
    const depthMm = validRange ? Number(Math.max(0.1, submergedPx * mmPerPx).toFixed(1)) : null;

    const warnings = [
      'Mode simulat (backend no disponible): línia manual recalculada localment sobre moneda simulada.',
    ];
    if (!validRange) {
      warnings.push(
        'La línia marcada queda fora del cercle simulat de la moneda. Toca dins de la moneda per estimar la profunditat.',
      );
    }

    return {
      zone,
      depth_mm: depthMm,
      confidence: validRange ? 0.78 : null,
      coin: [cx, cy, r],
      tread_line_y: clampedY,
      line_source: 'manual',
      mm_per_px: mmPerPx,
      method: 'coin_reference',
      warnings,
    };
  }

  const defaultDepth = SIMULATED_COIN_DEPTHS[position][zone];
  const autoLineY = Math.round(
    Math.max(cy - r, Math.min(coinBottomY, coinBottomY - defaultDepth / mmPerPx)),
  );

  return {
    zone,
    depth_mm: defaultDepth,
    confidence: 0.74,
    coin: [cx, cy, r],
    tread_line_y: autoLineY,
    line_source: 'auto',
    mm_per_px: mmPerPx,
    method: 'coin_reference',
    warnings: [
      'Mode simulat (backend no disponible): cercle i profunditat simulats localment. Pots tocar sobre la foto per provar l’ajust de la línia.',
    ],
  };
}
