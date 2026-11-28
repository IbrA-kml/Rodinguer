import { Check, Search } from 'lucide-react';
import { forwardRef, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cx } from '@/lib/format';

/* ---------- Segmented control / pill tabs ---------- */
export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
}

export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={cx('segmented', className)} role="tablist" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} role="tab" aria-selected={value === it.id} onClick={() => onChange(it.id)}>
          {it.icon}
          {it.label}
          {it.count !== undefined && <span className="count">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------- Underline tabs ---------- */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} role="tab" aria-selected={value === it.id} onClick={() => onChange(it.id)}>
          {it.label}
          {it.count !== undefined && <span className="subtle"> · {it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------- Stepper ---------- */
export function Stepper({
  steps,
  current,
  completedUntil,
  onStepClick,
}: {
  steps: string[];
  current: number;
  /** Último paso al que se puede saltar (pasos ya visitados). */
  completedUntil: number;
  onStepClick?: (index: number) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);

  // En pantallas estrechas el stepper se desplaza: mantener visible el paso actual.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.children[current] as HTMLElement | undefined;
    if (!list || !item || list.scrollWidth <= list.clientWidth) return;
    const delta = item.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollTo({ left: list.scrollLeft + delta - 16 });
  }, [current]);

  return (
    <ol className="stepper" aria-label="Pasos de la inspección" ref={listRef}>
      {steps.map((label, i) => {
        const state = i === current ? 'current' : i < current || i <= completedUntil ? 'done' : 'todo';
        const reachable = i <= completedUntil && i !== current;
        return (
          <li key={label}>
            <button
              className="step"
              data-state={state}
              disabled={!reachable || !onStepClick}
              onClick={() => onStepClick?.(i)}
              aria-current={i === current ? 'step' : undefined}
            >
              <span className="step-bar" />
              <span className="step-meta">
                <span className="step-num">{state === 'done' ? <Check /> : i + 1}</span>
                <span className="step-label">{label}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- Search ---------- */
export const SearchInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { shortcut?: string }
>(function SearchInput({ shortcut, className, ...rest }, ref) {
  return (
    <div className={cx('search', className)}>
      <Search aria-hidden />
      <input ref={ref} type="search" className="input" {...rest} />
      {shortcut && <kbd aria-hidden>{shortcut}</kbd>}
    </div>
  );
});

/* ---------- Dropdown ---------- */
export interface MenuItem {
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  selected?: boolean;
}

export function Dropdown({
  trigger,
  items,
  header,
  children,
  align = 'right',
  width,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items?: MenuItem[];
  header?: ReactNode;
  /** Contenido libre en lugar de items. Recibe close(). */
  children?: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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

  const close = () => setOpen(false);

  return (
    <div className="dropdown" ref={ref}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div className={cx('dropdown-menu', align === 'left' && 'left')} role="menu" style={{ width }}>
          {header && <div className="dropdown-head">{header}</div>}
          {children?.(close)}
          {items?.map((it, i) =>
            it.label === '-' ? (
              <div key={i} className="dropdown-sep" />
            ) : (
              <button
                key={i}
                role="menuitem"
                className={cx('dropdown-item', it.danger && 'danger')}
                onClick={() => {
                  close();
                  it.onSelect();
                }}
              >
                {it.icon}
                <span className="grow">{it.label}</span>
                {it.selected && <Check />}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
