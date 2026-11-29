import { describe, expect, it } from 'vitest';
import { unseenZones } from './views';
import { VISTAS } from './types';
import { ZONE_SPECS } from './zones';
import { SAMPLE_FICHA } from './sample';

describe('unseenZones', () => {
  it('empty / undefined → []', () => {
    expect(unseenZones(undefined)).toEqual([]);
    expect(unseenZones([])).toEqual([]);
  });
  it('a zone is unseen only when ALL of its views are missing', () => {
    expect(unseenZones(['frontal'])).toEqual(['paragolpes_delantero_centro']);
    expect(unseenZones(['lateral_izq'])).toEqual(['estribo_izq']);
    const z = unseenZones(['frontal', 'frontal_izq']);
    expect(z).toContain('paragolpes_delantero_izq');
    expect(z).toContain('faro_izq');
    expect(z).not.toContain('capo'); // still seen from frontal_dch
  });
  it('all views missing → every zone', () => {
    expect(unseenZones([...VISTAS]).sort()).toEqual(Object.keys(ZONE_SPECS).sort());
  });
  it('sample ficha has exactly one unseen zone and no damage on it', () => {
    const z = unseenZones(SAMPLE_FICHA.zonas_sin_ver);
    expect(z).toEqual(['paragolpes_delantero_centro']);
    expect(SAMPLE_FICHA.danos.some((d) => z.includes(d.zona))).toBe(false);
  });
});
