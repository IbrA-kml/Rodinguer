import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/format';

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  accent,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  hint?: ReactNode;
  /** Resalta la tarjeta con el amarillo de marca. */
  accent?: boolean;
}) {
  return (
    <div className={cx('card stat', accent && 'stat-accent')}>
      <div className="card-body">
        <div className="row-between">
          <span className="stat-label">{label}</span>
          <span className="stat-icon">
            <Icon aria-hidden />
          </span>
        </div>
        <div className="stat-value mono">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}
