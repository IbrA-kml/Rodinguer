import type { Intervention } from '@/data/types';
import { formatDate, formatKm } from '@/lib/format';

/**
 * Pegatina de servicio del parabrisas: la última intervención del historial,
 * escrita a mano como las que pegan los talleres. Si no hi ha historial, indica que falta el registre.
 */
export function ServiceSticker({ last }: { last: Intervention | undefined }) {
  return (
    <aside className="sticker" aria-label="Últim servei">
      <span className="sticker-head">Últim servei</span>
      <span className="sticker-hand">{last?.title ?? 'Sense registrar'}</span>
      {last && (
        <span className="sticker-meta num">
          {last.odometer_km != null ? `${formatKm(last.odometer_km)} · ` : ''}
          {formatDate(last.date)}
        </span>
      )}
    </aside>
  );
}
