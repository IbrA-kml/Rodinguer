const dateFmt = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const numberFmt = new Intl.NumberFormat('es-ES');
const relFmt = new Intl.RelativeTimeFormat('es-ES', { numeric: 'auto' });

export const formatDate = (iso: string) => dateFmt.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));
export const formatKm = (km: number) => `${numberFmt.format(km)} km`;
export const formatMm = (mm: number) => `${mm.toFixed(1).replace('.', ',')} mm`;
export const formatPercent = (ratio: number) => `${Math.round(ratio * 100)} %`;

export function formatRelative(iso: string, now = Date.now()): string {
  const diffSec = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return relFmt.format(diffSec, 'second');
  if (abs < 3600) return relFmt.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return relFmt.format(Math.round(diffSec / 3600), 'hour');
  return relFmt.format(Math.round(diffSec / 86400), 'day');
}

/** Normaliza una matrícula española: mayúsculas y un espacio entre números y letras. */
export function normalizePlate(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = clean.match(/^(\d{4})([A-Z]{3})$/);
  return m ? `${m[1]} ${m[2]}` : clean;
}

export const PLATE_PATTERN = /^(\d{4}\s?[A-Z]{3}|[A-Z]{1,2}\s?\d{4}\s?[A-Z]{0,2})$/i;

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
