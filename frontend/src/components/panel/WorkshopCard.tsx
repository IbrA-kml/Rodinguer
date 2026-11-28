import type { JobStatus, WorkshopJob } from '@/data/types';
import { cx, initials } from '@/lib/format';

const STATUS: [JobStatus, string][] = [
  ['en_cola', 'En cola'],
  ['en_box', 'En box'],
  ['listo', 'Listo'],
];

const timeFmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

/** Bolsa de trabajo · Box activo: quién lleva el coche, en qué box y en qué punto está. */
export function WorkshopCard({ job, onStatus }: { job: WorkshopJob | null; onStatus: (s: JobStatus) => void }) {
  return (
    <section className="work-card" aria-labelledby="work-title">
      <h2 id="work-title">Bolsa de trabajo · Box activo</h2>
      {job ? (
        <div className="work-body">
          <dl className="work-facts">
            <div className="work-mech">
              <span className="avatar" aria-hidden>
                {job.mechanic ? initials(job.mechanic) : '—'}
              </span>
              <span>
                <dt>Mecánico</dt>
                <dd>{job.mechanic ?? 'Sin asignar'}</dd>
              </span>
            </div>
            <div>
              <dt>Box</dt>
              <dd className="work-bay num">{job.bay != null ? String(job.bay).padStart(2, '0') : '—'}</dd>
            </div>
            <div>
              <dt>Entrada</dt>
              <dd className="num">{timeFmt.format(new Date(job.queued_at))}</dd>
            </div>
          </dl>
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
        </div>
      ) : (
        <p className="empty-line">Este vehículo no está en la bolsa de trabajo de hoy.</p>
      )}
    </section>
  );
}
