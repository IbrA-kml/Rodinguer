import { describe, expect, it } from 'vitest';
import { zCropSlice, zoneAnchor, zoneCorners, type BoxLike, type Vec3 } from './placement';
import { ZONE_SPECS, type ZoneSpec } from './zones';

// Asymmetric box so every coordinate is distinguishable. +X driver's left, +Y up, +Z front.
const BOX: BoxLike = { min: [-1, 0, -2], max: [1, 1.5, 2] };
const spec = (over: Partial<ZoneSpec>): ZoneSpec => ({ ...ZONE_SPECS.capo, uRange: undefined, vRange: undefined, zCrop: undefined, ...over });
const close = (a: Vec3, b: Vec3) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 6));

describe('zoneCorners order [u0v0, u1v0, u0v1, u1v1]', () => {
  it('lateral_left: face at max.x, u front→rear, v bottom→top', () => {
    const c = zoneCorners(spec({ axis: 'lateral_left' }), BOX);
    close(c[0], [1, 0, 2]); close(c[1], [1, 0, -2]); close(c[2], [1, 1.5, 2]); close(c[3], [1, 1.5, -2]);
  });
  it('lateral_right: face at min.x, u front→rear', () => {
    const c = zoneCorners(spec({ axis: 'lateral_right' }), BOX);
    close(c[0], [-1, 0, 2]); close(c[1], [-1, 0, -2]); close(c[2], [-1, 1.5, 2]); close(c[3], [-1, 1.5, -2]);
  });
  it('front: face at max.z, u=0 is car\'s left (+X)', () => {
    const c = zoneCorners(spec({ axis: 'front' }), BOX);
    close(c[0], [1, 0, 2]); close(c[1], [-1, 0, 2]); close(c[2], [1, 1.5, 2]); close(c[3], [-1, 1.5, 2]);
  });
  it('rear: face at min.z, u=0 is STILL car\'s left (+X), not mirrored', () => {
    const c = zoneCorners(spec({ axis: 'rear' }), BOX);
    close(c[0], [1, 0, -2]); close(c[1], [-1, 0, -2]); close(c[2], [1, 1.5, -2]); close(c[3], [-1, 1.5, -2]);
  });
  it('top: face at max.y, u left→right, v front→rear', () => {
    const c = zoneCorners(spec({ axis: 'top' }), BOX);
    close(c[0], [1, 1.5, 2]); close(c[1], [-1, 1.5, 2]); close(c[2], [1, 1.5, -2]); close(c[3], [-1, 1.5, -2]);
  });
});

describe('zoneAnchor', () => {
  it('inward directions and point pushed outside by margin', () => {
    const cases: [ZoneSpec['axis'], Vec3, Vec3][] = [
      ['lateral_left', [-1, 0, 0], [1.1, 0.75, 0]],
      ['lateral_right', [1, 0, 0], [-1.1, 0.75, 0]],
      ['front', [0, 0, -1], [0, 0.75, 2.1]],
      ['rear', [0, 0, 1], [0, 0.75, -2.1]],
      ['top', [0, -1, 0], [0, 1.6, 0]],
    ];
    for (const [axis, dir, point] of cases) {
      const a = zoneAnchor(spec({ axis }), BOX, 0.5, 0.5, 0.1);
      close(a.dir, dir);
      close(a.point, point);
    }
  });
  it('clamps u/v and maps NaN to the centre', () => {
    const s = spec({ axis: 'front' });
    close(zoneAnchor(s, BOX, -3, 7, 0).point, [1, 1.5, 2]);
    close(zoneAnchor(s, BOX, NaN, NaN, 0).point, [0, 0.75, 2]);
  });
});

describe('real zone specs', () => {
  it('split bumper thirds: izq on +X, dch on -X, front and rear alike', () => {
    for (const end of ['delantero', 'trasero'] as const) {
      const izq = zoneCorners(ZONE_SPECS[`paragolpes_${end}_izq`], BOX);
      const cen = zoneCorners(ZONE_SPECS[`paragolpes_${end}_centro`], BOX);
      const dch = zoneCorners(ZONE_SPECS[`paragolpes_${end}_dch`], BOX);
      expect(izq[0][0]).toBeCloseTo(1); expect(izq[1][0]).toBeCloseTo(1 / 3);
      expect(cen[0][0]).toBeCloseTo(1 / 3); expect(cen[1][0]).toBeCloseTo(-1 / 3);
      expect(dch[0][0]).toBeCloseTo(-1 / 3); expect(dch[1][0]).toBeCloseTo(-1);
      expect(izq[0][2]).toBeCloseTo(end === 'delantero' ? 2 : -2);
    }
  });
  it('estribo: bottom 14% strip of the door box', () => {
    const c = zoneCorners(ZONE_SPECS.estribo_izq, BOX);
    expect(c[0][1]).toBeCloseTo(0); expect(c[2][1]).toBeCloseTo(0.14 * 1.5);
    expect(c[0][0]).toBeCloseTo(1);
    expect(zoneCorners(ZONE_SPECS.estribo_dch, BOX)[0][0]).toBeCloseTo(-1);
  });
  it('luna_trasera: zCrop is a vertex slice for the viewer, the box itself is used as given', () => {
    expect(zCropSlice(ZONE_SPECS.luna_trasera, BOX)).toEqual([-2, expect.closeTo(-2 + 0.32 * 4, 6)]);
    expect(zCropSlice(ZONE_SPECS.capo, BOX)).toBeNull();
    const a = zoneAnchor(ZONE_SPECS.luna_trasera, BOX, 0, 0, 0);
    close(a.point, [1, 0, -2]);
  });
  it('side zones sit on the driver-side face (+X) for _izq and -X for _dch', () => {
    for (const z of Object.values(ZONE_SPECS)) {
      if (z.axis === 'lateral_left') expect(z.zona.endsWith('_izq')).toBe(true);
      if (z.axis === 'lateral_right') expect(z.zona.endsWith('_dch')).toBe(true);
    }
  });
});
