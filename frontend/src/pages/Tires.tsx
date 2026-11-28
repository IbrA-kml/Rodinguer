import { AlertTriangle, CircleDot, Info } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TireStatusBadge } from '@/components/domain/StatusBadges';
import { TireCard, TreadDepthBars } from '@/components/domain/TireCard';
import { PageHeader } from '@/components/layout/AppLayout';
import { Card, EmptyState, LinkButton, Notice, Photo, Select, Skeleton, SkeletonCard } from '@/components/ui';
import { TIRE_POSITION_LABEL, TIRE_POSITIONS } from '@/data/labels';
import type { Tire, TirePosition } from '@/data/types';
import { formatMm } from '@/lib/format';
import { irregularWear, LEGAL_MIN_DEPTH_MM, minDepth, tireStatus } from '@/lib/tires';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

function recommendation(t: Tire): { tone: 'ok' | 'warn' | 'bad'; text: string } {
  const s = tireStatus(t);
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
  const rec = recommendation(tire);
  const worst = [...ins.tires].sort((a, b) => minDepth(a.depth) - minDepth(b.depth))[0]!;
  const alerts = ins.tires.filter((t) => tireStatus(t) !== 'correcto').length;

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
          <strong className="mono">{ins.tires[0]!.size}</strong>
        </div>
        <div>
          <span className="muted">Carga / velocidad</span>
          <strong className="mono">
            {ins.tires[0]!.loadIndex} {ins.tires[0]!.speedCode}
          </strong>
        </div>
        <div>
          <span className="muted">Profundidad mínima</span>
          <strong className="mono">
            {formatMm(minDepth(worst.depth))} <span className="muted">· {TIRE_POSITION_LABEL[worst.position]}</span>
          </strong>
        </div>
        <div>
          <span className="muted">Alertas</span>
          <strong>{alerts === 0 ? 'Ninguna' : `${alerts} neumático(s)`}</strong>
        </div>
      </div>

      {repository.isDemo && (
        <Notice tone="neutral" className="mb-5" icon={Info}>
          Lecturas de demostración. La lectura automática del flanco la hará el módulo de IA de neumáticos.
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
          subtitle={tire.brand}
          actions={<TireStatusBadge status={tireStatus(tire)} />}
        >
          <Photo alt={`Flanco del neumático ${TIRE_POSITION_LABEL[tire.position]}`} ratio="16-9" placeholder="Fotografía del flanco" />
          <dl className="kv" style={{ marginTop: 20 }}>
            <dt>Medida</dt>
            <dd className="mono">{tire.size}</dd>
            <dt>Índice de carga</dt>
            <dd className="mono">{tire.loadIndex}</dd>
            <dt>Código de velocidad</dt>
            <dd className="mono">{tire.speedCode}</dd>
            {tire.dot && (
              <>
                <dt>DOT (semana/año)</dt>
                <dd className="mono">{tire.dot}</dd>
              </>
            )}
            <dt>Profundidad interior</dt>
            <dd className="mono">{formatMm(tire.depth.inner)}</dd>
            <dt>Profundidad central</dt>
            <dd className="mono">{formatMm(tire.depth.center)}</dd>
            <dt>Profundidad exterior</dt>
            <dd className="mono">{formatMm(tire.depth.outer)}</dd>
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
