import type { ReconStatus } from './api';
import '@/styles/recon.css';

export type StageMode = 'generic' | 'recon';

/** "Danys" (generic car with pins) vs "El teu cotxe" (reconstructed from the video). */
export function ModeSwitch({ mode, onChange, status }: { mode: StageMode; onChange: (m: StageMode) => void; status: ReconStatus | null }) {
  const s = status?.status;
  const dot = s === 'done' ? 'ok' : s === 'queued' || s === 'running' ? 'busy' : s === 'error' ? 'bad' : '';
  return (
    <div className="mode-switch" role="group" aria-label="Vista del cotxe">
      <button type="button" aria-pressed={mode === 'generic'} onClick={() => onChange('generic')}>Danys</button>
      <button type="button" aria-pressed={mode === 'recon'} onClick={() => onChange('recon')}>
        <i className={`dot ${dot}`} aria-hidden="true" /> El teu cotxe
      </button>
    </div>
  );
}
