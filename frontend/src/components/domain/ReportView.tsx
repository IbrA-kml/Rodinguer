import { AlertTriangle, CheckCircle2, CircleDot, FlaskConical, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  DAMAGE_TYPE_LABEL,
  INSPECTION_TYPE_LABEL,
  TIRE_POSITION_LABEL,
  VEHICLE_PART_LABEL,
} from '@/data/labels';
import type { Inspection } from '@/data/types';
import { formatDate, formatDateTime, formatKm } from '@/lib/format';
import {
  formatLoadSpeedCompact,
  formatSidewallValue,
  formatTireBrandModel,
  formatTreadDepth,
  formatTreadMethod,
  isMeasuredValue,
  isTireSimulated,
  minDepth,
  NOT_MEASURED_LABEL,
  tireStatus,
} from '@/lib/tires';
import { Badge } from '../ui';
import { Logo } from '../layout/Logo';
import { InspectionStatusBadge, ReviewBadge, SeverityBadge, SourceBadge, TireStatusBadge } from './StatusBadges';

/**
 * Informe de inspección. Se usa en pantalla y al imprimir / guardar como PDF
 * (ver styles/print.css).
 */
export function ReportView({ inspection: ins, isDemo }: { inspection: Inspection; isDemo?: boolean }) {
  const reported = ins.damages.filter((d) => d.status !== 'descartada');
  const discarded = ins.damages.length - reported.length;
  const pending = ins.damages.filter((d) => d.status === 'pendiente').length;
  const tiresToReplace = ins.tires.filter((t) => tireStatus(t) === 'sustituir').length;
  const tiresWarn = ins.tires.filter((t) => tireStatus(t) === 'atencion').length;
  const tiresCorrect = ins.tires.filter((t) => tireStatus(t) === 'correcto').length;
  const simulatedTires = ins.tires.filter((t) => isTireSimulated(t)).length;
  const reviewTires = ins.tires.filter((t) => t.analysis?.requiresReview).length;
  const v = ins.vehicle;

  return (
    <article className="report" aria-label={`Informe ${ins.code}`}>
      {(isDemo || simulatedTires > 0) && (
        <div className="report-demo">
          {simulatedTires > 0
            ? `Mode simulat (backend no disponible): ${simulatedTires} pneumàtic(s) contenen dades simulades de demostració.`
            : 'Documento generado con datos de demostración. No tiene validez.'}
        </div>
      )}

      <header className="report-head">
        <Logo light />
        <div className="report-id">
          <span className="muted">Informe de inspección</span>
          <strong className="mono">{ins.code}</strong>
          <span className="muted">{formatDateTime(ins.updatedAt)}</span>
        </div>
      </header>

      <section className="report-section report-grid">
        <div>
          <h3 className="report-h">Vehículo</h3>
          <dl className="kv">
            <dt>Matrícula</dt>
            <dd>
              <span className="plate">{v.plate}</span>
            </dd>
            <dt>Marca y modelo</dt>
            <dd>
              {v.brand} {v.model}
            </dd>
            {v.year && (
              <>
                <dt>Año</dt>
                <dd>{v.year}</dd>
              </>
            )}
            <dt>Kilometraje</dt>
            <dd className="mono">{formatKm(v.mileage)}</dd>
            {v.color && (
              <>
                <dt>Color</dt>
                <dd>{v.color}</dd>
              </>
            )}
          </dl>
        </div>
        <div>
          <h3 className="report-h">Inspección</h3>
          <dl className="kv">
            <dt>Tipo</dt>
            <dd>{INSPECTION_TYPE_LABEL[ins.type]}</dd>
            <dt>Estado</dt>
            <dd>
              <InspectionStatusBadge status={ins.status} />
            </dd>
            <dt>Cliente</dt>
            <dd>{v.client.name}</dd>
            <dt>Técnico</dt>
            <dd>{ins.technician}</dd>
            <dt>Fecha</dt>
            <dd>{formatDate(ins.createdAt)}</dd>
          </dl>
        </div>
      </section>

      <section className="report-section report-summary">
        <div className="report-kpi">
          <span className={reported.length ? 'kpi-icon warn' : 'kpi-icon ok'}>
            {reported.length ? <AlertTriangle /> : <CheckCircle2 />}
          </span>
          <div>
            <strong className="mono">{reported.length}</strong>
            <span>Daños registrados</span>
          </div>
        </div>
        <div className="report-kpi">
          <span className={tiresToReplace ? 'kpi-icon bad' : tiresWarn || reviewTires ? 'kpi-icon warn' : 'kpi-icon ok'}>
            <CircleDot />
          </span>
          <div>
            <strong className="mono">
              {ins.tires.length ? `${tiresCorrect}/${ins.tires.length}` : '—'}
            </strong>
            <span>Neumáticos correctos</span>
          </div>
        </div>
        <div className="report-kpi">
          <span className={ins.status === 'completada' ? 'kpi-icon ok' : 'kpi-icon warn'}>
            <ShieldCheck />
          </span>
          <div>
            <strong>{ins.validatedBy ?? 'Pendiente'}</strong>
            <span>Validación</span>
          </div>
        </div>
      </section>

      <section className="report-section">
        <h3 className="report-h">
          Daños {discarded > 0 && <span className="muted">· {discarded} detección(es) descartada(s) no incluida(s)</span>}
        </h3>
        {reported.length === 0 ? (
          <p className="muted">No se han registrado daños en la carrocería.</p>
        ) : (
          <table className="table report-table">
            <thead>
              <tr>
                <th>Pieza</th>
                <th>Tipo</th>
                <th>Gravedad</th>
                <th>Origen</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {reported.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{VEHICLE_PART_LABEL[d.part]}</strong>
                    {d.notes && <div className="muted" style={{ fontSize: 12 }}>{d.notes}</div>}
                  </td>
                  <td>{DAMAGE_TYPE_LABEL[d.type]}</td>
                  <td>
                    <SeverityBadge severity={d.severity} />
                  </td>
                  <td>
                    <SourceBadge source={d.source} confidence={d.confidence} />
                  </td>
                  <td>
                    <ReviewBadge status={d.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {pending > 0 && (
          <p className="report-warn">
            <AlertTriangle size={14} aria-hidden /> {pending} daño(s) pendiente(s) de validación humana.
          </p>
        )}
      </section>

      <section className="report-section">
        <h3 className="report-h">
          Neumáticos
          {simulatedTires > 0 && <span className="muted"> · Inclou {simulatedTires} pneumàtic(s) simulats</span>}
        </h3>
        {ins.tires.length === 0 ? (
          <p className="muted">Sin datos de neumáticos.</p>
        ) : (
          <>
            <table className="table report-table">
              <thead>
                <tr>
                  <th>Posición</th>
                  <th>Medida</th>
                  <th>Carga / Vel.</th>
                  <th className="align-right">Int.</th>
                  <th className="align-right">Cen.</th>
                  <th className="align-right">Ext.</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {ins.tires.map((t) => {
                  const status = tireStatus(t);
                  const min = minDepth(t.depth);
                  return (
                    <tr key={t.position}>
                      <td>
                        <strong>{TIRE_POSITION_LABEL[t.position]}</strong>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {formatTireBrandModel(t)}
                        </div>
                        <div className="row wrap" style={{ gap: 4, marginTop: 4 }}>
                          {isTireSimulated(t) && (
                            <Badge tone="warning" icon={<FlaskConical size={11} />}>
                              Dades simulades
                            </Badge>
                          )}
                          {t.analysis?.requiresReview && (
                            <Badge tone="danger" icon={<ShieldAlert size={11} />}>
                              Requereix revisió
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="mono">{formatSidewallValue(t.size)}</td>
                      <td className="mono">{formatLoadSpeedCompact(t)}</td>
                      <td className="align-right mono">{formatTreadDepth(t.depth.inner)}</td>
                      <td className="align-right mono">{formatTreadDepth(t.depth.center)}</td>
                      <td className="align-right mono">{formatTreadDepth(t.depth.outer)}</td>
                      <td>
                        {status ? (
                          <TireStatusBadge status={status} />
                        ) : (
                          <Badge tone="outline">{NOT_MEASURED_LABEL}</Badge>
                        )}
                        <div className="subtle" style={{ fontSize: 11 }}>
                          {isMeasuredValue(min) ? `mín. ${formatTreadDepth(min)}` : formatTreadMethod(t.depth.method)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {reviewTires > 0 && (
              <p className="report-warn">
                <ShieldAlert size={14} aria-hidden /> {reviewTires} pneumàtic(s) marcats amb revisió pendent (requires_review).
              </p>
            )}
          </>
        )}
      </section>

      {ins.notes && (
        <section className="report-section">
          <h3 className="report-h">Observaciones</h3>
          <p>{ins.notes}</p>
        </section>
      )}

      <footer className="report-section report-sign">
        <div>
          <span className="muted">Firma del técnico</span>
          <div className="sign-line">{ins.validatedBy ?? ''}</div>
        </div>
        <div>
          <span className="muted">Conformidad del cliente</span>
          <div className="sign-line" />
        </div>
      </footer>
    </article>
  );
}
