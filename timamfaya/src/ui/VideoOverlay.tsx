import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { fmtSeconds } from './model';
import { useOverlay } from './useOverlay';

interface Props { src: string; t0: number; t1: number; onClose: () => void }

/** The original 360° video, seeked to the damage segment [t0, t1]. */
export function VideoOverlay({ src, t0, t1, onClose }: Props) {
  const closeRef = useOverlay(onClose);
  const ref = useRef<HTMLVideoElement>(null);
  const stoppedAtEnd = useRef(false);
  const [error, setError] = useState(false);
  const start = Math.max(0, t0 - 0.5);

  const seek = () => {
    const v = ref.current;
    if (v && Math.abs(v.currentTime - start) > 0.3) v.currentTime = start;
  };
  // Pause once at the end of the segment; the mechanic can keep playing afterwards.
  const onTime = () => {
    const v = ref.current;
    if (!v || stoppedAtEnd.current) return;
    if (v.currentTime >= t1 + 0.5) { stoppedAtEnd.current = true; v.pause(); }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Vídeo del dany" onClick={onClose}>
      <div className="overlay-video" onClick={e => e.stopPropagation()}>
        {error ? (
          <p className="err">No s'ha pogut reproduir el vídeo original.</p>
        ) : (
          <video
            ref={ref}
            className="overlay-media"
            src={`${src}#t=${start},${t1 + 0.5}`}
            controls
            playsInline
            autoPlay
            muted
            preload="metadata"
            onLoadedMetadata={seek}
            onTimeUpdate={onTime}
            onError={() => setError(true)}
          />
        )}
        <p className="overlay-caption">Segment {fmtSeconds(t0)}–{fmtSeconds(t1)} s</p>
      </div>
      <button ref={closeRef} type="button" className="overlay-close" onClick={onClose} aria-label="Tanca el vídeo">
        <X size={24} aria-hidden="true" />
      </button>
    </div>
  );
}
