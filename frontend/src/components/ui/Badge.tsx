import type { ReactNode } from 'react';
import { cx } from '@/lib/format';

export type BadgeTone = 'neutral' | 'yellow' | 'success' | 'warning' | 'danger' | 'info' | 'dark' | 'outline';

export interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
  title?: string;
}

export function Badge({ tone = 'neutral', dot, icon, className, children, title }: BadgeProps) {
  return (
    <span className={cx('badge', tone !== 'neutral' && `badge-${tone}`, dot && 'badge-dot', className)} title={title}>
      {icon}
      {children}
    </span>
  );
}
