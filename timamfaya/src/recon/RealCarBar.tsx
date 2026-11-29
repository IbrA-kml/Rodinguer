import { AlertTriangle, Clapperboard, Loader2, Sparkles } from 'lucide-react';
import type { RealCarMode, RealCarStatus } from '@/viewer/contract';
import type { ReconStatus } from './api';
import '@/styles/recon.css';

/** Below this the front/back of the reconstruction may be swapped. */
export const SIGN_CONFIDENCE_OK = 0.6;

/** "Real" (raw reconstruction only) is still a code path in the viewer but not offered here. */
const MODES: Array<{ id: RealCarMode; label: string; title: string }> = [
  { id: 'combinat', label: 'Combinat', title: 'La reconstrucció del teu vídeo, lleugerament corregida amb el model 3D' },
  { id: 'real', label: 'Només real', title: 'La reconstrucció del teu vídeo tal qual (sense terra ni fulles)' },
  { id: 'model', label: 'Només model', title: 'Només el model 3D, pintat amb els colors del teu vídeo' },
];

export interface RealCarState {
  splat: RealCarStatus;
  bake: RealCarStatus;
  /** Clean + snap of the reconstruction onto the model ("Combinat"). */
  clean: RealCarStatus;
  /** Colour-bake progress (0–100) while painting from the video frames. */
  bakePct?: number;
  /** Clean + snap progress (0–100). */
  cleanPct?: number;
}

interface Props {
  mode: RealCarMode;
  onMode: (m: RealCarMode) => void;
  overlay: number;
  onOverlay: (v: number) => void;
  status: ReconStatus;
  state: RealCarState;
  liveHref: string;
}

/** "El teu cotxe" with the fitted car: Combinat · Només real · Només model + honest badges. */
export function RealCarBar({ mode, onMode, overlay, onOverlay, status, state, liveHref }: Props) {
  const conf = status.align?.sign_confidence ?? 0;
  const baked = state.bake === 'ready';
  const combined = mode === 'combinat';
  // The combined badge only once the cleaned reconstruction is actually on screen.
  const showingSplat = mode === 'real' || (combined && state.clean === 'ready' && state.splat === 'ready');
  const badge =
    mode === 'real'
      ? 'Reconstrucció del vídeo · danys situats amb el model ajustat'
      : showingSplat
        ? 'El teu cotxe: vídeo real + model 3D'
        : baked
          ? 'Model 3D amb els colors del teu vídeo'
          : 'Model 3D ajustat al teu cotxe';
  const busy =
    combined && state.clean === 'loading'
      ? `Netejant la reconstrucció…${state.cleanPct ? ` ${state.cleanPct} %` : ''}`
      : (combined && state.clean === 'ready' && state.splat === 'loading') || (mode === 'real' && state.splat === 'loading')
        ? 'Carregant la reconstrucció…'
        : (mode === 'model' || (combined && overlay > 0)) && state.bake === 'loading'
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
      {mode === 'combinat' && (
        <label className="realcar-slider" title="Quant tapa el model 3D la reconstrucció del vídeo">
          <span>Model per sobre</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(overlay * 100)}
            onChange={(e) => onOverlay(Number(e.target.value) / 100)}
            aria-label="Model 3D per sobre de la reconstrucció"
          />
          <output>{Math.round(overlay * 100)} %</output>
        </label>
      )}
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
      {combined && state.clean === 'error' && (
        <span className="realcar-note warn">No s'ha pogut encaixar la reconstrucció al model: es mostra només el model.</span>
      )}
      {state.splat === 'error' && (mode === 'real' || (combined && state.clean === 'ready')) && (
        <span className="realcar-note warn">No s'ha pogut carregar la reconstrucció.</span>
      )}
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
