import { AlertTriangle, CircleDot, FlaskConical, Info, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TireStatusBadge } from '@/components/domain/StatusBadges';
import { TireCard, TreadDepthBars } from '@/components/domain/TireCard';
import { PageHeader } from '@/components/layout/AppLayout';
import { Badge, Card, EmptyState, LinkButton, Notice, Photo, Select, Skeleton, SkeletonCard } from '@/components/ui';
import { TIRE_POSITION_LABEL, TIRE_POSITIONS } from '@/data/labels';
import type { Tire, TirePosition } from '@/data/types';
import { formatMm } from '@/lib/format';
import {
  formatDotWithDate,
  formatLoadIndex,
  formatLoadSpeedCompact,
  formatReviewReason,
  formatSidewallValue,
  formatSpeedCode,
  formatTireBrandModel,
  formatTreadDepth,
  formatTreadMethod,
  irregularWear,
  isMeasuredValue,
  isTireSimulated,
  LEGAL_MIN_DEPTH_MM,
  minDepth,
  NOT_MEASURED_LABEL,
  tireStatus,
} from '@/lib/tires';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

function recommendation(t: Tire): { tone: 'ok' | 'warn' | 'bad'; text: string } {
  const s = tireStatus(t);
  if (s === null) return { tone: 'warn', text: 'Profunditat del dibuix no mesurada encara.' };
  if (s === 'sustituir')
    return { tone: 'bad', text: `Por debajo del mínimo legal (${formatMm(LEGAL_MIN_DEPTH_MM)}). Sustituir antes de circular.` };
  if (s === 'atencion') return { tone: 'warn', text: 'Desgaste avanzado. Recomendar sustitución en la próxima visita.' };
  if (irregularWear(t.depth)) return { tone: 'warn', text: 'Profundidad correcta pero con desgaste irregular. Revisar alineación.' };
  return { tone: 'ok', text: 'Neumático en buen estado.' };
}

export default function Tires() {
  const [params, setParams] = useSearchParams();
  const { data, loading } = useAsync(() => repository.listInspections(), []);
  const [selected, setSelected] = useState<TirePosition>('del_izq');

  const withTires = (data ?? []).filter((i) => i.tires.length === 4);
  const ins = withTires.find((i) => i.id === params.get('inspeccion')) ?? withTires[0];

  if (loading) {
    return (
      <>
        <Skeleton width={200} height={30} />
        <div className="tires-layout" style={{ marginTop: 24 }}>
          <div className="tire-grid">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonCard key={i} lines={4} height={260} />
            ))}
          </div>
          <SkeletonCard lines={6} height={400} />
        </div>
      </>
    );
  }

  if (!ins) {
    return (
      <>
        <PageHeader title="Neumáticos" />
        <div className="card">
          <EmptyState
            icon={CircleDot}
            title="Sin mediciones"
            description="Las mediciones aparecen aquí cuando se completa el paso «Neumáticos» de una inspección."
            action={<LinkButton to="/inspecciones">Ir a inspecciones</LinkButton>}
          />
        </div>
      </>
    );
  }

  const byPos = (p: TirePosition) => ins.tires.find((t) => t.position === p)!;
  const tire = byPos(selected);
  const status = tireStatus(tire);
  const rec = recommendation(tire);
  const measuredTires = ins.tires
    .map((t) => ({ tire: t, min: minDepth(t.depth) }))
    .filter((entry): entry is { tire: Tire; min: number } => isMeasuredValue(entry.min));
  const worst = measuredTires.sort((a, b) => a.min - b.min)[0] ?? null;
  const alerts = ins.tires.filter((t) => {
    const s = tireStatus(t);
    return (s !== null && s !== 'correcto') || Boolean(t.analysis?.requiresReview);
  }).length;
  const simulatedCount = ins.tires.filter((t) => isTireSimulated(t)).length;

  return (
    <>
      <PageHeader
        title="Neumáticos"
        lead="Estado de los cuatro neumáticos: medida, índices y profundidad del dibujo por zona."
        actions={
          <Select
            aria-label="Vehículo"
            value={ins.id}
            onChange={(e) => {
              setParams({ inspeccion: e.target.value }, { replace: true });
              setSelected('del_izq');
            }}
            style={{ minWidth: 260 }}
          >
            {withTires.map((i) => (
              <option key={i.id} value={i.id}>
                {i.vehicle.plate} · {i.vehicle.brand} {i.vehicle.model}
              </option>
            ))}
          </Select>
        }
      />

      <div className="tires-summary mb-5">
        <div>
          <span className="muted">Medida</span>
          <strong className="mono">{formatSidewallValue(ins.tires[0]!.size)}</strong>
        </div>
        <div>
          <span className="muted">Carga / velocidad</span>
          <strong className="mono">{formatLoadSpeedCompact(ins.tires[0]!)}</strong>
        </div>
        <div>
          <span className="muted">Profundidad mínima</span>
          <strong className="mono">
            {worst ? (
              <>
                {formatMm(worst.min)} <span className="muted">· {TIRE_POSITION_LABEL[worst.tire.position]}</span>
              </>
            ) : (
              NOT_MEASURED_LABEL
            )}
          </strong>
        </div>
        <div>
          <span className="muted">Alertas</span>
          <strong>{alerts === 0 ? 'Ninguna' : `${alerts} neumático(s)`}</strong>
        </div>
      </div>

      {simulatedCount > 0 && (
        <Notice tone="yellow" className="mb-5" icon={FlaskConical}>
          <strong>Mode simulat (backend no disponible).</strong> {simulatedCount} pneumàtic(s) d&apos;aquesta inspecció
          contenen dades simulades de demostració.
        </Notice>
      )}

      {repository.isDemo && simulatedCount === 0 && (
        <Notice tone="neutral" className="mb-5" icon={Info}>
          Lecturas de demostración precargadas. Puedes capturar fotos reales del flanco y de moneda d&apos;1 € desde el
          paso «Neumáticos» del asistente de inspección.
        </Notice>
      )}

      <div className="tires-layout">
        <div className="tire-axle-layout">
          <div className="axle-label">Eje delantero</div>
          <div className="tire-grid">
            {TIRE_POSITIONS.slice(0, 2).map((p) => (
              <TireCard key={p} tire={byPos(p)} selected={selected === p} onSelect={() => setSelected(p)} />
            ))}
          </div>
          <div className="axle-label">Eje trasero</div>
          <div className="tire-grid">
            {TIRE_POSITIONS.slice(2).map((p) => (
              <TireCard key={p} tire={byPos(p)} selected={selected === p} onSelect={() => setSelected(p)} />
            ))}
          </div>
        </div>

        <Card
          className="tire-detail"
          title={TIRE_POSITION_LABEL[tire.position]}
          subtitle={formatTireBrandModel(tire)}
          actions={
            <div className="row wrap" style={{ gap: 6 }}>
              {isTireSimulated(tire) && (
                <Badge tone="warning" icon={<FlaskConical size={12} />}>
                  Dades simulades
                </Badge>
              )}
              {status ? <TireStatusBadge status={status} /> : <Badge tone="outline">{NOT_MEASURED_LABEL}</Badge>}
            </div>
          }
        >
          <Photo
            src={tire.photoUrl}
            alt={`Flanco del neumático ${TIRE_POSITION_LABEL[tire.position]}`}
            ratio="16-9"
            placeholder="Fotografía del flanco"
          />

          {tire.analysis?.requiresReview && (
            <div className="tire-alert is-review" style={{ marginTop: 14 }} role="alert">
              <ShieldAlert size={15} aria-hidden />
              <div>
                <strong>Requereix revisió</strong>
                {tire.analysis.reviewReasons && tire.analysis.reviewReasons.length > 0 && (
                  <ul className="tire-alert-list">
                    {tire.analysis.reviewReasons.map((r, i) => (
                      <li key={`${i}-${r}`}>{formatReviewReason(r)}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <dl className="kv" style={{ marginTop: 20 }}>
            <dt>Medida</dt>
            <dd className="mono">{formatSidewallValue(tire.size)}</dd>
            <dt>Marca</dt>
            <dd>{formatSidewallValue(tire.brand)}</dd>
            <dt>Modelo</dt>
            <dd>{formatSidewallValue(tire.model)}</dd>
            <dt>Índice de carga</dt>
            <dd className="mono">
              {formatLoadIndex(tire.loadIndex, tire.analysis?.loadIndexDual, tire.analysis?.loadKg)}
            </dd>
            <dt>Código de velocidad</dt>
            <dd className="mono">{formatSpeedCode(tire.speedCode, tire.analysis?.speedKmh)}</dd>
            <dt>DOT (semana/año)</dt>
            <dd className="mono">
              {formatDotWithDate(tire.dot, tire.analysis?.dotWeek, tire.analysis?.dotYear)}
            </dd>
            <dt>Método medición</dt>
            <dd>{formatTreadMethod(tire.depth.method)}</dd>
            <dt>Profundidad interior</dt>
            <dd className="mono">{formatTreadDepth(tire.depth.inner)}</dd>
            <dt>Profundidad central</dt>
            <dd className="mono">{formatTreadDepth(tire.depth.center)}</dd>
            <dt>Profundidad exterior</dt>
            <dd className="mono">{formatTreadDepth(tire.depth.outer)}</dd>
          </dl>
          <div style={{ marginTop: 20 }}>
            <TreadDepthBars depth={tire.depth} />
          </div>
          <div className={`tire-rec rec-${rec.tone}`}>
            {rec.tone !== 'ok' && <AlertTriangle size={16} aria-hidden />}
            {rec.text}
          </div>
        </Card>
      </div>
    </>
  );
}
