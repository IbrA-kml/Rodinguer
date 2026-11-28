import { AlertTriangle, Box, Clapperboard, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { Suspense, lazy, useCallback, useState } from 'react';
import { reconFileUrl, STAGE_LABEL, type ReconStatus } from './api';
import '@/styles/recon.css';

const SplatView = lazy(() => import('./SplatView'));

interface Props {
  session: string;
  videoId: string;
  status: ReconStatus | null;
  onRequest: () => void;
  onShowDamages: () => void;
  /** Label of the "back to damages" button (default: generic model). */
  damagesLabel?: string;
}

const QUALITY_LABEL = { bona: 'Reconstruït del vídeo', parcial: 'Reconstrucció parcial', dubtosa: 'Reconstrucció dubtosa' } as const;

const fmtMin = (s?: number) => (s == null ? '' : s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
const fmtK = (n?: number) => (n == null ? '?' : n >= 1000 ? `${(n / 1000).toFixed(1)} k` : String(n));

/** Stage content for "El teu cotxe": the reconstructed splat, or an honest status. */
export function ReconStage({ session, videoId, status, onRequest, onShowDamages, damagesLabel }: Props) {
  const liveHref = `?s=${encodeURIComponent(session)}&v=${encodeURIComponent(videoId)}&live=1`;
  const [withEnv, setWithEnv] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const onLoaded = useCallback(() => setLoaded(true), []);
  const onError = useCallback((m: string) => setLoadError(m), []);
  const s = status?.status ?? 'none';

  if (s === 'done' && !loadError) {
    const q = status?.quality ?? 'parcial';
    const sfm = status?.sfm;
    const url = reconFileUrl(session, videoId, withEnv ? 'full.splat' : 'model.splat');
    return (
      <>
        <Suspense fallback={<Centered><Loader2 size={28} className="spin accent" aria-hidden="true" /> Carregant el teu cotxe…</Centered>}>
          <SplatView key={url} className="viewer" url={url} ringRadius={status?.model?.ring_radius ?? 3} onLoaded={onLoaded} onError={onError} />
        </Suspense>
        {!loaded && <Centered><Loader2 size={28} className="spin accent" aria-hidden="true" /> Carregant el teu cotxe…</Centered>}
        <div className="recon-info" role="status">
          <span className={`recon-badge q-${q}`}>
            {q === 'bona' ? <Sparkles size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
            {QUALITY_LABEL[q]}
            {status?.source === 'precalculada' && <em> · precalculada</em>}
          </span>
          <span className="recon-meta">
            {sfm ? `${sfm.registered}/${sfm.total} fotogrames situats · ` : ''}{fmtK(status?.model?.gaussians)} punts
            {status?.frames?.width ? ` · vídeo ${status.frames.width}×${status.frames.height}` : ''}
          </span>
          {(status?.notes ?? []).map(n => <span key={n} className="recon-note">{n}</span>)}
          <span className="recon-note">Escala i orientació aproximades. Els danys es marquen a la vista genèrica.</span>
          <a className="recon-live-link" href={liveHref}><Clapperboard size={14} aria-hidden="true" /> Veure com s'ha fet</a>
          <label className="recon-env">
            <input type="checkbox" checked={withEnv} onChange={e => { setLoaded(false); setWithEnv(e.target.checked); }} /> Mostra l'entorn
          </label>
        </div>
      </>
    );
  }

  return (
    <Centered>
      {s === 'queued' && (
        <>
          <Loader2 size={30} className="spin accent" aria-hidden="true" />
          <strong>En cua per reconstruir el teu cotxe</strong>
          <span>{status?.queue_position ? `${status.queue_position} vídeo(s) davant. ` : ''}Primer acaba l'anàlisi de danys.</span>
          <a className="btn secondary" href={liveHref}><Clapperboard size={16} aria-hidden="true" /> Segueix-ho en directe</a>
        </>
      )}
      {s === 'running' && (
        <>
          <Box size={30} className="accent" aria-hidden="true" />
          <strong>{STAGE_LABEL[status?.stage ?? 'starting'] ?? 'Reconstruint…'}</strong>
          <div className="recon-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((status?.progress ?? 0) * 100)}>
            <i style={{ width: `${Math.round((status?.progress ?? 0) * 100)}%` }} />
          </div>
          <span>{Math.round((status?.progress ?? 0) * 100)} % · {fmtMin(status?.elapsed_s)} · sol trigar uns 2 min</span>
          {status?.quality && status.quality !== 'bona' && <span className="recon-warn">Avís: {(status.notes ?? []).join('; ')}</span>}
          <a className="btn primary" href={liveHref}><Clapperboard size={16} aria-hidden="true" /> Mira-ho en directe</a>
        </>
      )}
      {(s === 'error' || loadError) && (
        <>
          <AlertTriangle size={30} className="warn" aria-hidden="true" />
          <strong>No s'ha pogut reconstruir el cotxe d'aquest vídeo</strong>
          <span className="muted small">{loadError ?? status?.error}</span>
          <button type="button" className="btn secondary" onClick={() => { setLoadError(null); onRequest(); }}>
            <RefreshCw size={16} aria-hidden="true" /> Torna-ho a provar
          </button>
        </>
      )}
      {s === 'unavailable' && !loadError && (
        <>
          <AlertTriangle size={30} className="warn" aria-hidden="true" />
          <strong>Aquest servidor no fa reconstruccions 3D</strong>
          <span className="muted small">{status?.error}</span>
        </>
      )}
      {s === 'none' && !loadError && (
        <>
          <Box size={30} className="accent" aria-hidden="true" />
          <strong>Encara no s'ha reconstruït aquest vídeo</strong>
          <button type="button" className="btn primary" onClick={onRequest}>Reconstrueix el cotxe (uns 2 min)</button>
        </>
      )}
      <button type="button" className="btn ghost" onClick={onShowDamages}>{damagesLabel ?? 'Veure els danys al model genèric'}</button>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="recon-center">{children}</div>;
}
