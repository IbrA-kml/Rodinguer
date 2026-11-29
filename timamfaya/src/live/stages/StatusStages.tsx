import { AlertTriangle, CarFront, Play, RefreshCw, ScanSearch, ServerOff } from 'lucide-react';

/** Queued / starting: calm orbiting rings around the car, no fake progress. */
export function WaitingStage({ title, sub, onStart }: { title: string; sub?: string; onStart?: () => void }) {
  return (
    <div className="lv-wait">
      <div className="lv-orbit" aria-hidden="true">
        <i /><i /><i />
        <CarFront size={40} strokeWidth={1.6} />
      </div>
      <strong className="lv-wait-title">{title}</strong>
      {sub && <span className="lv-wait-sub">{sub}</span>}
      {onStart && (
        <button type="button" className="btn primary" onClick={onStart}>
          <Play size={16} aria-hidden="true" /> Inicia la reconstrucció
        </button>
      )}
    </div>
  );
}

export function ErrorStage({ message, onRetry, damagesHref }: { message?: string; onRetry: () => void; damagesHref: string }) {
  return (
    <div className="lv-wait is-error" role="alert">
      <span className="lv-err-icon"><AlertTriangle size={30} aria-hidden="true" /></span>
      <strong className="lv-wait-title">No s’ha pogut reconstruir el cotxe</strong>
      <span className="lv-wait-sub">
        {message ? `Motiu: ${message}. ` : ''}Sol passar si el vídeo és massa curt, mogut o no fa la volta sencera.
      </span>
      <div className="lv-wait-actions">
        <button type="button" className="btn primary" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" /> Torna-ho a provar
        </button>
        <a className="btn secondary" href={damagesHref}><ScanSearch size={16} aria-hidden="true" /> Veure els danys</a>
      </div>
    </div>
  );
}

export function UnavailableStage({ message, damagesHref }: { message?: string; damagesHref: string }) {
  return (
    <div className="lv-wait is-error" role="status">
      <span className="lv-err-icon"><ServerOff size={30} aria-hidden="true" /></span>
      <strong className="lv-wait-title">Aquest servidor no fa reconstruccions 3D</strong>
      {message && <span className="lv-wait-sub">{message}</span>}
      <div className="lv-wait-actions">
        <a className="btn secondary" href={damagesHref}><ScanSearch size={16} aria-hidden="true" /> Veure els danys</a>
      </div>
    </div>
  );
}
