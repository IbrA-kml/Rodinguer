import { useEffect, useState } from 'react';
import { pollVideo } from '@/ficha/api';
import { SAMPLE_FICHA } from '@/ficha/sample';
import type { DemoVideoResponse, Ficha } from '@/ficha/types';

const SESSION_RE = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$/;
const VIDEO_RE = /^video360_[A-Za-z0-9_.-]{1,71}$/;
const POLL_MS = 3000;

export interface Params {
  session: string | null;
  videoId: string | null;
  /** True when no real video was requested: show the synthetic ficha. */
  sample: boolean;
  /** Malformed link (?s / ?v present but invalid). */
  invalid: boolean;
  /** `?nou` / `?nou=1`: upload a new video. */
  upload: boolean;
  /** `?live=1` (with s & v): live reconstruction page. */
  live: boolean;
  /** `?mode=recon`: open the viewer directly on "El teu cotxe". */
  mode: 'recon' | null;
  /**
   * `?embed=1`: inside the Rodi web panel (iframe). Only the 3D stage: no damage list or
   * cards (the panel's "Daños 360°" list shows them); a tapped pin is posted to the parent.
   */
  embed: boolean;
  /**
   * `?inapp=1`: the whole viewer inside the Rodi web's 3D section (iframe, can go fullscreen).
   * Same UI as the standalone page, without the back link to /demo; talks to the parent window.
   */
  inapp: boolean;
}

export function readParams(search: string = window.location.search): Params {
  const q = new URLSearchParams(search);
  const s = q.get('s');
  const v = q.get('v');
  const session = s && SESSION_RE.test(s) ? s : null;
  const videoId = v && VIDEO_RE.test(v) ? v : null;
  const wantsSample = q.get('sample') === '1' || (!s && !v);
  const nou = q.get('nou');
  return {
    session,
    videoId,
    sample: wantsSample,
    invalid: !wantsSample && (!session || !videoId),
    upload: nou !== null && nou !== '0',
    live: q.get('live') === '1',
    mode: q.get('mode') === 'recon' ? 'recon' : null,
    embed: q.get('embed') === '1',
    inapp: q.get('inapp') === '1',
  };
}

export type FichaState =
  | { kind: 'loading' }
  | { kind: 'pending'; phase: 'queued' | 'running' }
  | { kind: 'error'; message: string; retry: boolean }
  | { kind: 'ready'; ficha: Ficha; source: 'api' | 'sample'; video: DemoVideoResponse | null };

/** Loads the ficha: sample, or polls GET /demo/video/{s}/{v} until the damage AI is done. */
export function useFicha(p: Params, attempt = 0): FichaState {
  const [state, setState] = useState<FichaState>({ kind: 'loading' });

  useEffect(() => {
    if (p.sample) {
      setState({ kind: 'ready', ficha: SAMPLE_FICHA, source: 'sample', video: null });
      return;
    }
    if (p.invalid || !p.session || !p.videoId) {
      setState({ kind: 'error', message: "L'enllaç no és vàlid: falta la sessió o el vídeo.", retry: false });
      return;
    }
    const session = p.session, videoId = p.videoId;
    const ctrl = new AbortController();
    setState({ kind: 'loading' });

    pollVideo(session, videoId, r => {
      const st = r.damage?.status;
      if (!ctrl.signal.aborted && (st === 'queued' || st === 'running')) setState({ kind: 'pending', phase: st });
    }, { intervalMs: POLL_MS, signal: ctrl.signal })
      .then(r => {
        if (ctrl.signal.aborted) return;
        const st = r.damage?.status;
        if (r.ficha && (st === 'done' || st === undefined)) {
          setState({ kind: 'ready', ficha: r.ficha, source: 'api', video: r });
          return;
        }
        const why = st === 'unavailable'
          ? "la IA de danys no està instal·lada en aquest servidor"
          : st === 'error' ? (r.damage?.error ?? 'error desconegut')
          : "no s'ha trobat la fitxa de danys";
        setState({ kind: 'error', message: `Anàlisi de danys no disponible: ${why}.`, retry: st !== 'unavailable' });
      })
      .catch(e => {
        if (ctrl.signal.aborted) return;
        const msg = e instanceof Error ? e.message : String(e);
        setState({ kind: 'error', message: `No s'ha pogut consultar l'anàlisi (${msg}).`, retry: true });
      });
    return () => ctrl.abort();
  }, [p.sample, p.invalid, p.session, p.videoId, attempt]);

  return state;
}
