import type { LiveStatus } from './api';
import { fmtDuration, fmtK } from './format';

export type StepState = 'pending' | 'active' | 'done' | 'error';

export interface StepView {
  key: string;
  title: string;
  state: StepState;
  /** One-line live stat ("137/150 situats · 7,4 k punts"); null when unknown. */
  stat: string | null;
  /** 0..1 progress inside the step, when it can be measured. */
  frac: number | null;
}

/** Index of the step the pipeline is in: −1 before it starts, 4 when everything is done. */
export function activeStep(st: LiveStatus | null): number {
  if (!st) return -1;
  if (st.status === 'done') return 4;
  if (st.status !== 'running' && st.status !== 'error') return -1;
  switch (st.stage) {
    case 'frames': case 'starting': return 0;
    case 'sfm': return 1;
    case 'splat': case 'export': case 'align': return 2;
    case 'done': return 4;
    default: return 0;
  }
}

const n = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : x);

export function buildSteps(st: LiveStatus | null): StepView[] {
  const idx = activeStep(st);
  const failed = st?.status === 'error';
  const state = (i: number): StepState =>
    i < idx ? 'done' : i === idx ? (failed ? 'error' : idx === 4 ? 'done' : 'active') : idx === 4 ? 'done' : 'pending';

  const nThumbs = st?.preview?.frames?.length ?? 0;
  const picked = n(st?.frames?.frames) ?? (nThumbs || null);
  const videoFrames = n(st?.frames?.video_frames);
  const framesStat = picked != null
    ? `${idx === 0 ? nThumbs || picked : picked}${videoFrames ? ` de ${videoFrames.toLocaleString('ca')}` : ''} fotogrames`
    : null;

  const reg = n(st?.sfm?.registered);
  const tot = n(st?.sfm?.total) ?? picked;
  const pts = n(st?.sfm?.points3d);
  const sfmStat = reg != null
    ? `${reg}/${tot ?? '?'} situats${pts != null ? ` · ${fmtK(pts)} punts` : ''}`
    : null;

  const cps = st?.preview?.checkpoints ?? [];
  const last = cps.length ? cps[cps.length - 1] : null;
  const step = n(st?.step) ?? last?.step ?? null;
  const iters = n(st?.iters);
  const gauss = idx === 4 ? n(st?.model?.gaussians) ?? last?.gaussians : last?.gaussians;
  const splatStat = idx === 2 && (st?.stage === 'export' || st?.stage === 'align')
    ? (st?.stage === 'align' ? 'Encaixant el model net al teu cotxe…' : 'Desant el model…')
    : step != null || gauss != null
      ? [step != null && iters ? `pas ${step.toLocaleString('ca')}/${iters.toLocaleString('ca')}` : null,
         gauss != null ? `${fmtK(gauss)} gaussianes` : null].filter(Boolean).join(' · ') || null
      : null;

  const doneStat = idx === 4 ? (st?.source === 'precalculada' ? 'Precalculada' : `En ${fmtDuration(st?.elapsed_s)}`) : null;

  return [
    { key: 'frames', title: 'Fotogrames nítids', state: state(0), stat: framesStat,
      frac: idx === 0 && picked ? Math.min(1, nThumbs / picked) : null },
    { key: 'sfm', title: 'Situant la càmera', state: state(1), stat: sfmStat,
      frac: idx === 1 && reg != null && tot ? reg / tot : null },
    { key: 'splat', title: 'Construint el cotxe', state: state(2), stat: splatStat,
      frac: idx === 2 && step != null && iters ? step / iters : null },
    { key: 'done', title: 'Llest', state: state(3), stat: doneStat, frac: null },
  ];
}
