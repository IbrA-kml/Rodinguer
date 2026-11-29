import { CheckCircle2, CircleDashed, ChevronRight } from 'lucide-react';
import { tipoLabel } from '@/ficha/labels';
import { groupByZone, pct, plural, type DamageItem, type Filter } from './model';
import { Thumb } from './Thumb';

interface RowProps { it: DamageItem; selected: boolean; onPick: (id: string) => void }

export function DamageRow({ it, selected, onPick }: RowProps) {
  const { d } = it;
  const tipo = safeTipo(d.tipo);
  const title = tipo || d.descripcion;
  const confirmed = d.estado === 'confirmado';
  return (
    <li>
      <button
        type="button"
        className={`row sevb-${d.severidad}${it.possible ? ' possible' : ''}${selected ? ' selected' : ''}`}
        aria-current={selected || undefined}
        onClick={() => onPick(it.id)}
      >
        <Thumb src={it.crop} alt={`Retall: ${title}`} />
        <span className="row-text">
          <span className="row-title">{title}</span>
          <span className="row-sub">
            {pct(d.confianza)}{it.doubtfulView && <> · <span className="warn">ubicació dubtosa</span></>}
          </span>
        </span>
        <span className="row-status" title={confirmed ? 'Confirmat' : 'Pendent de verificar'}>
          {confirmed
            ? <CheckCircle2 size={18} className="ok" aria-label="Confirmat" />
            : <CircleDashed size={18} className="warn" aria-label="Pendent de verificar" />}
          <ChevronRight size={18} className="muted" aria-hidden="true" />
        </span>
      </button>
    </li>
  );
}

export function safeTipo(tipo: string): string {
  try { return tipoLabel(tipo); } catch { return tipo; }
}

function Groups({ items, selectedId, onPick }: { items: DamageItem[]; selectedId: string | null; onPick: (id: string) => void }) {
  return (
    <>
      {groupByZone(items).map((g, gi) => (
        <section className="zone-group" key={`${g.zona}-${gi}`}>
          <h2 className="zone-head">{g.label}<span className="zone-n">{g.items.length}</span></h2>
          <ul className="rows">
            {g.items.map(it => <DamageRow key={it.id} it={it} selected={it.id === selectedId} onPick={onPick} />)}
          </ul>
        </section>
      ))}
    </>
  );
}

interface Props {
  /** Already filtered and sorted. */
  items: DamageItem[];
  filter: Filter;
  selectedId: string | null;
  onPick: (id: string) => void;
}

/** Damages grouped by zone. With "Tots", low-confidence ones go in a collapsed group like /demo. */
export function DamageList({ items, filter, selectedId, onPick }: Props) {
  if (items.length === 0) {
    return <p className="empty muted">{filter === 'all' ? 'Cap dany a la fitxa.' : 'Cap dany amb aquest filtre.'}</p>;
  }
  if (filter !== 'all') return <Groups items={items} selectedId={selectedId} onPick={onPick} />;
  const sure = items.filter(i => !i.possible);
  const maybe = items.filter(i => i.possible);
  const maybeHasSelection = maybe.some(i => i.id === selectedId);
  return (
    <>
      <Groups items={sure} selectedId={selectedId} onPick={onPick} />
      {maybe.length > 0 && (
        <details className="maybe" open={maybeHasSelection || sure.length === 0 || undefined}>
          <summary>
            {plural(maybe.length, 'possible dany', 'possibles danys')} amb confiança baixa (&lt; 50 %): revisa-ho a ull
          </summary>
          <Groups items={maybe} selectedId={selectedId} onPick={onPick} />
        </details>
      )}
    </>
  );
}
