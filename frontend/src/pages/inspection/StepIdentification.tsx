import { Card, Checkbox } from '@/components/ui';
import { INSPECTION_TYPE_LABEL } from '@/data/labels';
import type { Inspection } from '@/data/types';
import { formatDate, formatKm } from '@/lib/format';

export const IDENTIFICATION_CHECKS = [
  { id: 'plate', label: 'La matrícula coincide con la documentación', required: true },
  { id: 'vin', label: 'Número de bastidor (VIN) verificado', required: true },
  { id: 'km', label: 'Kilometraje comprobado en el cuadro', required: true },
  { id: 'belongings', label: 'El cliente ha retirado sus objetos personales', required: false },
] as const;

export function StepIdentification({
  inspection: ins,
  checks,
  onToggle,
}: {
  inspection: Inspection;
  checks: Record<string, boolean>;
  onToggle: (id: string) => void;
}) {
  const v = ins.vehicle;
  return (
    <div className="grid grid-2">
      <Card title="Vehículo" subtitle="Datos registrados al crear la inspección">
        <div className="vehicle-hero">
          <span className="plate plate-lg">{v.plate}</span>
          <div>
            <div className="vehicle-hero-title">
              {v.brand} {v.model}
            </div>
            <div className="muted">
              {[v.year, v.color].filter(Boolean).join(' · ') || 'Año y color sin indicar'}
            </div>
          </div>
        </div>
        <dl className="kv" style={{ marginTop: 20 }}>
          <dt>Kilometraje</dt>
          <dd className="mono">{formatKm(v.mileage)}</dd>
          <dt>Cliente</dt>
          <dd>{v.client.name}</dd>
          {v.client.phone && (
            <>
              <dt>Teléfono</dt>
              <dd>{v.client.phone}</dd>
            </>
          )}
          <dt>Tipo</dt>
          <dd>{INSPECTION_TYPE_LABEL[ins.type]}</dd>
          <dt>Creada</dt>
          <dd>{formatDate(ins.createdAt)}</dd>
          <dt>Técnico</dt>
          <dd>{ins.technician}</dd>
        </dl>
      </Card>

      <Card title="Comprobaciones" subtitle="Marca cada punto al verificarlo en el vehículo">
        <div className="checklist">
          {IDENTIFICATION_CHECKS.map((c) => (
            <Checkbox
              key={c.id}
              checked={!!checks[c.id]}
              onChange={() => onToggle(c.id)}
              label={c.label}
              description={c.required ? 'Obligatorio' : 'Recomendado'}
            />
          ))}
        </div>
      </Card>
    </div>
  );
}
