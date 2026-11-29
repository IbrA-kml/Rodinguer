import { describe, expect, it } from 'vitest';
import { estimatePaintColor, paintName } from './color';

/** Deterministic PRNG so tests are stable. */
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
/** n pixels around (r,g,b) with ±jitter per channel (independent, like sensor noise). */
function fill(n: number, rgb: [number, number, number], jitter: number, rand = rng(1)): Uint8ClampedArray {
  const b = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) b[i * 4 + c] = rgb[c] + (rand() * 2 - 1) * jitter;
    b[i * 4 + 3] = 255;
  }
  return b;
}
const concat = (...xs: Uint8ClampedArray[]) => {
  const out = new Uint8ClampedArray(xs.reduce((s, x) => s + x.length, 0));
  let o = 0; for (const x of xs) { out.set(x, o); o += x.length; }
  return out;
};
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe('estimatePaintColor', () => {
  it('red car with dark shadows, highlights and transparent pixels', () => {
    const red = fill(600, [190, 25, 30], 12);
    const shadows = fill(300, [5, 5, 5], 4, rng(2));
    const blown = fill(200, [254, 254, 254], 1, rng(3));
    const transparent = new Uint8ClampedArray(400 * 4); // alpha 0
    const r = estimatePaintColor([concat(red, shadows, blown), transparent])!;
    expect(r).not.toBeNull();
    const [R, G, B] = rgbOf(r.hex);
    expect(R).toBeGreaterThan(170); expect(G).toBeLessThan(45); expect(B).toBeLessThan(50);
    expect(r.confidence).toBeGreaterThan(0.9);
    expect(paintName(r.hex)).toBe('vermell');
  });
  it('white car: noise in a near-grey is not split by hue', () => {
    const r = estimatePaintColor([fill(800, [236, 238, 240], 8)])!;
    expect(r).not.toBeNull();
    expect(r.confidence).toBeGreaterThan(0.8);
    expect(paintName(r.hex)).toBe('blanc');
  });
  it('silver car', () => {
    const r = estimatePaintColor([fill(500, [184, 188, 194], 8), fill(500, [180, 184, 190], 8, rng(9))])!;
    expect(r).not.toBeNull();
    expect(paintName(r.hex)).toBe('gris plata');
  });
  it('black car survives the shadow filter', () => {
    const r = estimatePaintColor([fill(600, [34, 35, 38], 6)])!;
    expect(r).not.toBeNull();
    expect(paintName(r.hex)).toBe('negre');
  });
  it('null on uniform colour noise', () => {
    const rand = rng(42);
    const b = new Uint8ClampedArray(3000 * 4);
    for (let i = 0; i < b.length; i++) b[i] = (i % 4 === 3) ? 255 : rand() * 256;
    expect(estimatePaintColor([b])).toBeNull();
  });
  it('null with too few usable pixels', () => {
    expect(estimatePaintColor([fill(150, [190, 25, 30], 5)])).toBeNull();
    expect(estimatePaintColor([])).toBeNull();
  });
});

describe('paintName', () => {
  it.each([
    ['#ffffff', 'blanc'], ['#0a0a0a', 'negre'], ['#3a3b3d', 'gris fosc'], ['#7f8083', 'gris'],
    ['#b8bcc2', 'gris plata'], ['#c8102e', 'vermell'], ['#5a1020', 'granat'], ['#e87722', 'taronja'],
    ['#f2c500', 'groc'], ['#2e7d32', 'verd'], ['#1e5bc6', 'blau'], ['#14213d', 'blau marí'],
    ['#6b4423', 'marró'], ['#d8c8a8', 'beix'], ['nope', 'desconegut'],
  ])('%s → %s', (hex, name) => expect(paintName(hex)).toBe(name));
});
