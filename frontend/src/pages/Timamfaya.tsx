import { Box, FlaskConical, ListChecks, MapPin, Maximize2, Minimize2, ScanSearch, ShieldCheck, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DamageCard } from '@/components/domain/DamageCard';
import { InspectionStatusBadge, ReviewBadge, SeverityBadge, SourceBadge } from '@/components/domain/StatusBadges';
import { PageHeader } from '@/components/layout/AppLayout';
import { Badge, Button, EmptyState, LinkButton, Photo, Segmented, Select, Skeleton } from '@/components/ui';
import { DAMAGE_TYPE_LABEL, REVIEW_STATUS_LABEL, SEVERITY_LABEL, VEHICLE_PART_LABEL } from '@/data/labels';
import type { Damage, DamageReviewStatus, DamageType, Inspection, Severity, VehiclePart } from '@/data/types';
import { cx, formatDateTime } from '@/lib/format';
import { damagesToMarkers } from '@/features/timamfaya/markers';
import { VEHICLE_MODEL } from '@/features/timamfaya/modelConfig';
import { VehicleViewer } from '@/features/timamfaya/VehicleViewer';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

type MobileTab = 'danos' | 'detalle';
const SEVERITIES: Severity[] = ['leve', 'moderada', 'grave'];
const SEVERITY_RANK: Record<Severity, number> = { leve: 0, moderada: 1, grave: 2 };

export default function Timamfaya() {
  const [params, setParams] = useSearchParams();
  const { data, loading } = useAsync(() => repository.listInspections(), []);
  const [selectedId, setSelectedId] = useState<string | null>(params.get('danio'));
  const [part, setPart] = useState<VehiclePart | null>(null);
  const [severities, setSeverities] = useState<Set<Severity>>(new Set());
  const [type, setType] = useState<DamageType | ''>('');
  const [status, setStatus] = useState<DamageReviewStatus | ''>('');
  const [maximized, setMaximized] = useState(false);
  const [tab, setTab] = useState<MobileTab>(params.get('danio') ? 'detalle' : 'danos');

  const list = (data ?? []).filter((i) => i.damages.length > 0);
  const ins = list.find((i) => i.id === params.get('inspeccion')) ?? list[0];
  const damages = ins?.damages ?? [];

  const filtered = useMemo(
    () =>
      damages.filter(
        (d) =>
          (!part || d.part === part) &&
          (severities.size === 0 || severities.has(d.severity)) &&
          (!type || d.type === type) &&
          (!status || d.status === status),
      ),
    [damages, part, severities, type, status],
  );

  if (loading) {
    return (
      <div className="tmf-loading">
        <Skeleton height={72} radius={16} />
        <Skeleton height={560} radius={16} />
      </div>
    );
  }

  if (!ins) {
    return (
      <>
        <PageHeader title="Timamfaya" />
        <div className="card">
          <EmptyState icon={Box} title="Sin daños que mostrar" description="El visor muestra los daños de una inspección." />
        </div>
      </>
    );
  }

  const selected = damages.find((d) => d.id === selectedId) ?? null;
  const markers = damagesToMarkers(filtered);
  const filtersActive = !!part || severities.size > 0 || !!type || !!status;

  const selectDamage = (id: string | null) => {
    setSelectedId(id);
    if (id) setTab('detalle');
  };
  const selectPart = (p: VehiclePart | null) => {
    setPart(p);
    if (selected && p && selected.part !== p) setSelectedId(null);
  };
  const clearFilters = () => {
    setPart(null);
    setSeverities(new Set());
    setType('');
    setStatus('');
  };
  const changeInspection = (id: string) => {
    setParams({ inspeccion: id }, { replace: true });
    setSelectedId(null);
    clearFilters();
  };

  return (
    <div className={cx('tmf', maximized && 'is-maximized')} data-tab={tab}>
      <PageHeader
        title={
          <span className="row" style={{ gap: 10 }}>
            Timamfaya <span className="badge badge-outline">Inspección 3D</span>
          </span>
        }
        lead="Localiza sobre el vehículo los daños detectados por Rodi AI y revisa cada pieza."
        actions={
          <Select aria-label="Inspección" value={ins.id} onChange={(e) => changeInspection(e.target.value)} style={{ minWidth: 260 }}>
            {list.map((i) => (
              <option key={i.id} value={i.id}>
                {i.vehicle.plate} · {i.vehicle.brand} {i.vehicle.model}
              </option>
            ))}
          </Select>
        }
      />

      <StatusBar
        inspection={ins}
        maximized={maximized}
        onToggleMaximized={() => setMaximized((v) => !v)}
      />

      <div className="tmf-layout">
        {/* Izquierda: lista de daños y filtros */}
        <aside className="tmf-list card" aria-label="Daños y filtros">
          <div className="row-between">
            <h2>
              Daños <span className="tmf-count">{filtered.length}</span>
            </h2>
            {filtersActive && (
              <Button variant="ghost" size="sm" icon={<X />} onClick={clearFilters}>
                Limpiar
              </Button>
            )}
          </div>

          <div className="tmf-filters">
            <div className="tmf-chips" role="group" aria-label="Filtrar por gravedad">
              {SEVERITIES.map((s) => {
                const on = severities.has(s);
                return (
                  <button
                    key={s}
                    type="button"
                    className={cx('tmf-chip', `sev-${s}`, on && 'is-on')}
                    aria-pressed={on}
                    onClick={() => {
                      const next = new Set(severities);
                      if (on) next.delete(s);
                      else next.add(s);
                      setSeverities(next);
                    }}
                  >
                    <i className={`lg-dot sev-${s}`} aria-hidden /> {SEVERITY_LABEL[s]}
                  </button>
                );
              })}
            </div>
            <div className="tmf-selects">
              <Select aria-label="Tipo de daño" value={type} onChange={(e) => setType(e.target.value as DamageType | '')}>
                <option value="">Todos los tipos</option>
                {Object.entries(DAMAGE_TYPE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
              <Select aria-label="Estado de revisión" value={status} onChange={(e) => setStatus(e.target.value as DamageReviewStatus | '')}>
                <option value="">Todos los estados</option>
                {Object.entries(REVIEW_STATUS_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </div>
            {part && (
              <span className="tmf-part-filter">
                <MapPin size={13} aria-hidden /> {VEHICLE_PART_LABEL[part]}
                <button type="button" aria-label="Quitar filtro de pieza" onClick={() => selectPart(null)}>
                  <X size={13} />
                </button>
              </span>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title={part ? 'Pieza sin daños' : 'Ningún daño coincide'}
              description={part ? `No hay daños registrados en ${VEHICLE_PART_LABEL[part].toLowerCase()}.` : 'Prueba a quitar algún filtro.'}
            />
          ) : (
            <div className="stack tmf-items">
              {filtered.map((d) => (
                <DamageCard key={d.id} damage={d} compact selected={d.id === selectedId} onSelect={() => selectDamage(d.id)} />
              ))}
            </div>
          )}
        </aside>

        {/* Centro: visor 3D */}
        <section className="tmf-viewer" aria-label="Visor 3D del vehículo">
          <VehicleViewer
            markers={markers}
            selectedMarkerId={selectedId}
            selectedPart={part}
            onMarkerSelect={(id) => {
              selectDamage(id);
              const d = damages.find((x) => x.id === id);
              if (d && part && d.part !== part) setPart(d.part);
            }}
            onPartSelect={selectPart}
          />
          <div className="viewer-legend">
            {SEVERITIES.map((s) => (
              <span key={s}>
                <i className={`lg-dot sev-${s}`} /> {SEVERITY_LABEL[s]}
              </span>
            ))}
            <span className="tmf-legend-hint">Pieza resaltada en naranja: tiene daños</span>
          </div>
          <Segmented<MobileTab>
            className="tmf-tabs"
            label="Panel"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'danos', label: 'Daños', icon: <ListChecks size={14} />, count: filtered.length },
              { id: 'detalle', label: 'Detalle', icon: <ScanSearch size={14} /> },
            ]}
          />
        </section>

        {/* Derecha: detalle del daño seleccionado */}
        <aside className="tmf-detail card" aria-label="Detalle del daño">
          {selected ? (
            <DamageDetail inspection={ins} damage={selected} onClose={() => setSelectedId(null)} />
          ) : (
            <EmptyState
              icon={ScanSearch}
              title="Selecciona un daño"
              description="Pulsa un marcador sobre el vehículo o un daño de la lista para ver su información y la fotografía de origen."
            />
          )}
        </aside>
      </div>

      {/* Abajo: resumen de piezas y daños */}
      <PartSummary damages={damages} part={part} onPart={selectPart} />

      <p className="tmf-credit">
        <FlaskConical size={13} aria-hidden /> Daños y fotografías: datos ficticios de demostración. Modelo 3D:{' '}
        <a href={VEHICLE_MODEL.attribution.url} target="_blank" rel="noreferrer">
          {VEHICLE_MODEL.attribution.text}
        </a>
      </p>
    </div>
  );
}

/* ---------- Barra de estado ---------- */

function StatusBar({
  inspection: ins,
  maximized,
  onToggleMaximized,
}: {
  inspection: Inspection;
  maximized: boolean;
  onToggleMaximized: () => void;
}) {
  const total = ins.damages.filter((d) => d.status !== 'descartada').length;
  const pending = ins.damages.filter((d) => d.status === 'pendiente').length;
  const severe = ins.damages.filter((d) => d.severity === 'grave' && d.status !== 'descartada').length;
  return (
    <div className="tmf-status card">
      <div className="tmf-vehicle">
        <span className="plate">{ins.vehicle.plate}</span>
        <div>
          <strong>
            {ins.vehicle.brand} {ins.vehicle.model}
          </strong>
          <div className="muted tmf-sub">
            {ins.code} · {ins.technician}
          </div>
        </div>
      </div>
      <InspectionStatusBadge status={ins.status} />
      <Badge tone="yellow" icon={<FlaskConical size={12} />}>
        Datos de demostración
      </Badge>
      <div className="tmf-kpis" aria-label="Resumen de daños">
        <span className={cx('tmf-kpi', total > 0 && 'is-alert')}>
          <b>{total}</b> daños detectados
        </span>
        <span className="tmf-kpi">
          <b>{pending}</b> por revisar
        </span>
        <span className={cx('tmf-kpi', severe > 0 && 'is-danger')}>
          <b>{severe}</b> graves
        </span>
      </div>
      <Button
        variant="secondary"
        size="sm"
        icon={maximized ? <Minimize2 /> : <Maximize2 />}
        onClick={onToggleMaximized}
        aria-pressed={maximized}
      >
        {maximized ? 'Mostrar paneles' : 'Maximizar visor'}
      </Button>
    </div>
  );
}

/* ---------- Detalle ---------- */

function DamageDetail({ inspection: ins, damage: d, onClose }: { inspection: Inspection; damage: Damage; onClose: () => void }) {
  const photo = d.photoId ? ins.media.find((m) => m.id === d.photoId) : undefined;
  const src = photo?.url ?? d.photoUrl;
  return (
    <div className="incident-detail">
      <div className="row-between">
        <Button variant="ghost" size="sm" onClick={onClose} icon={<X />}>
          Cerrar
        </Button>
        <ReviewBadge status={d.status} />
      </div>
      <Photo
        src={src}
        alt={photo?.label ?? 'Fotografía de origen del daño'}
        ratio="16-9"
        placeholder={photo ? `${photo.label} · sin imagen en demo` : 'Sin fotografía asociada'}
        overlay={
          d.bbox ? (
            <span
              className={`bbox sev-${d.severity} is-selected`}
              style={{ left: `${d.bbox.x * 100}%`, top: `${d.bbox.y * 100}%`, width: `${d.bbox.w * 100}%`, height: `${d.bbox.h * 100}%` }}
            />
          ) : undefined
        }
      />
      <div>
        <h2>{DAMAGE_TYPE_LABEL[d.type]}</h2>
        <div className="damage-part" style={{ marginTop: 4 }}>
          <MapPin size={14} aria-hidden /> {VEHICLE_PART_LABEL[d.part]}
        </div>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <SeverityBadge severity={d.severity} />
        <SourceBadge source={d.source} confidence={d.confidence} />
      </div>
      {d.notes && <p className="damage-notes">{d.notes}</p>}
      <dl className="kv">
        <dt>Identificador</dt>
        <dd className="mono">{d.id}</dd>
        <dt>Pieza afectada</dt>
        <dd>{VEHICLE_PART_LABEL[d.part]}</dd>
        <dt>Gravedad</dt>
        <dd>{SEVERITY_LABEL[d.severity]}</dd>
        <dt>Confianza</dt>
        <dd>{d.confidence !== undefined ? `${Math.round(d.confidence * 100)} %` : 'Registrado por técnico'}</dd>
        <dt>Posición 3D</dt>
        <dd className="mono">{d.position ? `x ${d.position.x.toFixed(2)} · y ${d.position.y.toFixed(2)} · z ${d.position.z.toFixed(2)}` : 'Centro de la pieza'}</dd>
        <dt>Detectado</dt>
        <dd>{formatDateTime(d.detectedAt)}</dd>
        <dt>Origen</dt>
        <dd>{d.source === 'ia' ? 'Rodi AI (demo)' : 'Técnico'}</dd>
      </dl>
      <LinkButton to={`/rodi-ai?inspeccion=${ins.id}&danio=${d.id}`} variant="secondary" block>
        Revisar en Rodi AI
      </LinkButton>
    </div>
  );
}

/* ---------- Resumen por pieza ---------- */

function PartSummary({ damages, part, onPart }: { damages: Damage[]; part: VehiclePart | null; onPart: (p: VehiclePart | null) => void }) {
  const active = damages.filter((d) => d.status !== 'descartada');
  const byPart = new Map<VehiclePart, Damage[]>();
  active.forEach((d) => byPart.set(d.part, [...(byPart.get(d.part) ?? []), d]));
  const rows = [...byPart.entries()].sort((a, b) => b[1].length - a[1].length);
  const bySeverity = SEVERITIES.map((s) => [s, active.filter((d) => d.severity === s).length] as const);

  return (
    <section className="tmf-summary card" aria-label="Resumen de piezas y daños">
      <div className="tmf-summary-head">
        <h2>Resumen por pieza</h2>
        <div className="tmf-sev-totals">
          {bySeverity.map(([s, n]) => (
            <span key={s}>
              <i className={`lg-dot sev-${s}`} /> {n} {SEVERITY_LABEL[s].toLowerCase()}
            </span>
          ))}
          <span className="muted">· {byPart.size} piezas afectadas</span>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="muted">Sin daños activos en esta inspección.</p>
      ) : (
        <div className="tmf-parts">
          {rows.map(([p, list]) => {
            const worst = list.reduce((w, d) => (SEVERITY_RANK[d.severity] > SEVERITY_RANK[w] ? d.severity : w), 'leve' as Severity);
            const on = part === p;
            return (
              <button key={p} type="button" className={cx('tmf-part', on && 'is-on')} aria-pressed={on} onClick={() => onPart(on ? null : p)}>
                <i className={`lg-dot sev-${worst}`} aria-hidden />
                <span className="grow">{VEHICLE_PART_LABEL[p]}</span>
                <b>{list.length}</b>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
