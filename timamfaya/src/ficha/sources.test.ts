import { describe, expect, it } from 'vitest';
import { IA_ID_OFFSET, fichaForSource } from './sources';
import type { Dano, Ficha } from './types';

const dano = (id: number, extra: Partial<Dano> = {}): Dano =>
  ({ id, zona: 'capo', u: 0.5, v: 0.5, tipo: 'rayada', descripcion: 'Rayada', severidad: 'media', confianza: 1, estado: 'pendiente_verificar', t_video: [0, 1], frame: null, recorte: null, grupo: null, ...extra }) as Dano;
const ficha = (danos: Dano[]): Ficha => ({ fuente: 'x', matricula: '', carroceria: '', zonas_sin_ver: [], danos }) as unknown as Ficha;

describe('fichaForSource', () => {
  const rodi = ficha([dano(1), dano(2)]);
  const ia = ficha([dano(1, { grupo: 'g1' })]);

  it('without an AI result shows only the main ficha', () => {
    expect(fichaForSource(rodi, null, 'tot')).toBe(rodi);
  });
  it('keeps AI ids apart from the report ids', () => {
    const tot = fichaForSource(rodi, ia, 'tot');
    expect(tot.danos.map(d => d.id)).toEqual([1, 2, IA_ID_OFFSET + 1]);
    expect(tot.danos[0].descripcion).toBe('Informe Rodi · Rayada');
    expect(tot.danos[2].descripcion).toBe('IA · Rayada');
    expect(tot.danos[2].grupo).toBe('ia-g1');
  });
  it('picks one source', () => {
    expect(fichaForSource(rodi, ia, 'rodi')).toBe(rodi);
    expect(fichaForSource(rodi, ia, 'ia').danos.map(d => d.id)).toEqual([IA_ID_OFFSET + 1]);
  });
});
