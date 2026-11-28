import { useState } from 'react';
import { ImageOff } from 'lucide-react';

/** Evidence crop, or a neat placeholder when there is no image (or it fails to load). */
export function Thumb({ src, alt, className = 'thumb' }: { src: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className={`${className} thumb-empty`} role="img" aria-label="Sense imatge">
        <ImageOff size={20} aria-hidden="true" />
      </span>
    );
  }
  return <img className={className} src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}
