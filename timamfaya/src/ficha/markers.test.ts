import { describe, expect, it } from 'vitest';
import { fichaToMarkers } from './markers';
import { tipoLabel } from './labels';
import { SAMPLE_FICHA } from './sample';
import type { Dano, Ficha } from './types';

const base: Dano = {
  id: 1, zona: 'capo', u: 0.2, v: 0.8, tipo: 'rayada', descripcion: 'x', severidad: 'media',
  confianza: 0.9, estado: 'confirmado', grupo: null, recorte: 'evidencias/01_crop.jpg',
};
const ficha = (danos: Partial<Dano>[], extra: Partial<Ficha> = {}): Ficha =>
  ({ danos: danos.map((d) => ({ ...base, ...d }) as Dano), ...extra });

describe('tipoLabel', () => {
  it('known types in Catalan, unknown humanised', () => {
    expect(tipoLabel('abolladura')).toBe('Bony');
    expect(tipoLabel('llanta_rascada')).toBe('Llanta rascada');
    expect(tipoLabel('foo_bar_baz')).toBe('Foo bar baz');
    expect(tipoLabel('')).toBe('Dany');
  });
});

describe('fichaToMarkers', () => {
  it('maps fields, label and thumb', () => {
    const { markers, warnings } = fichaToMarkers(ficha([{ grupo: 'g1' }]), (p) => `/f/${p}`);
    expect(warnings).toEqual([]);
    expect(markers).toEqual([{
      id: '1', zona: 'capo', u: 0.2, v: 0.8, severity: 'media', status: 'confirmado',
      possible: false, group: 'g1', label: 'Ratllada · Capó', thumbUrl: '/f/evidencias/01_crop.jpg', doubtful: false,
    }]);
  });
  it('thumbUrl null without fileUrl or without recorte', () => {
    expect(fichaToMarkers(ficha([{}])).markers[0].thumbUrl).toBeNull();
    expect(fichaToMarkers(ficha([{ recorte: null }]), (p) => p).markers[0].thumbUrl).toBeNull();
  });
  it('skips unknown zones with a warning', () => {
    const r = fichaToMarkers(ficha([{ zona: 'maletero_volador' as Dano['zona'] }, { id: 2 }]));
    expect(r.markers.map((m) => m.id)).toEqual(['2']);
    expect(r.warnings).toHaveLength(1);
  });
  it('non-finite u/v → 0.5 + warning; out of range clamped silently', () => {
    const r = fichaToMarkers(ficha([{ u: NaN, v: 'a' as unknown as number }, { id: 2, u: -0.3, v: 1.7 }]));
    expect(r.markers[0]).toMatchObject({ u: 0.5, v: 0.5 });
    expect(r.markers[1]).toMatchObject({ u: 0, v: 1 });
    expect(r.warnings).toHaveLength(2);
  });
  it('possible iff confianza < 0.5 or missing', () => {
    const r = fichaToMarkers(ficha([
      { id: 1, confianza: 0.5 }, { id: 2, confianza: 0.49 }, { id: 3, confianza: undefined as unknown as number },
    ]));
    expect(r.markers.map((m) => m.possible)).toEqual([false, true, true]);
  });
  it('dedupes repeated ids', () => {
    const r = fichaToMarkers(ficha([{ id: 7 }, { id: '7' }, { id: 7 }]));
    expect(r.markers.map((m) => m.id)).toEqual(['7', '7-2', '7-3']);
    expect(r.warnings).toHaveLength(2);
  });
  it('label falls back to descripcion only when tipo is missing', () => {
    const r = fichaToMarkers(ficha([{ tipo: '', descripcion: 'Cop fort' }]));
    expect(r.markers[0].label).toBe('Cop fort · Capó');
  });
  it('ignores filtrados and never outputs matricula', () => {
    const f = ficha([{}], { filtrados: [{ ...base, id: 99 }], matricula: '0000XXX' });
    const r = fichaToMarkers(f);
    expect(r.markers.map((m) => m.id)).toEqual(['1']);
    expect(JSON.stringify(r)).not.toContain('0000XXX');
  });
  it('sample ficha converts cleanly and covers the visual cases', () => {
    const r = fichaToMarkers(SAMPLE_FICHA, (p) => p);
    expect(r.warnings).toEqual([]);
    expect(r.markers).toHaveLength(9);
    expect(r.markers.filter((m) => m.group === 'siniestro_A')).toHaveLength(3);
    expect(r.markers.filter((m) => m.possible)).toHaveLength(2);
    expect(r.markers.every((m) => m.thumbUrl === null)).toBe(true);
    expect(new Set(r.markers.map((m) => m.severity))).toEqual(new Set(['alta', 'media', 'baja']));
    expect(SAMPLE_FICHA.is_simulated).toBe(true);
    expect(SAMPLE_FICHA.matricula).toBeUndefined();
    expect(SAMPLE_FICHA.filtrados).toHaveLength(1);
  });
});
