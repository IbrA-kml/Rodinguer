import { describe, expect, it } from 'vitest';
import { zoneViewConflict } from './coherence';

describe('zoneViewConflict', () => {
  it('flags a tailgate seen from a side view (real case: hood mislabelled)', () => {
    expect(zoneViewConflict({ zona: 'porton', vista: 'lateral_izq' })).toBe('lateral_izq');
  });
  it('accepts coherent pairs and ignores missing / non-car views', () => {
    expect(zoneViewConflict({ zona: 'porton', vista: 'trasera' })).toBeNull();
    expect(zoneViewConflict({ zona: 'aleta_trasera_dch', vista: 'trasera_dch' })).toBeNull();
    expect(zoneViewConflict({ zona: 'capo' })).toBeNull();
    expect(zoneViewConflict({ zona: 'capo', vista: 'detalle' })).toBeNull();
  });
});
