import { Camera, ImageOff, Video } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/format';

export interface PhotoProps {
  src?: string;
  alt: string;
  kind?: 'foto' | 'video';
  /** Texto que se muestra cuando aún no hay imagen. */
  placeholder?: string;
  ratio?: '4-3' | '16-9' | '1';
  tag?: ReactNode;
  /** Capas encima de la imagen (cajas de detección, etc.). */
  overlay?: ReactNode;
  className?: string;
}

/**
 * Muestra una fotografía o, si todavía no existe, un hueco reservado.
 * Nunca inventa imágenes: en los datos de demostración no hay fotos reales.
 */
export function Photo({ src, alt, kind = 'foto', placeholder, ratio = '4-3', tag, overlay, className }: PhotoProps) {
  const Icon = src ? Camera : kind === 'video' ? Video : placeholder ? Camera : ImageOff;
  const hasOverlay = Array.isArray(overlay) ? overlay.length > 0 : Boolean(overlay);
  return (
    <div className={cx('photo', ratio !== '4-3' && `ratio-${ratio}`, hasOverlay && !src && 'has-overlay', className)}>
      {src ? (
        kind === 'video' ? (
          <video src={src} controls aria-label={alt} />
        ) : (
          <img src={src} alt={alt} loading="lazy" />
        )
      ) : (
        <div className="photo-inner" role="img" aria-label={`${alt}: sin fotografía`}>
          <Icon aria-hidden />
          <span>{placeholder ?? 'Sin fotografía'}</span>
        </div>
      )}
      {tag && <div className="photo-tag">{tag}</div>}
      {overlay}
    </div>
  );
}
