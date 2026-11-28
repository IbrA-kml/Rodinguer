import { Check, MapPin, RotateCcw, X } from 'lucide-react';
import { DAMAGE_TYPE_LABEL, VEHICLE_PART_LABEL } from '@/data/labels';
import type { Damage, DamageReviewStatus } from '@/data/types';
import { cx, formatRelative } from '@/lib/format';
import { Button, ProgressBar } from '../ui';
import { ReviewBadge, SeverityBadge, SourceBadge } from './StatusBadges';

export interface DamageCardProps {
  damage: Damage;
  selected?: boolean;
  onSelect?: () => void;
  /** Si se pasa, muestra los botones Confirmar / Descartar. */
  onReview?: (status: DamageReviewStatus) => void;
  busy?: boolean;
  compact?: boolean;
}

export function DamageCard({ damage: d, selected, onSelect, onReview, busy, compact }: DamageCardProps) {
  const reviewed = d.status !== 'pendiente';
  return (
    <article
      className={cx(
        'damage-card',
        onSelect && 'is-selectable',
        selected && 'is-selected',
        d.status === 'descartada' && 'is-discarded',
      )}
      onClick={onSelect}
      aria-current={selected || undefined}
    >
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="damage-title">{DAMAGE_TYPE_LABEL[d.type]}</div>
          <div className="damage-part">
            <MapPin size={13} aria-hidden />
            {VEHICLE_PART_LABEL[d.part]}
          </div>
        </div>
        <ReviewBadge status={d.status} />
      </div>

      <div className="row wrap" style={{ gap: 6 }}>
        <SeverityBadge severity={d.severity} />
        <SourceBadge source={d.source} confidence={d.confidence} />
        {!compact && <span className="subtle" style={{ fontSize: 12 }}>{formatRelative(d.detectedAt)}</span>}
      </div>

      {d.source === 'ia' && d.confidence !== undefined && !compact && (
        <div className="damage-confidence">
          <div className="row-between">
            <span>Confianza de detección</span>
            <span className="mono">{Math.round(d.confidence * 100)} %</span>
          </div>
          <ProgressBar
            value={d.confidence * 100}
            tone={d.confidence >= 0.8 ? 'success' : d.confidence >= 0.65 ? 'warning' : 'danger'}
            label="Confianza de detección"
          />
        </div>
      )}

      {d.notes && !compact && <p className="damage-notes">{d.notes}</p>}

      {onReview && (
        <div className="damage-actions" onClick={(e) => e.stopPropagation()}>
          {reviewed ? (
            <Button variant="ghost" size="sm" icon={<RotateCcw />} onClick={() => onReview('pendiente')} disabled={busy}>
              Deshacer
            </Button>
          ) : (
            <>
              <Button variant="success" size="sm" icon={<Check />} onClick={() => onReview('confirmada')} disabled={busy}>
                Confirmar
              </Button>
              <Button variant="danger" size="sm" icon={<X />} onClick={() => onReview('descartada')} disabled={busy}>
                Descartar
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
