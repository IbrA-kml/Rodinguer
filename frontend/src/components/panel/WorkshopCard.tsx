import type { JobStatus, WorkshopJob } from '@/data/types';
import { cx, initials } from '@/lib/format';

const STATUS: [JobStatus, string][] = [
  ['en_cola', 'En cola'],
  ['en_box', 'En box'],
  ['listo', 'Listo'],
];

const timeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

/**
 * Bolsa de trabajo · Box activo, en la cabecera junto al historial:
 * quién lleva el coche, en qué box, a qué hora entró y en qué punto está.
 */
export function WorkshopCard({ job, onStatus }: { job: WorkshopJob | null; onStatus: (s: JobStatus) => void }) {
  if (!job) {
    return (
      <section className="work work-empty" aria-label="Bolsa de trabajo">
        Fuera de la bolsa de trabajo de hoy
      </section>
    );
  }
  const bay = job.bay != null ? String(job.bay).padStart(2, '0') : '—';
  return (
    <section className="work" aria-label="Bolsa de trabajo · box activo">
      <span className="avatar work-avatar" aria-hidden>
        {job.mechanic ? initials(job.mechanic) : '—'}
      </span>
      <span className="work-text">
        <strong>{job.mechanic ?? 'Sin asignar'}</strong>
        <span className="num">
          Box {bay} · <span className="work-in">entrada </span>{timeFmt.format(new Date(job.queued_at))}
        </span>
      </span>
      <div className="work-status" role="radiogroup" aria-label="Estado del trabajo">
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
