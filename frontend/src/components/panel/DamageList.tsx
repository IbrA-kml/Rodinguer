import { Check, ChevronDown, CircleDot, Trash2, Video, X } from 'lucide-react';
import { useState } from 'react';
import type { Severidad } from '@/data/types';
import { cx } from '@/lib/format';
import { SOURCE_META, pct, type DamageSource } from '@/lib/damageSources';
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
  /** Origen del daño: informe de Rodi o IA 360° (ver lib/damageSources.ts). */
  source?: DamageSource;
  /** El mecánico puede confirmarlo o descartarlo (solo la ficha principal). */
  reviewable?: boolean;
  /** Bloque de la lista: «Informe Rodi», «IA 360°», «Possibles», «Pneumàtics». */
  group?: string;
  /** Clau per a «accepta / refuta» (services/damageFeedback.ts). */
  verdictKey?: string;
  /** El que n'ha dit qui mira (taller) i l'altra banda (client). */
  myVerdict?: 'accepta' | 'refuta' | null;
  otherVerdict?: { who: string; verdict: 'accepta' | 'refuta' } | null;
  /** Clau compartida amb l'esquema quan no és `d-<id>` (danys afegits pel client). */
  hotKey?: string;
}

/** Bloque plegado al principio (p. ej. los posibles < 50 %), con su explicación y una acción. */
export interface FoldedGroup {
  hint: string;
  action?: { label: string; onClick: () => void };
}

const SEV: Record<Severidad, string> = { alta: 'Alta', media: 'Mitjana', baja: 'Baixa' };

/** Clave compartida con el esquema: el pin del daño o la rueda. */
export const hotKeyOf = (i: ListItem) => i.hotKey ?? (i.kind === 'dano' ? `d-${i.danoId}` : `t-${i.zona}`);

export function DamageList({
  items,
  openKey,
  onToggle,
  zoneFilter,
  onClearZone,
  hot,
  onHot,
  onVerdict,
  folded = {},
}: {
  items: ListItem[];
  openKey: string | null;
  onToggle: (key: string) => void;
  zoneFilter: string | null;
  onClearZone: () => void;
  hot: string | null;
  onHot: (key: string | null) => void;
  /** Opinió del taller sobre un problema: l'accepta o el refuta (null = treu-la). */
  onVerdict?: (item: ListItem, verdict: 'accepta' | 'refuta' | null) => void;
  /** Bloques que salen plegados (nombre → explicación y acción opcional). */
  folded?: Record<string, FoldedGroup>;
}) {
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  const toggleGroup = (g: string) =>
    setUnfolded((cur) => {
      const next = new Set(cur);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  const shown = zoneFilter ? items.filter((i) => i.zona === zoneFilter) : items;
  // con dos orígenes, la lista va por bloques (en el orden en que llegan) con su recuento
  const groups = shown.some((i) => i.group)
    ? [...new Set(shown.map((i) => i.group ?? ''))].map((g) => ({ name: g, items: shown.filter((i) => (i.group ?? '') === g) }))
    : [{ name: '', items: shown }];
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
        groups.map((g) => (
        <section key={g.name || 'all'} className={cx('dmg-group', g.name && 'has-head', folded[g.name] && 'is-folded')} aria-label={g.name || undefined}>
          {g.name && !folded[g.name] && (
            <h3 className="dmg-group-head">
              {g.name} <span className="num">{g.items.length}</span>
            </h3>
          )}
          {g.name && folded[g.name] && (
            <div className="dmg-fold">
              <button type="button" className="dmg-fold-head" aria-expanded={unfolded.has(g.name) || !!zoneFilter} onClick={() => toggleGroup(g.name)}>
                <span>
                  <strong>
                    {g.name} <span className="num">{g.items.length}</span>
                  </strong>
                  <span className="dmg-fold-hint">{folded[g.name].hint}</span>
                </span>
                <ChevronDown className="chev" aria-hidden />
              </button>
              {folded[g.name].action && (unfolded.has(g.name) || zoneFilter) && (
                <button type="button" className="btn btn-secondary btn-sm dmg-fold-action" onClick={folded[g.name].action!.onClick}>
                  <Trash2 aria-hidden /> {folded[g.name].action!.label}
                </button>
              )}
            </div>
          )}
        {(!folded[g.name] || unfolded.has(g.name) || zoneFilter) && (
        <ul>
          {g.items.map((i) => {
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
                      {i.otherVerdict && (
                        <span className={cx('verdict-tag', `is-${i.otherVerdict.verdict}`)}>
                          {i.otherVerdict.who}: {i.otherVerdict.verdict === 'accepta' ? 'hi és' : 'no hi és'}
                        </span>
                      )}
                      {i.kind === 'dano' && i.confianza != null && i.source !== 'rodi' && (
                        <span className="dmg-conf num" title="Confiança de la IA">
                          {pct(i.confianza)}
                        </span>
                      )}
                      {i.source && !i.group && <span className={cx('src-tag', `is-${i.source}`)}>{SOURCE_META[i.source].short}</span>}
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
                    {i.source === 'ia' && i.reviewable === false && (
                      <p className="dmg-note">Detecció de la IA sobre el mateix vídeo, per comparar amb l’informe de Rodi.</p>
                    )}
                    {onVerdict && i.verdictKey && (
                      <div className="dmg-review" role="group" aria-label="El taller accepta o refuta el problema">
                        <button
                          type="button"
                          className={cx('btn btn-sm', i.myVerdict === 'accepta' ? 'btn-primary' : 'btn-dark')}
                          aria-pressed={i.myVerdict === 'accepta'}
                          onClick={() => onVerdict(i, i.myVerdict === 'accepta' ? null : 'accepta')}
                        >
                          <Check aria-hidden /> Accepta
                        </button>
                        <button
                          type="button"
                          className={cx('btn btn-sm', i.myVerdict === 'refuta' ? 'btn-danger' : 'btn-secondary')}
                          aria-pressed={i.myVerdict === 'refuta'}
                          onClick={() => onVerdict(i, i.myVerdict === 'refuta' ? null : 'refuta')}
                        >
                          <X aria-hidden /> Refuta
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
        </section>
        ))
      )}
    </div>
  );
}
