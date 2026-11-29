import { Loader2 } from 'lucide-react';

export function SessionLoading() {
  return (
    <div className="session-loading" role="status" aria-live="polite">
      <Loader2 className="spin" aria-hidden />
      <span>S’està comprovant la sessió…</span>
    </div>
  );
}
