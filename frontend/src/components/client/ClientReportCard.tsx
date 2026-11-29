import { CircleCheck, FileDown, Hourglass } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '@/auth/AuthContext';
import { SolanaSeal } from '@/components/panel/SolanaSeal';
import type { Ficha, TireAnalysis, TirePosition } from '@/data/types';
import { cx } from '@/lib/format';
import { HEALTH_LABEL, POSITIONS, POSITION_LABEL, formatDepth, lifeRatio, minDepth, tireHealth } from '@/lib/tires';
import { reportUrl } from '@/services/rodiApi';

interface ApprovedReport {
  session_id: string;
  license_plate: string | null;
  approved_at: string;
  approved_by_name: string | null;
  approved_report: {
    tires: Record<TirePosition, TireAnalysis>;
    ficha: Ficha | null;
    vehicle?: { plate: string; make: string; model: string; odometer_km: number | null };
    pdf?: { accepted: number[]; video: string | null };
  };
}

const SEV = { alta: 'Alta', media: 'Mitjana', baja: 'Baixa' } as const;

/**
 * Informe del taller para el cliente. Solo existe cuando el mecánico ha dado el OK
 * (GET /api/inspections/client/reports devuelve únicamente inspecciones aprobadas).
 */
export function ClientReportCard({ plate }: { plate: string }) {
  const { apiFetch, user } = useAuth();
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; report: ApprovedReport | null }>({
    kind: 'loading',
  });

  useEffect(() => {
    let alive = true;
    apiFetch('/api/inspections/client/reports')
      .then((r) => (r.ok ? (r.json() as Promise<{ reports: ApprovedReport[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((b) => alive && setState({ kind: 'ok', report: b.reports.find((x) => x.license_plate === plate) ?? null }))
      .catch(() => alive && setState({ kind: 'error' }));
    return () => {
      alive = false;
    };
  }, [apiFetch, plate]);

  if (state.kind === 'loading') return <section className="cl-card cl-skeleton" aria-hidden />;
  if (state.kind === 'error') return null;
  const rep = state.report;

  if (!rep)
    return (
      <section className="cl-card cl-report is-pending" aria-labelledby="cl-report-title">
        <h2 id="cl-report-title">Informe del taller</h2>
        <p className="cl-report-empty">
          <Hourglass aria-hidden /> L’informe apareixerà aquí quan el mecànic revisi i aprovi la inspecció.
        </p>
      </section>
    );

  const tires = rep.approved_report.tires;
  const danos = rep.approved_report.ficha?.danos ?? [];
  const date = new Date(rep.approved_at).toLocaleDateString('ca-ES', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <section className="cl-card cl-report" aria-labelledby="cl-report-title">
      <div className="cl-report-head">
        <h2 id="cl-report-title">Informe del taller</h2>
        <span className="cl-report-ok">
          <CircleCheck aria-hidden /> Revisat{rep.approved_by_name ? ` por ${rep.approved_by_name}` : ''} · {date}
        </span>
      </div>

      <h3>Pneumàtics</h3>
      <ul className="cl-report-tires">
        {POSITIONS.map((p) => {
          const t = tires[p];
          if (!t) return null;
          const h = tireHealth(t.tread_depth);
          const min = minDepth(t.tread_depth);
          const life = lifeRatio(t.tread_depth);
          return (
            <li key={p} className={cx(`is-${h}`)}>
              <span className="cl-report-pos">{POSITION_LABEL[p]}</span>
              <span className="num">{t.sidewall?.size_text ?? '—'}</span>
              <span className="num">
                {min == null ? 'Sense mesurar' : `${formatDepth(min)} mm · ${Math.round((life ?? 0) * 100)} % fins al límit legal`}
              </span>
              <span className={cx('badge', `is-${h}`)}>{HEALTH_LABEL[h]}</span>
            </li>
          );
        })}
      </ul>

      <h3>Carrosseria</h3>
      {danos.length ? (
        <ul className="cl-report-danos">
          {danos.map((d) => (
            <li key={d.id}>
              <span className={cx('pill', `sev-${d.severidad}`)}>{SEV[d.severidad]}</span>
              <span>{d.descripcion}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cl-report-empty">Cap dany a la carrosseria.</p>
      )}

      <div className="cl-report-actions">
        <a
          className="btn btn-dark btn-md"
          href={reportUrl(rep.session_id, {
            accepted: rep.approved_report.pdf?.accepted ?? danos.map((d) => d.id),
            confirmed: true,
            video: rep.approved_report.pdf?.video ?? null,
            plate: rep.approved_report.vehicle?.plate ?? plate,
            vehicle: [rep.approved_report.vehicle?.make, rep.approved_report.vehicle?.model].filter(Boolean).join(' ') || null,
            km: rep.approved_report.vehicle?.odometer_km ?? null,
            client: user?.name ?? null,
          })}
          target="_blank"
          rel="noreferrer"
        >
          <FileDown aria-hidden /> Baixa l’informe (PDF)
        </a>
        <SolanaSeal key={rep.session_id} session={rep.session_id} />
      </div>
    </section>
  );
}
