import { useCallback, useEffect, useState } from 'react';
import { fetchRecon, requestRecon, type ReconStatus } from './api';

const POLL_MS = 5000;

/** Reconstruction status of a real video; polls while queued/running. null session = sample (none). */
export function useRecon(session: string | null, videoId: string | null) {
  const [status, setStatus] = useState<ReconStatus | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!session || !videoId) return;
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      try {
        const st = await fetchRecon(session, videoId, ctl.signal);
        setStatus(st);
        if (st.status === 'queued' || st.status === 'running') timer = setTimeout(run, POLL_MS);
      } catch (e) {
        if (!ctl.signal.aborted) {
          setStatus({ status: 'error', error: e instanceof Error ? e.message : String(e) });
        }
      }
    };
    void run();
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [session, videoId, tick]);

  const request = useCallback(async () => {
    if (!session || !videoId) return;
    try {
      setStatus(await requestRecon(session, videoId, true));
    } catch (e) {
      setStatus({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
    setTick(t => t + 1);
  }, [session, videoId]);

  return { status, request };
}
