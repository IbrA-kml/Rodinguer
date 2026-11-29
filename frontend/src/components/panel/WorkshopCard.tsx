import type { ActiveWorkOrderStatus, JobStatus, WorkshopJob } from '@/data/types';
import { cx, initials } from '@/lib/format';

const STATUS: [JobStatus, string][] = [
  ['en_cola', 'En cua'],
  ['en_box', 'Al box'],
  ['listo', 'Enllestit'],
];

const ORDER_STATUS: Record<ActiveWorkOrderStatus, string> = {
  scheduled: 'Programada',
  in_inspection: 'En inspecció',
  waiting_client_approval: 'Pendent d’aprovació del client',
  in_service: 'En servei',
};

const timeFmt = new Intl.DateTimeFormat('ca-ES', { hour: '2-digit', minute: '2-digit' });

/**
 * Bolsa de trabajo · Box activo, en la cabecera junto al historial:
 * quién lleva el coche, en qué box, a qué hora entró y en qué punto está.
 */
export function WorkshopCard({ job, onStatus }: { job: WorkshopJob | null; onStatus: (s: JobStatus) => void }) {
  if (!job) {
    return (
      <section className="work work-empty" aria-label="Feina del taller">
        Box · estat sense registrar
      </section>
    );
  }
  if (job.status in ORDER_STATUS) {
    return (
      <section className="work" aria-label="Estat del box">
        <span className="work-text">
          <strong>{job.mechanic ?? 'Sense assignar'}</strong>
          <span>{ORDER_STATUS[job.status as ActiveWorkOrderStatus]}</span>
        </span>
      </section>
    );
  }
  const bay = job.bay != null ? String(job.bay).padStart(2, '0') : '—';
  return (
    <section className="work" aria-label="Feina del taller · box actiu">
      <span className="avatar work-avatar" aria-hidden>
        {job.mechanic ? initials(job.mechanic) : '—'}
      </span>
      <span className="work-text">
        <strong>{job.mechanic ?? 'Sense assignar'}</strong>
        <span className="num">
          Box {bay} · <span className="work-in">entrada </span>{timeFmt.format(new Date(job.queued_at))}
        </span>
      </span>
      <div className="work-status" role="radiogroup" aria-label="Estat de la feina">
        {STATUS.map(([s, label]) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={job.status === s}
            className={cx('work-status-opt', `is-${s}`)}
            onClick={() => onStatus(s)}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
