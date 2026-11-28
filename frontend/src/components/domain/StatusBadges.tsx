import { Bot, UserRound } from 'lucide-react';
import {
  INSPECTION_STATUS_LABEL,
  REVIEW_STATUS_LABEL,
  SEVERITY_LABEL,
  TIRE_STATUS_LABEL,
} from '@/data/labels';
import type { DamageReviewStatus, DamageSource, InspectionStatus, Severity, TireStatus } from '@/data/types';
import { formatPercent } from '@/lib/format';
import { Badge, type BadgeTone } from '../ui';

const INSPECTION_TONE: Record<InspectionStatus, BadgeTone> = {
  borrador: 'neutral',
  en_curso: 'yellow',
  pendiente_validacion: 'info',
  completada: 'success',
};

const SEVERITY_TONE: Record<Severity, BadgeTone> = {
  leve: 'neutral',
  moderada: 'warning',
  grave: 'danger',
};

const REVIEW_TONE: Record<DamageReviewStatus, BadgeTone> = {
  pendiente: 'yellow',
  confirmada: 'success',
  descartada: 'outline',
};

const TIRE_TONE: Record<TireStatus, BadgeTone> = {
  correcto: 'success',
  atencion: 'warning',
  sustituir: 'danger',
};

export const InspectionStatusBadge = ({ status }: { status: InspectionStatus }) => (
  <Badge tone={INSPECTION_TONE[status]} dot>
    {INSPECTION_STATUS_LABEL[status]}
  </Badge>
);

export const SeverityBadge = ({ severity }: { severity: Severity }) => (
  <Badge tone={SEVERITY_TONE[severity]}>{SEVERITY_LABEL[severity]}</Badge>
);

export const ReviewBadge = ({ status }: { status: DamageReviewStatus }) => (
  <Badge tone={REVIEW_TONE[status]} dot={status === 'pendiente'}>
    {REVIEW_STATUS_LABEL[status]}
  </Badge>
);

export const TireStatusBadge = ({ status }: { status: TireStatus }) => (
  <Badge tone={TIRE_TONE[status]} dot>
    {TIRE_STATUS_LABEL[status]}
  </Badge>
);

/** Origen de un daño. La confianza solo aparece en detecciones de IA. */
export function SourceBadge({ source, confidence }: { source: DamageSource; confidence?: number }) {
  if (source === 'manual') {
    return (
      <Badge tone="outline" icon={<UserRound size={12} />}>
        Manual
      </Badge>
    );
  }
  return (
    <Badge tone="dark" icon={<Bot size={12} />} title="Confianza de la detección">
      IA{confidence !== undefined ? ` · ${formatPercent(confidence)}` : ''}
    </Badge>
  );
}
