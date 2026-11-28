import { History } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { Intervention } from '@/data/types';
import { HistoryStrip } from './HistoryStrip';

/** Acceso rápido a las revisiones anteriores del vehículo (desplegable en la cabecera). */
export function HistoryMenu({ items, plate }: { items: Intervention[]; plate: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [plate]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="history-menu" ref={ref}>
      <button
        type="button"
        className="history-trigger"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <History aria-hidden />
        <span className="history-trigger-text">Historial</span>
        <span className="history-count num">{items.length}</span>
      </button>
      {open && (
        <div className="history-pop" id={id}>
          <p className="history-pop-title">Revisiones anteriores · {plate}</p>
          <HistoryStrip items={items} />
        </div>
      )}
    </div>
  );
}
