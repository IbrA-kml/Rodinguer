import { Loader2 } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { previewUrl, type LiveCheckpoint, type SfmPreview } from '../api';
import { fmtK } from '../format';
import type { ScenePhase } from '../scene/CameraRig';

const LiveScene = lazy(() => import('../scene/LiveScene'));

interface Props {
  session: string;
  videoId: string;
  phase: ScenePhase;
  sfm: SfmPreview | null;
  checkpoints: LiveCheckpoint[];
  iters: number | null;
  /** model.splat URL once done (null while training). */
  finalUrl: string | null;
  ringRadius: number;
  aspect: number;
  reduced: boolean;
  /** Shown in the done reveal. */
  revealSub: string | null;
}

/** b) SfM cloud + camera walk, c) training checkpoints, d) final reveal — one canvas. */
export function SceneStage(p: Props) {
  const latest = p.checkpoints.length ? p.checkpoints[p.checkpoints.length - 1] : null;
  const splatUrl = p.finalUrl ?? (latest ? previewUrl(p.session, p.videoId, latest.file) : null);
  const [shownUrl, setShownUrl] = useState<string | null>(null);
  const [splatError, setSplatError] = useState<string | null>(null);
  const [pulse, setPulse] = useState(0);
  const thumbSink = useRef<((i: number) => void) | null>(null);

  const onSplatShown = useCallback((u: string) => { setShownUrl(u); setSplatError(null); setPulse(n => n + 1); }, []);
  const onSplatError = useCallback((m: string) => { console.warn('[live] splat', m); setSplatError(m); }, []);
  const onCurrentCamera = useCallback((i: number) => thumbSink.current?.(i), []);

  const shownCp = shownUrl ? p.checkpoints.find(c => previewUrl(p.session, p.videoId, c.file) === shownUrl) ?? null : null;
  const finalShown = !!p.finalUrl && shownUrl === p.finalUrl;
  const waitingFirst = p.phase !== 'sfm' && !shownUrl && !!splatUrl;

  return (
    <div className={`lv-scene is-${p.phase}${finalShown ? ' is-revealed' : ''}`}>
      <span className="lv-scene-glow" aria-hidden="true" />
      <ErrorBoundary fallback={<div className="lv-scene-msg">No s’ha pogut mostrar el 3D en aquest dispositiu.</div>}>
        <Suspense fallback={<div className="lv-scene-msg"><Loader2 size={26} className="spin accent" aria-hidden="true" /> Preparant el 3D…</div>}>
          <LiveScene
            className="lv-canvas"
            phase={p.phase}
            sfm={p.sfm}
            splatUrl={splatUrl}
            splatShown={!!shownUrl}
            ringRadius={p.ringRadius}
            aspect={p.aspect}
            reduced={p.reduced}
            onSplatShown={onSplatShown}
            onSplatError={onSplatError}
            onCurrentCamera={onCurrentCamera}
          />
        </Suspense>
      </ErrorBoundary>
      {pulse > 0 && !p.reduced && <span key={pulse} className="lv-scene-pulse" aria-hidden="true" />}
      <span className="lv-vignette" aria-hidden="true" />

      {p.sfm && !shownUrl && <CameraThumb session={p.session} videoId={p.videoId} sfm={p.sfm} sink={thumbSink} />}

      {p.phase === 'sfm' && p.sfm && (
        <div className="lv-scene-tag">
          <b>{fmtK(p.sfm.points.xyz.length / 3)}</b> punts · <b>{p.sfm.cameras.length}</b> càmeres situades
        </div>
      )}
      {p.phase === 'splat' && shownCp && (
        <div className="lv-scene-tag" aria-live="polite">
          pas <b>{shownCp.step.toLocaleString('ca')}</b>{p.iters ? ` / ${p.iters.toLocaleString('ca')}` : ''}
          {shownCp.gaussians != null && <> · <b>{fmtK(shownCp.gaussians)}</b> gaussianes</>}
        </div>
      )}
      {waitingFirst && (
        <div className="lv-scene-tag is-soft"><Loader2 size={13} className="spin" aria-hidden="true" /> {p.finalUrl ? 'Carregant el model final…' : 'Carregant el primer esbós 3D…'}</div>
      )}
      {splatError && !shownUrl && <div className="lv-scene-tag is-warn">No s’ha pogut carregar el model 3D ({splatError})</div>}

      {finalShown && (
        <div className="lv-reveal" aria-live="polite">
          <span className="lv-reveal-kicker">Reconstruït del vídeo</span>
          <strong className="lv-reveal-title">El teu cotxe, en 3D</strong>
          {p.revealSub && <span className="lv-reveal-sub">{p.revealSub}</span>}
        </div>
      )}
    </div>
  );
}

/** Thumbnail of the camera being placed (updated imperatively, not through LivePage state). */
function CameraThumb({ session, videoId, sfm, sink }: {
  session: string; videoId: string; sfm: SfmPreview; sink: React.MutableRefObject<((i: number) => void) | null>;
}) {
  const [idx, setIdx] = useState(-1);
  useEffect(() => {
    sink.current = setIdx;
    return () => { sink.current = null; };
  }, [sink]);
  const img = idx >= 0 ? sfm.cameras[idx]?.img : undefined;
  if (!img) return null;
  return (
    <figure className="lv-camthumb" aria-hidden="true">
      <img src={previewUrl(session, videoId, img)} alt="" decoding="async" />
      <figcaption>càmera {idx + 1}/{sfm.cameras.length}</figcaption>
    </figure>
  );
}
