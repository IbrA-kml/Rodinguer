import type { Intervention } from '@/data/types';
import { formatDate, formatKm } from '@/lib/format';

/**
 * Pegatina de servicio del parabrisas: la última intervención del historial,
 * escrita a mano como las que pegan los talleres. Sin historial, no se muestra.
 */
export function ServiceSticker({ last }: { last: Intervention | undefined }) {
  if (!last) return null;
  return (
    <aside className="sticker" aria-label="Último servicio">
      <span className="sticker-head">Último servicio</span>
      <span className="sticker-hand">{last.title}</span>
      <span className="sticker-meta num">
        {last.odometer_km != null ? `${formatKm(last.odometer_km)} · ` : ''}
        {formatDate(last.date)}
      </span>
    </aside>
  );
}
