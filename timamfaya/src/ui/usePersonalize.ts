import { useCallback, useEffect, useState } from 'react';
import { paintColorFromImages, paintName } from '@/personalize/color';
import { BODY_PRESETS } from '@/personalize/body';
import type { BodyType } from '@/viewer/contract';
import { isTemplateId } from '@/viewer/templates';

export type PaintChoice = 'auto' | string;

export interface Swatch { hex: string; name: string }

/** Manual overrides offered to the mechanic. */
export const SWATCHES: Swatch[] = [
  { hex: '#eeeeea', name: 'Blanc' },
  { hex: '#16181b', name: 'Negre' },
  { hex: '#b8bcc2', name: 'Gris plata' },
  { hex: '#4a4f56', name: 'Gris fosc' },
  { hex: '#a5191d', name: 'Vermell' },
  { hex: '#1f3f7a', name: 'Blau' },
  { hex: '#2f5c3c', name: 'Verd' },
  { hex: '#cbb894', name: 'Beix' },
];

/** `model`: template id chosen in the viewer, overriding the one picked on upload. */
interface Stored { body?: BodyType; paint?: PaintChoice; model?: string }

const HEX_RE = /^#[0-9a-f]{6}$/i;

function load(key: string): Stored {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const o = JSON.parse(raw) as Stored;
    return {
      body: o.body && o.body in BODY_PRESETS ? o.body : undefined,
      paint: o.paint === 'auto' || (typeof o.paint === 'string' && HEX_RE.test(o.paint)) ? o.paint : undefined,
      model: isTemplateId(o.model) ? o.model : undefined,
    };
  } catch {
    return {};
  }
}

function save(key: string, v: Stored) {
  try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode / quota: ignore */ }
}

export interface Prefs { body: BodyType; paint: PaintChoice; model?: string }

/** Body type + paint + template override, persisted per video in localStorage. */
export function usePrefs(storageKey: string, defaultBody: BodyType) {
  const [state, setState] = useState<Prefs>(() => {
    const s = load(storageKey);
    return { body: s.body ?? defaultBody, paint: s.paint ?? 'auto', model: s.model };
  });
  const update = useCallback((patch: Partial<Prefs>) => {
    setState(prev => {
      const next = { ...prev, ...patch };
      save(storageKey, next);
      return next;
    });
  }, [storageKey]);
  return [state, update] as const;
}

export interface Detected { hex: string; name: string; confidence: number }

/** Dominant paint colour from the evidence crops (real API data only). */
export function usePaintDetection(urls: string[] | null) {
  const [detected, setDetected] = useState<Detected | null>(null);
  const [busy, setBusy] = useState(false);
  const key = urls ? urls.join('|') : '';

  useEffect(() => {
    if (!urls || urls.length === 0) { setDetected(null); return; }
    let alive = true;
    setBusy(true);
    paintColorFromImages(urls)
      .then(r => {
        if (!alive) return;
        if (!r) { setDetected(null); return; }
        let name = r.hex;
        try { name = paintName(r.hex); } catch { /* keep hex */ }
        setDetected({ hex: r.hex, name, confidence: r.confidence });
      })
      .catch(() => { if (alive) setDetected(null); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { detected, busy };
}
