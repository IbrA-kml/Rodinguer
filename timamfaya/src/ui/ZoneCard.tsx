import { EyeOff, MapPin, X } from 'lucide-react';
import type { Zona } from '@/ficha/types';
import { DamageRow } from './DamageList';
import { zoneLabel, type DamageItem } from './model';

interface Props {
  zona: Zona;
  items: DamageItem[];
  unseen: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}

/** A panel tapped in 3D: its damages, or "no damage here". */
export function ZoneCard({ zona, items, unseen, onPick, onClose }: Props) {
  return (
    <article className="card" aria-labelledby="zone-title">
      <div className="card-nav">
        <h2 id="zone-title" className="card-title"><MapPin size={18} aria-hidden="true" /> {zoneLabel(zona)}</h2>
        <button type="button" className="btn icon" onClick={onClose} aria-label="Tanca">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {unseen && (
        <p className="banner"><EyeOff size={18} aria-hidden="true" /> No revisada al vídeo</p>
      )}
      {items.length === 0
        ? <p className="muted">Cap dany detectat aquí.</p>
        : <ul className="rows">{items.map(it => <DamageRow key={it.id} it={it} selected={false} onPick={onPick} />)}</ul>}
    </article>
  );
}
