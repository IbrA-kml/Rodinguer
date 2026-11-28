import { Card, Field, Input, Notice } from '@/components/ui';
import { TireCard } from '@/components/domain/TireCard';
import { TIRE_POSITIONS } from '@/data/labels';
import type { Tire } from '@/data/types';
import { LEGAL_MIN_DEPTH_MM } from '@/lib/tires';

export function emptyTires(): Tire[] {
  return TIRE_POSITIONS.map((position) => ({
    position,
    brand: '',
    size: '',
    loadIndex: 0,
    speedCode: '',
    depth: { inner: 0, center: 0, outer: 0 },
  }));
}

export function tiresMeasured(tires: Tire[]): boolean {
  return (
    tires.length === 4 &&
    tires.every((t) => t.size && t.depth.inner > 0 && t.depth.center > 0 && t.depth.outer > 0)
  );
}

export function StepTires({ tires, onChange }: { tires: Tire[]; onChange: (t: Tire[]) => void }) {
  const list = tires.length ? tires : emptyTires();
  const first = list[0]!;
  const setAll = (patch: Partial<Tire>) => onChange(list.map((t) => ({ ...t, ...patch })));

  return (
    <div className="stack" style={{ gap: 20 }}>
      <Card title="Datos del neumático" subtitle="Se aplican a las cuatro posiciones. Normalmente se leen del flanco.">
        <div className="tire-common">
          <Field label="Marca y modelo">
            <Input value={first.brand} onChange={(e) => setAll({ brand: e.target.value })} placeholder="Michelin Primacy 4" />
          </Field>
          <Field label="Medida" hint="Ej.: 205/55 R16">
            <Input value={first.size} onChange={(e) => setAll({ size: e.target.value.toUpperCase() })} placeholder="205/55 R16" />
          </Field>
          <Field label="Índice de carga">
            <Input
              type="number"
              inputMode="numeric"
              value={first.loadIndex || ''}
              onChange={(e) => setAll({ loadIndex: Number(e.target.value) || 0 })}
              placeholder="91"
            />
          </Field>
          <Field label="Código de velocidad">
            <Input
              value={first.speedCode}
              maxLength={2}
              onChange={(e) => setAll({ speedCode: e.target.value.toUpperCase() })}
              placeholder="V"
            />
          </Field>
        </div>
      </Card>

      <Notice tone="neutral">
        Mide la profundidad del dibujo en las tres zonas de cada neumático. El mínimo legal es{' '}
        <strong>{LEGAL_MIN_DEPTH_MM.toString().replace('.', ',')} mm</strong>.
      </Notice>

      <div className="tire-grid">
        {list.map((t) => (
          <TireCard
            key={t.position}
            tire={t}
            editable
            onDepthChange={(depth) => onChange(list.map((x) => (x.position === t.position ? { ...x, depth } : x)))}
          />
        ))}
      </div>
    </div>
  );
}
