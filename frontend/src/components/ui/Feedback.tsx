import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { cx } from '@/lib/format';

/* ---------- EmptyState ---------- */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon />
      </div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

/* ---------- Skeleton ---------- */
export function Skeleton({ width = '100%', height = 14, radius, style }: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  style?: CSSProperties;
}) {
  return <span className="skeleton" aria-hidden style={{ width, height, borderRadius: radius, ...style }} />;
}

export function SkeletonCard({ lines = 3, height }: { lines?: number; height?: number }) {
  return (
    <div className="card" aria-busy="true" aria-label="Cargando">
      <div className="card-body stack" style={{ gap: 12, minHeight: height }}>
        <Skeleton width="40%" height={16} />
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} width={`${90 - i * 12}%`} />
        ))}
      </div>
    </div>
  );
}

/* ---------- Progress ---------- */
export function ProgressBar({
  value,
  tone = 'dark',
  label,
}: {
  value: number;
  tone?: 'dark' | 'yellow' | 'success' | 'warning' | 'danger';
  label?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cx('progress', tone !== 'dark' && `tone-${tone}`)}
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <span style={{ width: `${v}%` }} />
    </div>
  );
}

/* ---------- Notice ---------- */
export function Notice({
  tone = 'yellow',
  icon: Icon = Info,
  children,
  className,
}: {
  tone?: 'yellow' | 'info' | 'neutral';
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('notice', tone !== 'yellow' && `tone-${tone}`, className)} role="note">
      <Icon aria-hidden />
      <div>{children}</div>
    </div>
  );
}

/* ---------- Toasts ---------- */
type ToastTone = 'info' | 'success' | 'danger' | 'warning';
interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}
interface ToastApi {
  show: (t: { title: string; description?: string; tone?: ToastTone }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TOAST_ICON: Record<ToastTone, LucideIcon> = {
  info: Info,
  success: CheckCircle2,
  danger: XCircle,
  warning: AlertTriangle,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const api = useMemo<ToastApi>(
    () => ({
      show: ({ title, description, tone = 'info' }) => {
        const id = ++seq.current;
        setItems((xs) => [...xs.slice(-2), { id, title, description, tone }]);
        setTimeout(() => dismiss(id), 4200);
      },
    }),
    [dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite" aria-atomic="false">
        {items.map((t) => {
          const Icon = TOAST_ICON[t.tone];
          return (
            <div key={t.id} className={cx('toast', `tone-${t.tone}`)} role="status">
              <Icon className="toast-icon" aria-hidden />
              <div className="grow">
                <div className="toast-title">{t.title}</div>
                {t.description && <div className="toast-desc">{t.description}</div>}
              </div>
              <button className="toast-close" onClick={() => dismiss(t.id)} aria-label="Cerrar aviso">
                <X />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>');
  return ctx;
}
