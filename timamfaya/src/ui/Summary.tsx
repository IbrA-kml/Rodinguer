import { EyeOff } from 'lucide-react';
import { SEVERIDAD_LABEL } from '@/ficha/labels';
import type { Dano, Severidad, Vista } from '@/ficha/types';
import { FILTERS, VISTA_LABEL, matchesFilter, pct, plural, zoneLabel, type DamageItem, type Filter } from './model';

const SEVS: Severidad[] = ['alta', 'media', 'baja'];

interface Props {
  items: DamageItem[];
  filtrados: Dano[];
  unseenViews: Vista[];
  seconds?: number;
  keyframes?: number;
}

/** Counts by severity, confirmed vs pending, discarded panel gaps, uncovered views. */
export function Summary({ items, filtrados, unseenViews, seconds, keyframes }: Props) {
  const sure = items.filter(i => !i.possible);
  const confirmed = sure.filter(i => i.d.estado === 'confirmado').length;
  const pending = sure.length - confirmed;
  const bySev = (s: Severidad) => sure.filter(i => i.d.severidad === s).length;

  return (
    <div className="summary">
      <h1 className="summary-title">
        {sure.length ? plural(sure.length, 'dany detectat', 'danys detectats') : 'Cap dany clar detectat'}
      </h1>
      {sure.length > 0 && (
        <div className="sev-counts" aria-label="Danys per gravetat">
          {SEVS.map(s => (
            <span key={s} className={`sev-count sev-${s}`}>
              <b>{bySev(s)}</b> {SEVERIDAD_LABEL[s]}
            </span>
          ))}
        </div>
      )}
      {sure.length > 0 && (
        <p className="muted small">
          {plural(confirmed, 'confirmat', 'confirmats')} · {plural(pending, 'pendent', 'pendents')} de verificar
        </p>
      )}
      <p className="muted small">
        {seconds != null && <>Analitzat en {seconds} s{keyframes != null && <> · {keyframes} fotogrames clau</>}. </>}
        Esquerra/dreta des del seient del conductor.
      </p>
      {unseenViews.length > 0 && (
        <div className="banner" role="note">
          <EyeOff size={18} aria-hidden="true" />
          <span>
            Vistes no cobertes pel vídeo: {unseenViews.map(v => VISTA_LABEL[v] ?? v).join(', ')}.
            Les peces sense revisar surten en gris al model 3D.
          </span>
        </div>
      )}
      {filtrados.length > 0 && (
        <details className="filtered">
          <summary>
            {plural(filtrados.length, 'detecció descartada', 'deteccions descartades')}: probable junta del capó o del portó
          </summary>
          <ul>
            {filtrados.map((d, i) => (
              <li key={`${String(d.id)}-${i}`}>{d.descripcion} · {zoneLabel(d.zona)} · {pct(d.confianza)}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function FilterChips({ items, value, onChange }: { items: DamageItem[]; value: Filter; onChange: (f: Filter) => void }) {
  return (
    <div className="filters" role="group" aria-label="Filtra els danys">
      {FILTERS.map(f => {
        const n = items.filter(i => matchesFilter(i, f.id)).length;
        return (
          <button
            key={f.id}
            type="button"
            className={`filter${value === f.id ? ' on' : ''}`}
            aria-pressed={value === f.id}
            onClick={() => onChange(f.id)}
          >
            {f.label} <span className="filter-n">{n}</span>
          </button>
        );
      })}
    </div>
  );
}
