import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type Ref } from 'react';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Short text next to the grip (e.g. "3 danys"). */
  peek: ReactNode;
  children: ReactNode;
  bodyRef?: Ref<HTMLDivElement>;
}

const DRAG_THRESHOLD = 56;

/**
 * Portrait: bottom sheet under the 3D viewer, expandable by dragging or tapping the grip.
 * Landscape / ≥ 900 px: CSS turns it into a static side panel (grip hidden).
 */
export function Sheet({ open, onOpenChange, peek, children, bodyRef }: Props) {
  const drag = useRef<{ y0: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [dy, setDy] = useState<number | null>(null);

  const onDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { y0: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    let delta = e.clientY - d.y0;
    if (Math.abs(delta) > 6) d.moved = true;
    if (!d.moved) return;
    // Only allow dragging in the direction that changes state (with a little rubber band).
    delta = open ? Math.max(delta, -12) : Math.min(delta, 12);
    setDy(delta);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      suppressClick.current = true;
      const delta = dy ?? 0;
      if (open && delta > DRAG_THRESHOLD) onOpenChange(false);
      else if (!open && delta < -DRAG_THRESHOLD) onOpenChange(true);
    }
    setDy(null);
  };
  const onClick = () => {
    if (suppressClick.current) { suppressClick.current = false; return; }
    onOpenChange(!open);
  };

  const style = dy !== null ? ({ '--drag': `${dy}px` } as CSSProperties) : undefined;
  return (
    <section
      className={`sheet${open ? ' open' : ''}${dy !== null ? ' dragging' : ''}`}
      style={style}
      aria-label="Danys detectats"
    >
      <button
        type="button"
        className="sheet-grip"
        aria-expanded={open}
        aria-label={open ? 'Plega el panell' : 'Desplega el panell'}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={onClick}
      >
        <span className="grip-bar" aria-hidden="true" />
        <span className="grip-peek">{peek}</span>
      </button>
      <div className="sheet-body" ref={bodyRef}>{children}</div>
    </section>
  );
}
