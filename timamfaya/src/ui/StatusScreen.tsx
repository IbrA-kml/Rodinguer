import { AlertTriangle, ArrowLeft, Loader2, RotateCw } from 'lucide-react';

interface Props {
  kind: 'loading' | 'error';
  title: string;
  message?: string;
  backHref: string;
  onRetry?: () => void;
}

/** Full-screen loading / queued / error state. */
export function StatusScreen({ kind, title, message, backHref, onRetry }: Props) {
  return (
    <main className="status" aria-busy={kind === 'loading'}>
      <div className="status-box" role={kind === 'error' ? 'alert' : 'status'}>
        {kind === 'loading'
          ? <Loader2 size={40} className="spin accent" aria-hidden="true" />
          : <AlertTriangle size={40} className="bad" aria-hidden="true" />}
        <h1>{title}</h1>
        {message && <p className="muted">{message}</p>}
        <div className="status-actions">
          {onRetry && (
            <button type="button" className="btn primary" onClick={onRetry}>
              <RotateCw size={18} aria-hidden="true" /> Torna-ho a provar
            </button>
          )}
          <a className="btn secondary" href={backHref}><ArrowLeft size={18} aria-hidden="true" /> Tornar a la demo</a>
        </div>
      </div>
    </main>
  );
}
