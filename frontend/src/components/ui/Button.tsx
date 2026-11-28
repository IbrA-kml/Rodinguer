import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { cx } from '@/lib/format';

export type ButtonVariant = 'primary' | 'dark' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconRight?: ReactNode;
  block?: boolean;
  /** Botón cuadrado solo con icono. Requiere aria-label. */
  iconOnly?: boolean;
}

function classes({ variant = 'primary', size = 'md', block, iconOnly }: CommonProps, extra?: string) {
  return cx('btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block', iconOnly && 'btn-icon', extra);
}

export interface ButtonProps extends CommonProps, ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
}

export function Button({
  variant,
  size,
  icon,
  iconRight,
  block,
  iconOnly,
  loading,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={classes({ variant, size, block, iconOnly }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 className="spin" aria-hidden /> : icon}
      {children}
      {!loading && iconRight}
    </button>
  );
}

export interface LinkButtonProps extends CommonProps, LinkProps {}

export function LinkButton({ variant, size, icon, iconRight, block, iconOnly, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={classes({ variant, size, block, iconOnly }, className)} {...rest}>
      {icon}
      {children}
      {iconRight}
    </Link>
  );
}
