import { ChevronRight, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { INSPECTION_TYPE_LABEL } from '@/data/labels';
import type { Inspection } from '@/data/types';
import { formatKm, formatRelative } from '@/lib/format';
import { ProgressBar } from '../ui';
import { InspectionStatusBadge } from './StatusBadges';

export const INSPECTION_STEPS = [
  'Identificación',
  'Captura exterior',
  'Neumáticos',
  'Revisión de daños',
  'Validación',
  'Informe final',
] as const;

export function inspectionProgress(ins: Inspection): number {
  if (ins.status === 'completada') return 100;
  return Math.round((ins.step / INSPECTION_STEPS.length) * 100);
}

/** Tarjeta compacta de una inspección, enlazada a su proceso o a su informe. */
export function InspectionCard({ inspection: ins }: { inspection: Inspection }) {
  const done = ins.status === 'completada';
  const pending = ins.damages.filter((d) => d.status === 'pendiente').length;
  return (
    <Link
      to={done ? `/informes/${ins.id}` : `/inspecciones/${ins.id}`}
      className="card card-interactive inspection-card"
    >
      <div className="card-body">
        <div className="row-between">
          <span className="plate">{ins.vehicle.plate}</span>
          <InspectionStatusBadge status={ins.status} />
        </div>
        <div className="inspection-card-title">
          {ins.vehicle.brand} {ins.vehicle.model}
        </div>
        <div className="muted inspection-card-meta">
          {INSPECTION_TYPE_LABEL[ins.type]} · {formatKm(ins.vehicle.mileage)}
        </div>
        {!done && (
          <div className="inspection-card-progress">
            <div className="row-between">
              <span>{INSPECTION_STEPS[Math.min(ins.step, 5)]}</span>
              <span className="mono">{inspectionProgress(ins)} %</span>
            </div>
            <ProgressBar value={inspectionProgress(ins)} tone="yellow" label="Progreso de la inspección" />
          </div>
        )}
        <div className="row-between inspection-card-foot">
          <span className="row muted" style={{ gap: 6 }}>
            <Clock size={14} aria-hidden />
            {formatRelative(ins.updatedAt)}
          </span>
          {pending > 0 ? (
            <span className="badge badge-yellow">{pending} por revisar</span>
          ) : (
            <ChevronRight size={16} className="subtle" aria-hidden />
          )}
        </div>
      </div>
    </Link>
  );
}
