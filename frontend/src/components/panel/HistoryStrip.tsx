import type { Intervention } from '@/data/types';
import { formatDate, formatKm } from '@/lib/format';

export function HistoryStrip({ items }: { items: Intervention[] }) {
  if (items.length === 0) return <p className="empty-line">Sin revisiones anteriores.</p>;
  return (
    <ol className="history" aria-label="Revisiones anteriores">
      {items.map((h) => (
        <li key={h.id} className="history-card">
          <span className="history-date num">{formatDate(h.date)}</span>
          <span className="history-title">{h.title}</span>
          <span className="history-meta num">
            {h.odometer_km != null ? formatKm(h.odometer_km) : '—'} · {h.workshop}
          </span>
        </li>
      ))}
    </ol>
  );
}
