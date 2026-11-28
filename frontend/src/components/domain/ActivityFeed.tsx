import { AlertTriangle, CheckCircle2, FileText, PlusCircle, XCircle, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Activity, ActivityKind } from '@/data/types';
import { formatRelative } from '@/lib/format';

const ICON: Record<ActivityKind, LucideIcon> = {
  inspeccion_creada: PlusCircle,
  inspeccion_completada: CheckCircle2,
  danio_confirmado: CheckCircle2,
  danio_descartado: XCircle,
  neumatico_alerta: AlertTriangle,
  informe_generado: FileText,
};

export function ActivityFeed({ items }: { items: Activity[] }) {
  return (
    <ol className="activity">
      {items.map((a) => {
        const Icon = ICON[a.kind];
        const body = (
          <>
            <span className={`activity-icon kind-${a.kind}`}>
              <Icon aria-hidden />
            </span>
            <span className="grow">
              <span className="activity-msg">{a.message}</span>
              <span className="activity-time">{formatRelative(a.at)}</span>
            </span>
          </>
        );
        return (
          <li key={a.id}>
            {a.inspectionId ? (
              <Link to={`/inspecciones/${a.inspectionId}`} className="activity-item">
                {body}
              </Link>
            ) : (
              <div className="activity-item">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
