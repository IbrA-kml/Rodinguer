/** Small formatting helpers for the live page (Catalan). */

export function fmtDuration(s?: number | null): string {
  if (s == null || !Number.isFinite(s)) return '—';
  const t = Math.max(0, Math.round(s));
  if (t < 60) return `${t} s`;
  const m = Math.floor(t / 60);
  const r = t % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

export function fmtK(n?: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} M`;
  if (n >= 10_000) return `${Math.round(n / 1000)} k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace('.', ',')} k`;
  return String(Math.round(n));
}

export const fmtMB = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0).replace('.', ',')} MB`;

/**
 * Rough remaining time: linear extrapolation of elapsed vs progress. Hidden until there is
 * enough signal (early stages are not representative). Rounded to keep it honest.
 */
export function fmtEta(progress?: number, elapsed?: number): string | null {
  if (progress == null || elapsed == null || progress < 0.06 || progress >= 1) return null;
  const rest = (elapsed * (1 - progress)) / progress;
  if (!Number.isFinite(rest)) return null;
  if (rest < 45) return 'menys d’1 min';
  const m = Math.round(rest / 60);
  return `~${m} min`;
}
