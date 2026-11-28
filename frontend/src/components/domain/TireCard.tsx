import { AlertTriangle } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { TIRE_POSITION_LABEL, TIRE_POSITION_SHORT } from '@/data/labels';
import type { Tire, TireDepth } from '@/data/types';
import { cx, formatMm } from '@/lib/format';
import { depthStatus, irregularWear, LEGAL_MIN_DEPTH_MM, NEW_TIRE_DEPTH_MM, tireStatus } from '@/lib/tires';
import { Badge, Input, Photo } from '../ui';
import { TireStatusBadge } from './StatusBadges';

const ZONES: Array<{ key: keyof TireDepth; label: string }> = [
  { key: 'inner', label: 'Interior' },
  { key: 'center', label: 'Central' },
  { key: 'outer', label: 'Exterior' },
];

/** Tres barras verticales con la profundidad del dibujo por zona. */
export function TreadDepthBars({ depth }: { depth: TireDepth }) {
  const legalPct = (LEGAL_MIN_DEPTH_MM / NEW_TIRE_DEPTH_MM) * 100;
  return (
    <div className="tread" aria-label="Profundidad del dibujo">
      {ZONES.map(({ key, label }) => {
        const mm = depth[key];
        const status = depthStatus(mm);
        return (
          <div className="tread-zone" key={key}>
            <div className="tread-track">
              <span className="tread-legal" style={{ bottom: `${legalPct}%` }} aria-hidden />
              <span
                className={cx('tread-fill', `is-${status}`)}
                style={{ height: `${Math.min(100, (mm / NEW_TIRE_DEPTH_MM) * 100)}%` }}
              />
            </div>
            <span className="tread-value mono">{formatMm(mm)}</span>
            <span className="tread-label">{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export interface TireCardProps {
  tire: Tire;
  selected?: boolean;
  onSelect?: () => void;
  /** Permite editar las profundidades (proceso de inspección). */
  editable?: boolean;
  onDepthChange?: (depth: TireDepth) => void;
}

export function TireCard({ tire, selected, onSelect, editable, onDepthChange }: TireCardProps) {
  const measured = tire.depth.inner > 0 && tire.depth.center > 0 && tire.depth.outer > 0;
  const status = tireStatus(tire);
  const irregular = measured && irregularWear(tire.depth);
  const selectable = Boolean(onSelect) && !editable;
  return (
    <div
      className={cx('card tire-card', selectable && 'card-interactive', selected && 'card-selected')}
      {...(selectable
        ? {
            role: 'button',
            tabIndex: 0,
            'aria-pressed': selected,
            onClick: onSelect,
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect?.();
              }
            },
          }
        : {})}
    >
      <div className="card-body">
        <div className="row-between">
          <div className="row" style={{ gap: 10 }}>
            <span className="tire-pos">{TIRE_POSITION_SHORT[tire.position]}</span>
            <div>
              <div className="tire-title">{TIRE_POSITION_LABEL[tire.position]}</div>
              <div className="muted tire-brand">{tire.brand || 'Marca sin indicar'}</div>
            </div>
          </div>
          {measured ? <TireStatusBadge status={status} /> : <Badge tone="outline">Sin medir</Badge>}
        </div>

        <div className="tire-body">
          <Photo alt={`Neumático ${TIRE_POSITION_LABEL[tire.position]}`} ratio="1" placeholder="Flanco" />
          <dl className="tire-specs">
            <div>
              <dt>Medida</dt>
              <dd className="mono">{tire.size || '—'}</dd>
            </div>
            <div>
              <dt>Índice de carga</dt>
              <dd className="mono">{tire.loadIndex || '—'}</dd>
            </div>
            <div>
              <dt>Código de velocidad</dt>
              <dd className="mono">{tire.speedCode || '—'}</dd>
            </div>
            {tire.dot && (
              <div>
                <dt>DOT</dt>
                <dd className="mono">{tire.dot}</dd>
              </div>
            )}
          </dl>
        </div>

        {editable ? (
          <div className="tire-inputs">
            {ZONES.map(({ key, label }) => (
              <label key={key} className="field">
                <span className="field-label">{label}</span>
                <Input
                  type="number"
                  inputMode="decimal"
                  step={0.1}
                  min={0}
                  max={12}
                  suffix="mm"
                  value={tire.depth[key] || ''}
                  placeholder="0,0"
                  onChange={(e) =>
                    onDepthChange?.({ ...tire.depth, [key]: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </label>
            ))}
          </div>
        ) : (
          <TreadDepthBars depth={tire.depth} />
        )}

        {irregular && (
          <div className="tire-warning">
            <AlertTriangle size={14} aria-hidden />
            Desgaste irregular entre hombros: revisar alineación y presión.
          </div>
        )}
      </div>
    </div>
  );
}
