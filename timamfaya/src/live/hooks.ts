import { useCallback, useEffect, useState } from 'react';
import { fetchVideo } from '@/ficha/api';
import type { DemoVideoResponse } from '@/ficha/types';
import { fetchLive, fetchSfm, startRecon, type LiveStatus, type SfmPreview } from './api';

const POLL_MS = 1500;
const DAMAGE_POLL_MS = 4000;
const ACTIVE = new Set(['queued', 'running', 'none']);

export function useReducedMotion(): boolean {
  const q = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(q);
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduced;
}

export interface LiveState {
  status: LiveStatus | null;
  /** performance.now() of the last successful poll (to tick the elapsed clock locally). */
  polledAt: number;
  /** Transient network error while polling (keeps the last good status). */
  netError: string | null;
  retry: () => Promise<void>;
  start: () => Promise<void>;
}

/** Polls GET /demo/recon/{s}/{v} every 1.5 s while queued/running/none. */
export function useLiveStatus(session: string, videoId: string): LiveState {
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [polledAt, setPolledAt] = useState(0);
  const [netError, setNetError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const run = async () => {
      try {
        const st = await fetchLive(session, videoId, ctl.signal);
        if (ctl.signal.aborted) return;
        failures = 0;
        setStatus(st);
        setPolledAt(performance.now());
        setNetError(null);
        if (ACTIVE.has(st.status)) timer = setTimeout(run, POLL_MS);
      } catch (e) {
        if (ctl.signal.aborted) return;
        failures += 1;
        setNetError(e instanceof Error ? e.message : String(e));
        // Keep trying with backoff: a phone on venue Wi-Fi drops requests now and then.
        timer = setTimeout(run, Math.min(10_000, POLL_MS * 2 ** Math.min(failures, 3)));
      }
    };
    void run();
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [session, videoId, tick]);

  const call = useCallback(async (force: boolean) => {
    try {
      setStatus(await startRecon(session, videoId, force));
      setNetError(null);
    } catch (e) {
      setNetError(e instanceof Error ? e.message : String(e));
    }
    setTick(t => t + 1);
  }, [session, videoId]);

  const retry = useCallback(() => call(true), [call]);
  const start = useCallback(() => call(false), [call]);
  return { status, polledAt, netError, retry, start };
}

/** sfm.json, fetched once when the status announces it. */
export function useSfm(session: string, videoId: string, rel: string | null | undefined): SfmPreview | null {
  const [sfm, setSfm] = useState<SfmPreview | null>(null);
  useEffect(() => {
    if (!rel) return;
    const ctl = new AbortController();
    fetchSfm(session, videoId, rel, ctl.signal)
      .then(j => { if (!ctl.signal.aborted) setSfm(j); })
      .catch(e => { if (!ctl.signal.aborted) console.warn('[live] sfm.json', e); });
    return () => ctl.abort();
  }, [session, videoId, rel]);
  return sfm;
}

/** Damage analysis status (runs in parallel with the reconstruction). */
export function useDamageStatus(session: string, videoId: string): DemoVideoResponse['damage'] | null {
  const [damage, setDamage] = useState<DemoVideoResponse['damage'] | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      try {
        const r = await fetchVideo(session, videoId, ctl.signal);
        if (ctl.signal.aborted) return;
        setDamage(r.damage ?? (r.ficha ? { status: 'done' } : null));
        const st = r.damage?.status;
        if (st === 'queued' || st === 'running') timer = setTimeout(run, DAMAGE_POLL_MS);
      } catch {
        if (!ctl.signal.aborted) timer = setTimeout(run, DAMAGE_POLL_MS * 2);
      }
    };
    void run();
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [session, videoId]);
  return damage;
}

/** performance.now(), refreshed once per second while `on` (drives local clocks). */
export function useTicker(on: boolean): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}
