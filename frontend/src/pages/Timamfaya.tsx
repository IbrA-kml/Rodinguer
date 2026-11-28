import { Box, ListChecks, MapPin, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DamageCard } from '@/components/domain/DamageCard';
import { ReviewBadge, SeverityBadge, SourceBadge } from '@/components/domain/StatusBadges';
import { PageHeader } from '@/components/layout/AppLayout';
import { Button, EmptyState, LinkButton, Photo, Segmented, Select, Skeleton } from '@/components/ui';
import { DAMAGE_TYPE_LABEL, VEHICLE_PART_LABEL } from '@/data/labels';
import type { VehiclePart } from '@/data/types';
import { formatDateTime } from '@/lib/format';
import { damagesToMarkers } from '@/features/timamfaya/markers';
import { VEHICLE_MODEL } from '@/features/timamfaya/modelConfig';
import { VehicleViewer } from '@/features/timamfaya/VehicleViewer';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

type MobileTab = 'vehiculo' | 'incidencias';

export default function Timamfaya() {
  const [params, setParams] = useSearchParams();
  const { data, loading } = useAsync(() => repository.listInspections(), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [part, setPart] = useState<VehiclePart | null>(null);
  const [tab, setTab] = useState<MobileTab>('vehiculo');

  const list = (data ?? []).filter((i) => i.damages.length > 0);
  const ins = list.find((i) => i.id === params.get('inspeccion')) ?? list[0];

  if (loading) {
    return (
      <div className="timamfaya">
        <Skeleton height={520} radius={16} />
        <Skeleton height={520} radius={16} />
      </div>
    );
  }

  if (!ins) {
    return (
      <>
        <PageHeader title="Timamfaya" />
        <div className="card">
          <EmptyState icon={Box} title="Sin incidencias que mostrar" description="El visor muestra los daños de una inspección." />
        </div>
      </>
    );
  }

  const markers = damagesToMarkers(ins.damages);
  const visible = ins.damages.filter((d) => !part || d.part === part);
  const selected = ins.damages.find((d) => d.id === selectedId) ?? null;
  const photo = selected?.photoId ? ins.media.find((m) => m.id === selected.photoId) : undefined;

  const selectMarker = (id: string) => {
    setSelectedId(id);
    const d = ins.damages.find((x) => x.id === id);
    if (d) setPart(d.part);
    setTab('incidencias');
  };

  return (
    <>
      <PageHeader
        title={
          <span className="row" style={{ gap: 10 }}>
            Timamfaya <span className="badge badge-outline">Inspección 3D</span>
          </span>
        }
        lead="Visualiza las incidencias sobre el vehículo y selecciona cada pieza."
        actions={
          <Select
            aria-label="Inspección"
            value={ins.id}
            onChange={(e) => {
              setParams({ inspeccion: e.target.value }, { replace: true });
              setSelectedId(null);
              setPart(null);
            }}
            style={{ minWidth: 260 }}
          >
            {list.map((i) => (
              <option key={i.id} value={i.id}>
                {i.vehicle.plate} · {i.vehicle.brand} {i.vehicle.model}
              </option>
            ))}
          </Select>
        }
      />

      <Segmented<MobileTab>
        className="timamfaya-tabs"
        label="Vista"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'vehiculo', label: 'Vehículo', icon: <Box size={14} /> },
          { id: 'incidencias', label: 'Incidencias', icon: <ListChecks size={14} />, count: ins.damages.length },
        ]}
      />

      <div className="timamfaya" data-tab={tab}>
        <section className="timamfaya-viewer" aria-label="Visor del vehículo">
          <VehicleViewer
            modelUrl={VEHICLE_MODEL.url}
            markers={markers}
            selectedMarkerId={selectedId}
            selectedPart={part}
            onMarkerSelect={selectMarker}
            onPartSelect={(p) => {
              setPart(p);
              setSelectedId(null);
            }}
          />
          <div className="viewer-legend">
            <span><i className="lg-dot sev-leve" /> Leve</span>
            <span><i className="lg-dot sev-moderada" /> Moderada</span>
            <span><i className="lg-dot sev-grave" /> Grave</span>
          </div>
        </section>

        <section className="timamfaya-panel card" aria-label="Panel de incidencias">
          {selected ? (
            <div className="incident-detail">
              <div className="row-between">
                <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)} icon={<X />}>
                  Cerrar
                </Button>
                <ReviewBadge status={selected.status} />
              </div>
              <Photo
                src={photo?.url}
                alt={photo?.label ?? 'Fotografía de la incidencia'}
                ratio="16-9"
                placeholder={photo ? `${photo.label} · sin imagen en demo` : 'Sin fotografía asociada'}
                overlay={
                  selected.bbox ? (
                    <span
                      className={`bbox sev-${selected.severity} is-selected`}
                      style={{
                        left: `${selected.bbox.x * 100}%`,
                        top: `${selected.bbox.y * 100}%`,
                        width: `${selected.bbox.w * 100}%`,
                        height: `${selected.bbox.h * 100}%`,
                      }}
                    />
                  ) : undefined
                }
              />
              <div>
                <h2>{DAMAGE_TYPE_LABEL[selected.type]}</h2>
                <div className="damage-part" style={{ marginTop: 4 }}>
                  <MapPin size={14} aria-hidden /> {VEHICLE_PART_LABEL[selected.part]}
                </div>
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                <SeverityBadge severity={selected.severity} />
                <SourceBadge source={selected.source} confidence={selected.confidence} />
              </div>
              <dl className="kv">
                <dt>Pieza afectada</dt>
                <dd>{VEHICLE_PART_LABEL[selected.part]}</dd>
                <dt>Detectado</dt>
                <dd>{formatDateTime(selected.detectedAt)}</dd>
                <dt>Origen</dt>
                <dd>{selected.source === 'ia' ? 'Rodi AI (demo)' : 'Técnico'}</dd>
              </dl>
              {selected.notes && <p className="damage-notes">{selected.notes}</p>}
              <LinkButton to={`/rodi-ai?inspeccion=${ins.id}&danio=${selected.id}`} variant="secondary" block>
                Revisar en Rodi AI
              </LinkButton>
            </div>
          ) : (
            <>
              <div className="row-between" style={{ marginBottom: 14 }}>
                <div>
                  <h2>Incidencias</h2>
                  <p className="muted" style={{ fontSize: 13 }}>
                    {part ? VEHICLE_PART_LABEL[part] : 'Todas las piezas'} · {visible.length}
                  </p>
                </div>
                {part && (
                  <Button variant="ghost" size="sm" icon={<X />} onClick={() => setPart(null)}>
                    Quitar filtro
                  </Button>
                )}
              </div>
              {visible.length === 0 ? (
                <EmptyState
                  icon={ShieldCheck}
                  title="Pieza sin incidencias"
                  description={part ? `No hay daños registrados en ${VEHICLE_PART_LABEL[part].toLowerCase()}.` : undefined}
                />
              ) : (
                <div className="stack" style={{ gap: 10 }}>
                  {visible.map((d) => (
                    <DamageCard key={d.id} damage={d} compact onSelect={() => selectMarker(d.id)} />
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
