import { AlertTriangle, Clapperboard, Loader2, Sparkles } from 'lucide-react';
import type { RealCarMode, RealCarStatus } from '@/viewer/contract';
import type { ReconStatus } from './api';
import '@/styles/recon.css';

/** Below this the front/back of the reconstruction may be swapped. */
export const SIGN_CONFIDENCE_OK = 0.6;

const MODES: Array<{ id: RealCarMode; label: string; title: string }> = [
  { id: 'net', label: 'Net', title: 'Només el model net, pintat amb els colors del vídeo' },
  { id: 'mixt', label: 'Mixt', title: 'Reconstrucció del vídeo amb el model net translúcid' },
  { id: 'real', label: 'Real', title: 'Només la reconstrucció del vídeo' },
];

export interface RealCarState {
  splat: RealCarStatus;
  bake: RealCarStatus;
  /** Colour-bake progress (0–100) while painting from the video frames. */
  bakePct?: number;
}

interface Props {
  mode: RealCarMode;
  onMode: (m: RealCarMode) => void;
  status: ReconStatus;
  state: RealCarState;
  liveHref: string;
}

/** "El teu cotxe" with the fitted generic car: Net · Mixt · Real + honest badges. */
export function RealCarBar({ mode, onMode, status, state, liveHref }: Props) {
  const conf = status.align?.sign_confidence ?? 0;
  const baked = state.bake === 'ready';
  const badge =
    mode === 'real'
      ? 'Reconstrucció del vídeo · danys situats amb el model ajustat'
      : mode === 'mixt'
        ? 'Reconstrucció del vídeo + model net ajustat'
        : baked
          ? 'Model net ajustat al teu cotxe · colors del vídeo'
          : 'Model net ajustat al teu cotxe';
  const busy =
    mode !== 'net' && state.splat === 'loading'
      ? 'Carregant la reconstrucció…'
      : mode !== 'real' && state.bake === 'loading'
        ? `Pintant el model amb el teu vídeo…${state.bakePct ? ` ${state.bakePct} %` : ''}`
        : null;
  const q = status.quality;
  return (
    <div className="realcar-bar">
      <div className="mode-switch realcar-modes" role="group" aria-label="Com es mostra el teu cotxe">
        {MODES.map((m) => (
          <button key={m.id} type="button" aria-pressed={mode === m.id} title={m.title} onClick={() => onMode(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <span className={`recon-badge ${q === 'bona' || !q ? 'q-bona' : `q-${q}`}`} role="status">
        {q && q !== 'bona' ? <AlertTriangle size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}
        {badge}
        {status.source === 'precalculada' && <em> · precalculada</em>}
      </span>
      {busy && (
        <span className="realcar-note is-progress" role="status">
          <Loader2 size={12} className="spin" aria-hidden="true" /> {busy}
        </span>
      )}
      {state.bake === 'error' && mode !== 'real' && <span className="realcar-note">No s'han pogut treure els colors del vídeo.</span>}
      {state.splat === 'error' && mode !== 'net' && <span className="realcar-note warn">No s'ha pogut carregar la reconstrucció.</span>}
      {conf < SIGN_CONFIDENCE_OK && (
        <span className="realcar-note warn">
          <AlertTriangle size={12} aria-hidden="true" /> Orientació dubtosa: pot ser que davant i darrere estiguin girats
        </span>
      )}
      {q && q !== 'bona' && (status.notes ?? []).map((n) => <span key={n} className="realcar-note">{n}</span>)}
      <a className="recon-live-link" href={liveHref}>
        <Clapperboard size={14} aria-hidden="true" /> Veure com s'ha fet
      </a>
    </div>
  );
}
