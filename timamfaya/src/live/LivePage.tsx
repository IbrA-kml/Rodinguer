import { ArrowLeft, Box, Info, ScanSearch, WifiOff } from 'lucide-react';
import { useMemo } from 'react';
import { links, modelUrl, previewUrl, type LiveStatus } from './api';
import { DamageChip, QualityBadge } from './Badges';
import { fmtDuration, fmtEta, fmtK } from './format';
import { useDamageStatus, useLiveStatus, useReducedMotion, useSfm, useTicker } from './hooks';
import type { ScenePhase } from './scene/CameraRig';
import { FramesStage } from './stages/FramesStage';
import { SceneStage } from './stages/SceneStage';
import { ErrorStage, UnavailableStage, WaitingStage } from './stages/StatusStages';
import { Stepper } from './Stepper';
import { activeStep, buildSteps } from './steps';
import '@/styles/live.css';

interface Props { session: string; videoId: string }

type View =
  | { kind: 'connecting' }
  | { kind: 'waiting'; title: string; sub?: string; canStart: boolean }
  | { kind: 'frames'; mode: 'frames' | 'sfm' }
  | { kind: 'scene'; phase: ScenePhase }
  | { kind: 'error' }
  | { kind: 'unavailable' };

function pickView(st: LiveStatus | null, hasSfm: boolean): View {
  if (!st) return { kind: 'connecting' };
  const cps = st.preview?.checkpoints ?? [];
  switch (st.status) {
    case 'done': return { kind: 'scene', phase: 'done' };
    case 'error': return { kind: 'error' };
    case 'unavailable': return { kind: 'unavailable' };
    case 'none': return { kind: 'waiting', title: 'Preparant la reconstrucció…', sub: 'El vídeo ja és al servidor.', canStart: true };
    case 'queued': return {
      kind: 'waiting',
      title: 'En cua per reconstruir el teu cotxe',
      sub: st.queue_position ? `${st.queue_position} vídeo(s) davant. Començarà sol.` : 'Començarà en uns instants.',
      canStart: false,
    };
    default: break;
  }
  const stage = st.stage ?? 'starting';
  if ((stage === 'splat' || stage === 'export' || stage === 'align') && (hasSfm || cps.length)) return { kind: 'scene', phase: 'splat' };
  if (hasSfm) return { kind: 'scene', phase: cps.length ? 'splat' : 'sfm' };
  if (stage === 'sfm' || stage === 'splat' || stage === 'export' || stage === 'align') return { kind: 'frames', mode: 'sfm' };
  if (stage === 'starting' && !(st.preview?.frames?.length)) {
    return { kind: 'waiting', title: 'Obrint el vídeo…', sub: 'Ara triarem els fotogrames més nítids.', canStart: false };
  }
  return { kind: 'frames', mode: 'frames' };
}

/** Live reconstruction of one uploaded video, driven by the artifacts the backend publishes. */
export default function LivePage({ session, videoId }: Props) {
  const reduced = useReducedMotion();
  const { status: st, polledAt, netError, retry, start } = useLiveStatus(session, videoId);
  const damage = useDamageStatus(session, videoId);
  const sfm = useSfm(session, videoId, st?.preview?.sfm);
  const running = st?.status === 'running';
  const now = useTicker(running || st?.status === 'queued');

  const steps = useMemo(() => buildSteps(st), [st]);
  const view = pickView(st, !!sfm);
  const done = st?.status === 'done';
  const precalc = st?.source === 'precalculada';

  const thumbs = useMemo(
    () => (st?.preview?.frames ?? []).map(f => previewUrl(session, videoId, f)),
    [st?.preview?.frames, session, videoId],
  );
  const w = st?.frames?.width, h = st?.frames?.height;
  const aspect = w && h ? w / h : 9 / 16;
  const ringRadius = sfm?.ring_radius ?? st?.model?.ring_radius ?? 3;

  const elapsed = st?.elapsed_s != null
    ? st.elapsed_s + (running && polledAt ? Math.max(0, (now - polledAt) / 1000) : 0)
    : null;
  const progress = done ? 1 : Math.max(0, Math.min(1, st?.progress ?? 0));
  const eta = running ? fmtEta(st?.progress, st?.elapsed_s) : null;
  const idx = activeStep(st);

  const damagesHref = links.damages(session, videoId);
  const backHref = `/demo/?s=${encodeURIComponent(session)}`;
  const revealSub = [
    st?.sfm?.registered ? `${st.sfm.registered} fotogrames` : null,
    st?.model?.gaussians ? `${fmtK(st.model.gaussians)} gaussianes` : null,
    !precalc && st?.elapsed_s ? `${fmtDuration(st.elapsed_s)}` : null,
  ].filter(Boolean).join(' · ') || null;

  const headline = done
    ? 'El teu cotxe ja és en 3D'
    : st?.status === 'error' ? 'La reconstrucció s’ha aturat'
    : st?.status === 'queued' ? 'Esperant torn'
    : idx >= 0 && idx < 4 ? steps[idx].title
    : 'Reconstrucció 3D';

  return (
    <div className={`lv${done ? ' is-done' : ''}`}>
      <section className="lv-stage" aria-label="Reconstrucció en directe">
        <span className="lv-stage-bg" aria-hidden="true" />
        {view.kind === 'connecting' && <WaitingStage title="Connectant amb el servidor…" />}
        {view.kind === 'waiting' && <WaitingStage title={view.title} sub={view.sub} onStart={view.canStart ? start : undefined} />}
        {view.kind === 'frames' && (
          <FramesStage
            frames={thumbs}
            target={st?.frames?.frames ?? null}
            videoFrames={st?.frames?.video_frames ?? null}
            aspect={aspect}
            mode={view.mode}
            registered={st?.sfm?.registered ?? null}
            total={st?.sfm?.total ?? st?.frames?.frames ?? null}
            reduced={reduced}
          />
        )}
        {view.kind === 'scene' && (
          <SceneStage
            session={session}
            videoId={videoId}
            phase={view.phase}
            sfm={sfm}
            checkpoints={st?.preview?.checkpoints ?? []}
            iters={st?.iters ?? null}
            finalUrl={done ? modelUrl(session, videoId) : null}
            ringRadius={ringRadius}
            aspect={aspect}
            reduced={reduced}
            revealSub={revealSub}
          />
        )}
        {view.kind === 'error' && <ErrorStage message={st?.error} onRetry={() => void retry()} damagesHref={damagesHref} />}
        {view.kind === 'unavailable' && <UnavailableStage message={st?.error} damagesHref={damagesHref} />}

        <header className="lv-top">
          <a className="btn glass" href={backHref} aria-label="Tornar a la demo"><ArrowLeft size={20} aria-hidden="true" /></a>
          <div className="brand">
            <span className="brand-name">Timamfaya 3D</span>
            <span className="brand-sub">Reconstrucció en directe</span>
          </div>
          {running && <span className="lv-live" role="status"><i aria-hidden="true" /> EN DIRECTE</span>}
        </header>
      </section>

      <aside className="lv-panel" aria-label="Progrés">
        <div className="lv-panel-inner">
          <p className="lv-kicker">{precalc ? 'Vídeo d’exemple' : 'Del vídeo al 3D'}</p>
          <h1 className="lv-title">{headline}</h1>

          {precalc && (
            <p className="lv-note"><Info size={15} aria-hidden="true" /> Reconstrucció precalculada d’un vídeo d’exemple.</p>
          )}

          {st && st.status !== 'unavailable' && (
            <div className="lv-progress">
              <div className={`lv-bar${done ? ' is-done' : ''}${st.status === 'error' ? ' is-error' : ''}`}
                role="progressbar" aria-label="Progrés total" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                <i style={{ transform: `scaleX(${progress})` }} />
              </div>
              <div className="lv-progress-meta">
                <b>{Math.round(progress * 100)} %</b>
                {elapsed != null && !precalc && <span>{fmtDuration(elapsed)}</span>}
                {eta && <span>queden {eta}</span>}
              </div>
            </div>
          )}

          <Stepper
            steps={steps}
            extra={done ? <QualityBadge quality={st?.quality} notes={st?.notes} /> : null}
          />

          {!done && st?.quality && st.quality !== 'bona' && (
            <QualityBadge quality={st.quality} notes={st.notes} />
          )}

          {netError && (
            <p className="lv-note is-warn"><WifiOff size={15} aria-hidden="true" /> Connexió inestable, reintentant… ({netError})</p>
          )}

          <DamageChip damage={damage} href={damagesHref} />

          {done && (
            <div className="lv-actions">
              <a className="btn primary lv-cta" href={links.recon(session, videoId)}>
                <Box size={18} aria-hidden="true" /> Obre el teu cotxe en 3D
              </a>
              <a className="btn secondary" href={damagesHref}>
                <ScanSearch size={18} aria-hidden="true" /> Veure els danys
              </a>
              <a className="lv-link" href={links.upload()}>Puja un altre vídeo</a>
            </div>
          )}
          {!done && st?.status !== 'error' && (
            <a className="lv-link" href={damagesHref}>Mentrestant, veure els danys →</a>
          )}
        </div>
      </aside>
    </div>
  );
}
