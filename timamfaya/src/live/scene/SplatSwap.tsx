import { useCallback, useEffect, useRef, useState } from 'react';
import { SplatLayer } from './SplatLayer';

interface Props {
  /** Latest splat to show (checkpoint or final model). null = none yet. */
  url: string | null;
  /** Called each time a new splat becomes the visible one. */
  onShown?: (url: string) => void;
  onError?: (message: string) => void;
}

const OVERLAP_MS = 650;

/**
 * Shows the latest splat. A new url loads hidden while the previous one stays on screen;
 * once ready, both are drawn together for a short overlap (a soft dissolve as the new
 * gaussians settle on the old ones) and then the old viewer is disposed. At most one
 * extra viewer lives at a time.
 */
export function SplatSwap({ url, onShown, onError }: Props) {
  const [shown, setShown] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const shownRef = useRef<string | null>(null);

  useEffect(() => {
    if (url && url !== shown && url !== pending) setPending(url);
    // `shown`/`pending` intentionally omitted: only a new url starts a load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const onLoaded = useCallback((u: string) => {
    const prev = shownRef.current;
    if (prev === u) return;
    shownRef.current = u;
    setPending(p => (p === u ? null : p));
    setShown(u);
    if (prev) {
      setLeaving(prev);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setLeaving(null), OVERLAP_MS);
    }
    onShown?.(u);
  }, [onShown]);

  const onLayerError = useCallback((u: string, m: string) => {
    setPending(p => (p === u ? null : p));
    onError?.(m);
  }, [onError]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <>
      {leaving && leaving !== shown && (
        <SplatLayer key={leaving} url={leaving} visible onLoaded={noop} onError={noop} />
      )}
      {shown && <SplatLayer key={shown} url={shown} visible onLoaded={onLoaded} onError={onLayerError} />}
      {pending && pending !== shown && (
        <SplatLayer key={pending} url={pending} visible={false} onLoaded={onLoaded} onError={onLayerError} />
      )}
    </>
  );
}

const noop = () => {};
