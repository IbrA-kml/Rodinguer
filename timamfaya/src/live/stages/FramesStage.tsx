import { useRef, type CSSProperties } from 'react';

interface Props {
  /** Thumbnail URLs in chronological order (grows while the backend picks frames). */
  frames: string[];
  /** Frames the backend will keep (frames.frames), when known. */
  target: number | null;
  /** Frames in the source video, when known. */
  videoFrames: number | null;
  /** Thumbnail aspect (width / height). */
  aspect: number;
  /** 'sfm': tiles light up as cameras get registered (registered/total). */
  mode: 'frames' | 'sfm';
  registered: number | null;
  total: number | null;
  reduced: boolean;
}

const STAGGER_MS = 70;
const MAX_DELAY_MS = 1100;

/**
 * a) Frame selection: a tilted mosaic where each new sharp frame pops in (staggered spring)
 * with a scanning "sharpness" sweep. During SfM, the same mosaic shows which frames have
 * already been placed in space.
 */
export function FramesStage({ frames, target, videoFrames, aspect, mode, registered, total, reduced }: Props) {
  const delays = useRef(new Map<string, number>());
  const cols = aspect < 1 ? 8 : 5;
  const tiles = frames.slice(-cols * 5);
  // Each thumbnail gets its entry delay once, the first render it appears in; a big batch
  // (page opened mid-run) is compressed so the whole wave lands within MAX_DELAY_MS.
  const fresh = tiles.filter(f => !delays.current.has(f));
  const stagger = fresh.length ? Math.min(STAGGER_MS, MAX_DELAY_MS / fresh.length) : 0;
  fresh.forEach((f, k) => delays.current.set(f, reduced ? 0 : Math.round(k * stagger)));
  const offset = frames.length - tiles.length;
  const linkedUpTo = mode === 'sfm' && registered != null && total
    ? Math.round((registered / total) * frames.length)
    : mode === 'sfm' ? 0 : -1;

  const count = frames.length;
  const empty = count === 0;

  return (
    <div className={`lv-frames is-${mode}`}>
      <div className="lv-frames-tilt">
        <div className="lv-mosaic" style={{ '--cols': cols, '--ar': aspect } as CSSProperties}>
          <div className="lv-mosaic-grid">
          {empty && Array.from({ length: cols * 3 }, (_, i) => <span key={`ph${i}`} className="lv-tile is-ghost" style={{ '--i': i } as CSSProperties} />)}
          {tiles.map((src, k) => {
            const i = offset + k;
            const linked = linkedUpTo >= 0 && i < linkedUpTo;
            return (
              <span
                key={src}
                className={`lv-tile${linked ? ' is-linked' : ''}`}
                style={{ '--d': `${delays.current.get(src) ?? 0}ms`, '--r': `${((i * 37) % 9) - 4}deg` } as CSSProperties}
              >
                <img src={src} alt="" loading="eager" decoding="async" draggable={false} />
              </span>
            );
          })}
          </div>
        </div>
        {!reduced && <span className="lv-sweep" aria-hidden="true" />}
      </div>

      <div className="lv-counter" aria-live="polite">
        {mode === 'frames' ? (
          <>
            <span className="lv-counter-big">{count}{target ? <small> / {target}</small> : null}</span>
            <span className="lv-counter-sub">
              {empty ? 'Llegint el vídeo…' : `fotogrames nítids${videoFrames ? ` triats de ${videoFrames.toLocaleString('ca')}` : ''}`}
            </span>
          </>
        ) : (
          <>
            {registered != null ? (
              <>
                <span className="lv-counter-big">{registered}{total ? <small> / {total}</small> : null}</span>
                <span className="lv-counter-sub">fotogrames situats a l’espai</span>
              </>
            ) : (
              <span className="lv-counter-sub">Buscant punts comuns entre fotogrames per situar la càmera…</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
