import { Loader2 } from 'lucide-react';

export function SessionLoading() {
  return (
    <div className="session-loading" role="status" aria-live="polite">
      <Loader2 className="spin" aria-hidden />
      <span>Comprobando sesión…</span>
    </div>
  );
}
