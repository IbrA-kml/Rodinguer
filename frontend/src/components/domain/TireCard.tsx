import { AlertTriangle, FlaskConical } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { TIRE_POSITION_LABEL, TIRE_POSITION_SHORT } from '@/data/labels';
import type { Tire, TireDepth, TreadZoneKey } from '@/data/types';
import { cx } from '@/lib/format';
import {
  depthStatus,
  formatLoadIndex,
  formatSidewallValue,
  formatSpeedCode,
  formatTireBrandModel,
  formatTreadDepth,
  irregularWear,
  isMeasuredValue,
  isTireSimulated,
  LEGAL_MIN_DEPTH_MM,
  NEW_TIRE_DEPTH_MM,
  NOT_MEASURED_LABEL,
  tireStatus,
} from '@/lib/tires';
import { Badge, Input, Photo } from '../ui';
import { TireStatusBadge } from './StatusBadges';

const ZONES: Array<{ key: TreadZoneKey; label: string }> = [
  { key: 'inner', label: 'Interior' },
  { key: 'center', label: 'Central' },
  { key: 'outer', label: 'Exterior' },
];

/** Tres barres verticals amb la profunditat del dibuix per zona. Mostra "No mesurat" si el valor és null. */
export function TreadDepthBars({ depth }: { depth: TireDepth }) {
  const legalPct = (LEGAL_MIN_DEPTH_MM / NEW_TIRE_DEPTH_MM) * 100;
  return (
    <div className="tread" aria-label="Profunditat del dibuix">
      {ZONES.map(({ key, label }) => {
        const mm = depth[key];
        const measured = isMeasuredValue(mm);
        const status = depthStatus(mm);
        return (
          <div className="tread-zone" key={key}>
            <div className="tread-track">
              <span className="tread-legal" style={{ bottom: `${legalPct}%` }} aria-hidden />
              {measured && status && (
                <span
                  className={cx('tread-fill', `is-${status}`)}
                  style={{ height: `${Math.min(100, (mm / NEW_TIRE_DEPTH_MM) * 100)}%` }}
                />
              )}
            </div>
            <span className={cx('tread-value', measured ? 'mono' : 'muted tread-unmeasured')}>
              {formatTreadDepth(mm)}
            </span>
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
  /** Permet editar les profunditats directament. */
  editable?: boolean;
  onDepthChange?: (depth: TireDepth) => void;
}

export function TireCard({ tire, selected, onSelect, editable, onDepthChange }: TireCardProps) {
  const status = tireStatus(tire);
  const irregular = irregularWear(tire.depth);
  const simulated = isTireSimulated(tire);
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
        <div className="row-between wrap" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="tire-pos">{TIRE_POSITION_SHORT[tire.position]}</span>
            <div>
              <div className="tire-title">{TIRE_POSITION_LABEL[tire.position]}</div>
              <div className="muted tire-brand">{formatTireBrandModel(tire)}</div>
            </div>
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            {simulated && (
              <Badge tone="warning" icon={<FlaskConical size={12} />}>
                Dades simulades
              </Badge>
            )}
            {tire.analysis?.requiresReview && (
              <Badge tone="danger" icon={<AlertTriangle size={12} />}>
                Requereix revisió
              </Badge>
            )}
            {status ? <TireStatusBadge status={status} /> : <Badge tone="outline">{NOT_MEASURED_LABEL}</Badge>}
          </div>
        </div>

        <div className="tire-body">
          <Photo
            src={tire.photoUrl}
            alt={`Neumático ${TIRE_POSITION_LABEL[tire.position]}`}
            ratio="1"
            placeholder="Flanco"
          />
          <dl className="tire-specs">
            <div>
              <dt>Medida</dt>
              <dd className={cx(tire.size ? 'mono' : 'muted')}>{formatSidewallValue(tire.size)}</dd>
            </div>
            <div>
              <dt>Índice de carga</dt>
              <dd className={cx(isMeasuredValue(tire.loadIndex) ? 'mono' : 'muted')}>
                {formatLoadIndex(tire.loadIndex, tire.analysis?.loadIndexDual)}
              </dd>
            </div>
            <div>
              <dt>Código de velocidad</dt>
              <dd className={cx(tire.speedCode ? 'mono' : 'muted')}>{formatSpeedCode(tire.speedCode)}</dd>
            </div>
            <div>
              <dt>DOT</dt>
              <dd className={cx(tire.dot ? 'mono' : 'muted')}>{formatSidewallValue(tire.dot)}</dd>
            </div>
          </dl>
        </div>

        {editable ? (
          <div className="tire-inputs">
            {ZONES.map(({ key, label }) => {
              const value = tire.depth[key];
              return (
                <label key={key} className="field">
                  <span className="field-label">{label}</span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step={0.1}
                    min={0}
                    max={20}
                    suffix="mm"
                    value={isMeasuredValue(value) ? String(value) : ''}
                    placeholder={NOT_MEASURED_LABEL}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (raw === '') {
                        onDepthChange?.({ ...tire.depth, [key]: null });
                        return;
                      }
                      const num = Number(raw);
                      if (Number.isFinite(num) && num >= 0) {
                        onDepthChange?.({ ...tire.depth, [key]: num });
                      }
                    }}
                  />
                </label>
              );
            })}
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
