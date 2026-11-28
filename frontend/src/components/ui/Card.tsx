import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '@/lib/format';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  /** Sin padding en el cuerpo (tablas, listas a sangre). */
  flush?: boolean;
  interactive?: boolean;
  selected?: boolean;
}

export function Card({
  title,
  subtitle,
  actions,
  footer,
  flush,
  interactive,
  selected,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <section
      className={cx('card', interactive && 'card-interactive', selected && 'card-selected', className)}
      {...rest}
    >
      {(title || actions) && (
        <header className="card-header">
          <div className="grow">
            {title && <h2>{title}</h2>}
            {subtitle && <div className="card-sub">{subtitle}</div>}
          </div>
          {actions}
        </header>
      )}
      <div className={cx('card-body', flush && 'flush')}>{children}</div>
      {footer && <footer className="card-footer">{footer}</footer>}
    </section>
  );
}
