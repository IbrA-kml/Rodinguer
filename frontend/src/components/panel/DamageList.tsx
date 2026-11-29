import { Check, ChevronDown, CircleDot, Trash2, Video, X } from 'lucide-react';
import type { Severidad } from '@/data/types';
import { cx } from '@/lib/format';
import { ChalkDoodle } from '@/components/chalk/Chalk';
import { zoneName } from './VehicleDiagram';

export interface ListItem {
  key: string;
  kind: 'dano' | 'neumatico';
  /** id del daño en la ficha (para enlazar con el esquema). */
  danoId?: number;
  zona: string;
  title: string;
  severidad: Severidad;
  estado: 'confirmado' | 'pendiente_verificar';
  confianza: number | null;
  image: string | null;
  t_video?: [number, number];
  note?: string;
}

const SEV: Record<Severidad, string> = { alta: 'Alta', media: 'Mitjana', baja: 'Baixa' };

/** Clave compartida con el esquema: el pin del daño o la rueda. */
export const hotKeyOf = (i: ListItem) => (i.kind === 'dano' ? `d-${i.danoId}` : `t-${i.zona}`);

export function DamageList({
  items,
  openKey,
  onToggle,
  zoneFilter,
  onClearZone,
  hot,
  onHot,
  onReview,
}: {
  items: ListItem[];
  openKey: string | null;
  onToggle: (key: string) => void;
  zoneFilter: string | null;
  onClearZone: () => void;
  hot: string | null;
  onHot: (key: string | null) => void;
  /** Revisión del mecánico de un daño de la IA: confirmarlo o descartarlo. */
  onReview?: (danoId: number, decision: 'confirmado' | 'descartado') => void;
}) {
  const shown = zoneFilter ? items.filter((i) => i.zona === zoneFilter) : items;
  return (
    <div className="damage-list">
      {zoneFilter && (
        <button type="button" className="filter-chip" onClick={onClearZone}>
          {zoneName(zoneFilter)} <X aria-hidden />
          <span className="sr-only">Treu el filtre</span>
        </button>
      )}
      {shown.length === 0 ? (
        <div className="empty-ok">
          <ChalkDoodle kind="check" />
          <p className="empty-line">{zoneFilter ? 'Cap dany en aquesta zona.' : 'Cap dany ni alerta.'}</p>
        </div>
      ) : (
        <ul>
          {shown.map((i) => {
            const open = openKey === i.key;
            const hk = hotKeyOf(i);
            const leave = () => hot === hk && onHot(null);
            return (
              <li key={i.key} className={cx('dmg', open && 'is-open', hot === hk && 'is-hot')} id={`item-${i.key}`}>
                <button
                  type="button"
                  className="dmg-row"
                  aria-expanded={open}
                  onClick={() => onToggle(i.key)}
                  onMouseEnter={() => onHot(hk)}
                  onMouseLeave={leave}
                  onFocus={() => onHot(hk)}
                  onBlur={leave}
                >
                  <span className={cx('sev-dot', `is-${i.severidad}`)} aria-hidden />
                  <span className="dmg-text">
                    <span className="dmg-title">{i.title}</span>
                    <span className="dmg-meta">
                      {i.kind === 'dano' ? <Video aria-hidden /> : <CircleDot aria-hidden />}
                      {zoneName(i.zona)}
                    </span>
                  </span>
                  <span className={cx('pill', `sev-${i.severidad}`)}>{SEV[i.severidad]}</span>
                  <ChevronDown className="chev" aria-hidden />
                </button>
                {open && (
                  <div className="dmg-detail">
                    {i.image && (
                      <a className="evidence" href={i.image} target="_blank" rel="noreferrer">
                        <img src={i.image} alt={`Evidencia: ${i.title} en ${zoneName(i.zona)}`} loading="lazy" />
                      </a>
                    )}
                    <dl className="facts">
                      <div>
                        <dt>Zona</dt>
                        <dd>{zoneName(i.zona)}</dd>
                      </div>
                      <div>
                        <dt>Gravetat</dt>
                        <dd>{SEV[i.severidad]}</dd>
                      </div>
                      <div>
                        <dt>Estat</dt>
                        <dd>{i.estado === 'confirmado' ? 'Confirmat' : 'Per verificar'}</dd>
                      </div>
                      {i.confianza != null && (
                        <div>
                          <dt>Confiança de la IA</dt>
                          <dd className="num">{Math.round(i.confianza * 100)} %</dd>
                        </div>
                      )}
                      {i.t_video && (
                        <div>
                          <dt>Vídeo</dt>
                          <dd className="num">
                            {i.t_video[0].toFixed(1).replace('.', ',')}–{i.t_video[1].toFixed(1).replace('.', ',')} s
                          </dd>
                        </div>
                      )}
                    </dl>
                    {i.note && <p className="dmg-note">{i.note}</p>}
                    {onReview && i.kind === 'dano' && i.danoId != null && (
                      <div className="dmg-review" role="group" aria-label="Revisió del mecànic">
                        {i.estado === 'pendiente_verificar' && (
                          <button type="button" className="btn btn-dark btn-sm" onClick={() => onReview(i.danoId!, 'confirmado')}>
                            <Check aria-hidden /> Confirma
                          </button>
                        )}
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onReview(i.danoId!, 'descartado')}>
                          <Trash2 aria-hidden /> Descarta
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
