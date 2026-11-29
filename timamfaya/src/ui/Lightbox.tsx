import { X } from 'lucide-react';
import { useOverlay } from './useOverlay';

/** Full-screen image (evidence frame or crop). */
export function Lightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const closeRef = useOverlay(onClose);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Imatge d'evidència" onClick={onClose}>
      <img className="overlay-media" src={src} alt={alt} onClick={e => e.stopPropagation()} />
      <button ref={closeRef} type="button" className="overlay-close" onClick={onClose} aria-label="Tanca la imatge">
        <X size={24} aria-hidden="true" />
      </button>
    </div>
  );
}
