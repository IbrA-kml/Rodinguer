/**
 * Paint colour estimation from crops of the bodywork around each damage.
 * Pure histogram logic (estimatePaintColor, paintName) + a thin browser loader.
 */

export interface PaintEstimate { hex: string; confidence: number }

const MIN_PIXELS = 200;
const MIN_CONFIDENCE = 0.25;
/** max(R,G,B) below this: specular shadows / black trim, not paint. Kept low so black cars survive. */
const DARK_MAX = 18;
/** min(R,G,B) above this: blown-out highlight. */
const BLOWN_MIN = 250;
/** Chroma (max−min, 0–255) below this is treated as grey: hue is noise there. */
const GREY_CHROMA = 28;
const GREY_BINS = 8; // by lightness
const HUE_BINS = 12;
const LIGHT_BINS = 3; // lightness split for chromatic bins (e.g. red vs maroon)

function binOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const light = (max + min) / 2; // HSL lightness 0–255
  const chroma = max - min;
  if (chroma < GREY_CHROMA) return Math.min(GREY_BINS - 1, Math.floor((light / 256) * GREY_BINS));
  let h: number;
  if (max === r) h = ((g - b) / chroma + 6) % 6;
  else if (max === g) h = (b - r) / chroma + 2;
  else h = (r - g) / chroma + 4;
  // Shift by half a bin so pure red (h≈0) sits in the middle of a bin, not on an edge.
  const hb = Math.floor(((h / 6) * HUE_BINS + 0.5) % HUE_BINS);
  const lb = Math.min(LIGHT_BINS - 1, Math.floor((light / 256) * LIGHT_BINS));
  return GREY_BINS + hb * LIGHT_BINS + lb;
}

const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
export const rgbToHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/**
 * Dominant paint colour from RGBA buffers. Ignores transparent, near-black and blown-out pixels,
 * bins the rest (greys by lightness only, colours by hue × lightness), averages the biggest bin.
 * confidence = share of that bin among kept pixels. null if < 200 kept pixels or confidence < 0.25.
 */
export function estimatePaintColor(buffers: Uint8ClampedArray[]): PaintEstimate | null {
  const n = GREY_BINS + HUE_BINS * LIGHT_BINS;
  const count = new Array<number>(n).fill(0);
  const sum = Array.from({ length: n }, () => [0, 0, 0]);
  let kept = 0;
  for (const buf of buffers) {
    for (let i = 0; i + 3 < buf.length; i += 4) {
      const r = buf[i], g = buf[i + 1], b = buf[i + 2], a = buf[i + 3];
      if (a < 128) continue;
      if (Math.max(r, g, b) < DARK_MAX) continue;
      if (Math.min(r, g, b) > BLOWN_MIN) continue;
      const k = binOf(r, g, b);
      count[k]++; sum[k][0] += r; sum[k][1] += g; sum[k][2] += b;
      kept++;
    }
  }
  if (kept < MIN_PIXELS) return null;
  let best = 0;
  for (let k = 1; k < n; k++) if (count[k] > count[best]) best = k;
  const confidence = count[best] / kept;
  if (confidence < MIN_CONFIDENCE) return null;
  const c = count[best];
  return { hex: rgbToHex(sum[best][0] / c, sum[best][1] / c, sum[best][2] / c), confidence };
}

/** Loads images (same-origin), draws each into a 64px-wide canvas and runs estimatePaintColor. */
export async function paintColorFromImages(urls: string[]): Promise<PaintEstimate | null> {
  const load = (url: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  const images = await Promise.all(urls.map(load));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const buffers: Uint8ClampedArray[] = [];
  for (const img of images) {
    if (!img || !img.naturalWidth || !img.naturalHeight) continue;
    const w = 64;
    const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w));
    canvas.width = w; canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    try {
      buffers.push(ctx.getImageData(0, 0, w, h).data);
    } catch {
      // Tainted canvas (should not happen same-origin): skip this image.
    }
  }
  return estimatePaintColor(buffers);
}

/** "#rrggbb" → HSL with h in degrees, s/l in 0–1, plus chroma 0–1. */
function hexToHsl(hex: string): { h: number; s: number; l: number; c: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  const r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
  const l = (max + min) / 2;
  const s = c === 0 ? 0 : c / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (c) {
    if (max === r) h = 60 * (((g - b) / c + 6) % 6);
    else if (max === g) h = 60 * ((b - r) / c + 2);
    else h = 60 * ((r - g) / c + 4);
  }
  return { h, s, l, c };
}

/** Catalan colour name for the mechanic ("gris plata", "blanc", "blau marí"...). */
export function paintName(hex: string): string {
  const hsl = hexToHsl(hex);
  if (!hsl) return 'desconegut';
  const { h, s, l, c } = hsl;
  // Chroma (not HSL s) decides grey: very dark/light colours have high s but no visible hue.
  if (c < 0.11) {
    if (l < 0.16) return 'negre';
    if (l < 0.38) return 'gris fosc';
    if (l < 0.62) return 'gris';
    if (l < 0.86) return 'gris plata';
    return 'blanc';
  }
  if (h < 15 || h >= 340) return l < 0.3 ? 'granat' : l > 0.7 ? 'rosa' : 'vermell';
  if (h < 45) {
    if (l > 0.65 || s < 0.35) return l > 0.5 ? 'beix' : 'marró';
    return l < 0.35 ? 'marró' : 'taronja';
  }
  if (h < 70) {
    if (l < 0.3) return 'marró';
    return s < 0.4 ? 'beix' : 'groc';
  }
  if (h < 170) return l < 0.25 ? 'verd fosc' : 'verd';
  if (h < 260) return l < 0.3 ? 'blau marí' : 'blau';
  if (h < 300) return 'lila';
  return l > 0.6 ? 'rosa' : 'morat';
}
