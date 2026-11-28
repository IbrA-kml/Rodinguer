import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, Expand, Link2, MapPin, PlayCircle } from 'lucide-react';
import { ESTADO_LABEL, SEVERIDAD_LABEL, VISTA_LABEL } from '@/ficha/labels';
import { safeTipo } from './DamageList';
import { fmtSeconds, pct, zoneLabel, type DamageItem } from './model';
import { Thumb } from './Thumb';

interface Props {
  it: DamageItem;
  index: number;
  total: number;
  groupCount: number;
  groupActive: boolean;
  canPlayVideo: boolean;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleGroup: () => void;
  onOpenImage: (src: string, alt: string) => void;
  onOpenVideo: (t0: number, t1: number) => void;
}

/** Detail of the selected damage. */
export function DamageCard(p: Props) {
  const { d } = p.it;
  const tipo = safeTipo(d.tipo);
  const title = tipo || d.descripcion;
  const hero = p.it.crop ?? p.it.frame;
  const confirmed = d.estado === 'confirmado';
  const tv = Array.isArray(d.t_video) && d.t_video.length === 2 ? d.t_video : null;

  return (
    <article className="card" aria-labelledby="dmg-title">
      <div className="card-nav">
        <button type="button" className="btn ghost" onClick={p.onBack}>
          <ArrowLeft size={18} aria-hidden="true" /> Llista
        </button>
        <span className="muted small" aria-live="polite">{p.index + 1} / {p.total}</span>
        <div className="card-nav-arrows">
          <button type="button" className="btn icon" onClick={p.onPrev} disabled={p.total < 2} aria-label="Dany anterior">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" className="btn icon" onClick={p.onNext} disabled={p.total < 2} aria-label="Dany següent">
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      {hero ? (
        <button
          type="button"
          className="hero"
          onClick={() => p.onOpenImage(p.it.frame ?? hero, title)}
          aria-label={p.it.frame ? 'Veure el fotograma complet' : 'Amplia la imatge'}
        >
          <Thumb src={hero} alt={`Evidència: ${title}`} className="hero-img" />
          <span className="hero-zoom" aria-hidden="true"><Expand size={16} /></span>
        </button>
      ) : (
        <div className="hero hero-none">
          <Thumb src={null} alt="" className="hero-img" />
          <span className="muted small">Sense imatge d'evidència</span>
        </div>
      )}

      <h2 id="dmg-title" className="card-title">{title}</h2>
      <p className="card-zone"><MapPin size={16} aria-hidden="true" /> {zoneLabel(d.zona)}</p>
      {d.descripcion && d.descripcion.trim().toLowerCase() !== tipo.toLowerCase() && (
        <p className="muted small">IA: «{d.descripcion}»</p>
      )}
      {p.it.doubtfulView && (
        <p className="banner" role="note">
          <AlertTriangle size={16} aria-hidden="true" /> Ubicació dubtosa: la IA l'ha vist des de la vista {VISTA_LABEL[p.it.doubtfulView] ?? p.it.doubtfulView}, des d'on no es veu {zoneLabel(d.zona).toLowerCase()}. Mira la foto i corregeix-ne la peça.
        </p>
      )}

      <div className="chips">
        <span className={`chip sev-${d.severidad}`}>Gravetat {SEVERIDAD_LABEL[d.severidad]?.toLowerCase() ?? d.severidad}</span>
        <span className={`chip ${confirmed ? 'done' : 'pending'}`}>{ESTADO_LABEL[d.estado] ?? d.estado}</span>
        <span className={`chip${p.it.possible ? ' pending' : ''}`}>{pct(d.confianza)}{p.it.possible && ' · possible'}</span>
      </div>

      <div className="card-actions">
        {d.grupo && p.groupCount > 1 && (
          <button type="button" className={`btn secondary${p.groupActive ? ' on' : ''}`} aria-pressed={p.groupActive} onClick={p.onToggleGroup}>
            <Link2 size={18} aria-hidden="true" /> Mateix sinistre: {p.groupCount} danys
          </button>
        )}
        {tv && (
          <button
            type="button"
            className="btn primary"
            disabled={!p.canPlayVideo}
            onClick={() => p.onOpenVideo(tv[0], tv[1])}
            title={p.canPlayVideo ? undefined : 'No hi ha vídeo amb les dades simulades'}
          >
            <PlayCircle size={18} aria-hidden="true" /> Veure al vídeo ({tv[1] > tv[0] ? `${fmtSeconds(tv[0])}–${fmtSeconds(tv[1])}` : fmtSeconds(tv[0])} s)
          </button>
        )}
      </div>
    </article>
  );
}
