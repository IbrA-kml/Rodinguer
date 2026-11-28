import { AlertTriangle, Box, Check, Crosshair, Film, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StepView } from './steps';

const ICONS: Record<string, ReactNode> = {
  frames: <Film size={16} aria-hidden="true" />,
  sfm: <Crosshair size={16} aria-hidden="true" />,
  splat: <Box size={16} aria-hidden="true" />,
  done: <Sparkles size={16} aria-hidden="true" />,
};

const STATE_SR = { pending: 'pendent', active: 'en curs', done: 'fet', error: 'error' } as const;

/** The four pipeline steps, with live stats. `extra` renders under the last step (quality). */
export function Stepper({ steps, extra }: { steps: StepView[]; extra?: ReactNode }) {
  return (
    <ol className="lv-steps" aria-label="Passos de la reconstrucció">
      {steps.map((s, i) => (
        <li key={s.key} className={`lv-step is-${s.state}`} aria-current={s.state === 'active' ? 'step' : undefined}>
          <span className="lv-step-node" aria-hidden="true">
            {s.state === 'done' ? <Check size={16} strokeWidth={3} /> : s.state === 'error' ? <AlertTriangle size={15} /> : ICONS[s.key]}
          </span>
          <div className="lv-step-body">
            <span className="lv-step-title">
              <span className="lv-step-num">{i + 1}</span> {s.title}
              <span className="sr-only"> — {STATE_SR[s.state]}</span>
            </span>
            {s.stat && <span className="lv-step-stat">{s.stat}</span>}
            {s.state === 'active' && (
              <span className={`lv-step-bar${s.frac == null ? ' is-indet' : ''}`} aria-hidden="true">
                <i style={s.frac == null ? undefined : { transform: `scaleX(${Math.max(0.02, s.frac)})` }} />
              </span>
            )}
            {i === steps.length - 1 && extra}
          </div>
        </li>
      ))}
    </ol>
  );
}
