import { Bot, ImagePlus, PlugZap, ScanSearch, ShieldCheck, Video } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DamageCard } from '@/components/domain/DamageCard';
import { PageHeader } from '@/components/layout/AppLayout';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Notice,
  Photo,
  Segmented,
  Select,
  Skeleton,
  SkeletonCard,
} from '@/components/ui';
import { DAMAGE_TYPE_LABEL, VEHICLE_PART_LABEL } from '@/data/labels';
import type { DamageReviewStatus, InspectionMedia } from '@/data/types';
import { cx } from '@/lib/format';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

type Filter = 'todas' | DamageReviewStatus;

interface LocalUpload {
  id: string;
  name: string;
  kind: 'foto' | 'video';
  url: string;
}

export default function RodiAI() {
  const [params, setParams] = useSearchParams();
  const { data: inspections, loading } = useAsync(() => repository.listInspections(), []);
  const [filter, setFilter] = useState<Filter>('pendiente');
  const [busy, setBusy] = useState<string | null>(null);
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  // Inspecciones con algo que revisar primero.
  const withDamages = useMemo(
    () =>
      (inspections ?? [])
        .filter((i) => i.damages.length > 0 || i.media.length > 0)
        .sort(
          (a, b) =>
            b.damages.filter((d) => d.status === 'pendiente').length -
            a.damages.filter((d) => d.status === 'pendiente').length,
        ),
    [inspections],
  );

  const inspectionId = params.get('inspeccion') ?? withDamages[0]?.id;
  const ins = withDamages.find((i) => i.id === inspectionId) ?? withDamages[0];
  const selectedDamageId = params.get('danio');
  const selectedDamage = ins?.damages.find((d) => d.id === selectedDamageId);
  const [mediaId, setMediaId] = useState<string | null>(null);

  // Al elegir un daño, mostrar la foto donde se detectó.
  useEffect(() => {
    if (selectedDamage?.photoId) setMediaId(selectedDamage.photoId);
  }, [selectedDamage?.photoId]);
  useEffect(() => {
    setMediaId(null);
    setUploads([]);
  }, [ins?.id]);

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'inspeccion') next.delete('danio');
    setParams(next, { replace: true });
  };

  if (loading) {
    return (
      <>
        <Skeleton width={200} height={30} />
        <div className="ai-layout" style={{ marginTop: 24 }}>
          <SkeletonCard lines={6} height={420} />
          <SkeletonCard lines={6} height={420} />
        </div>
      </>
    );
  }

  if (!ins) {
    return (
      <>
        <PageHeader title="Rodi AI" lead="Análisis de fotografías y validación humana de daños." />
        <div className="card">
          <EmptyState icon={ScanSearch} title="Nada que analizar" description="Todavía no hay inspecciones con fotografías o daños." />
        </div>
      </>
    );
  }

  const media: Array<InspectionMedia | (LocalUpload & { angle?: undefined; label: string })> = [
    ...ins.media,
    ...uploads.map((u) => ({ ...u, label: u.name })),
  ];
  // Por defecto, la foto de la primera detección pendiente (o la primera foto).
  const firstPendingPhoto = ins.damages.find((d) => d.status === 'pendiente' && d.photoId)?.photoId;
  const currentMedia =
    media.find((m) => m.id === mediaId) ?? media.find((m) => m.id === firstPendingPhoto) ?? media[0];
  const boxes = ins.damages.filter((d) => d.photoId && d.photoId === currentMedia?.id && d.bbox && d.status !== 'descartada');
  const count = (s: DamageReviewStatus) => ins.damages.filter((d) => d.status === s).length;
  const list = ins.damages.filter((d) => filter === 'todas' || d.status === filter);

  const review = async (damageId: string, status: DamageReviewStatus) => {
    setBusy(damageId);
    try {
      await repository.setDamageStatus(ins.id, damageId, status);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title={
          <span className="row" style={{ gap: 10 }}>
            Rodi AI
            <Badge tone={repository.aiConnected ? 'success' : 'outline'} icon={<PlugZap size={12} />}>
              {repository.aiConnected ? 'Modelo conectado' : 'Modelo no conectado'}
            </Badge>
          </span>
        }
        lead="Fotografías y vídeos del vehículo, resultados de detección y validación humana."
        actions={
          <Select
            aria-label="Inspección"
            value={ins.id}
            onChange={(e) => setParam('inspeccion', e.target.value)}
            style={{ minWidth: 260 }}
          >
            {withDamages.map((i) => {
              const p = i.damages.filter((d) => d.status === 'pendiente').length;
              return (
                <option key={i.id} value={i.id}>
                  {i.vehicle.plate} · {i.vehicle.brand} {i.vehicle.model}
                  {p ? ` · ${p} pendiente(s)` : ''}
                </option>
              );
            })}
          </Select>
        }
      />

      {!repository.aiConnected && (
        <Notice className="mb-5" icon={Bot}>
          <strong>El servicio de detección todavía no está conectado.</strong> Las detecciones y porcentajes de
          confianza que ves son datos de demostración para diseñar la revisión. Las fotos que subas aquí no se analizan.
        </Notice>
      )}

      <div className="ai-layout">
        <div className="stack" style={{ gap: 20 }}>
          <Card
            title="Área de análisis"
            subtitle={currentMedia ? currentMedia.label : 'Sin fotografías'}
            actions={
              boxes.length > 0 ? <Badge tone="yellow">{boxes.length} detección(es) en esta imagen</Badge> : undefined
            }
          >
            <Photo
              src={currentMedia?.url}
              kind={currentMedia?.kind}
              alt={currentMedia?.label ?? 'Sin fotografía'}
              ratio="16-9"
              placeholder={currentMedia ? 'Imagen no disponible en modo demostración' : 'Sube una fotografía'}
              overlay={boxes.map((d) => (
                <button
                  key={d.id}
                  className={cx('bbox', `sev-${d.severity}`, selectedDamageId === d.id && 'is-selected')}
                  style={{
                    left: `${d.bbox!.x * 100}%`,
                    top: `${d.bbox!.y * 100}%`,
                    width: `${d.bbox!.w * 100}%`,
                    height: `${d.bbox!.h * 100}%`,
                  }}
                  onClick={() => setParam('danio', d.id)}
                  aria-label={`${DAMAGE_TYPE_LABEL[d.type]} en ${VEHICLE_PART_LABEL[d.part]}`}
                >
                  <span className="bbox-label">
                    {DAMAGE_TYPE_LABEL[d.type]}
                    {d.confidence !== undefined && ` · ${Math.round(d.confidence * 100)} %`}
                  </span>
                </button>
              ))}
            />
          </Card>

          <Card
            title="Fotografías y vídeos"
            subtitle={`${media.length} archivo(s)`}
            actions={
              <>
                <Button variant="secondary" size="sm" icon={<ImagePlus />} onClick={() => fileRef.current?.click()}>
                  Subir
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    setUploads((u) => [
                      ...u,
                      ...files.map((f, i) => ({
                        id: `up-${Date.now()}-${i}`,
                        name: f.name,
                        kind: f.type.startsWith('video') ? ('video' as const) : ('foto' as const),
                        url: URL.createObjectURL(f),
                      })),
                    ]);
                    e.target.value = '';
                  }}
                />
              </>
            }
          >
            {media.length === 0 ? (
              <EmptyState icon={ImagePlus} title="Sin archivos" description="Sube fotografías o vídeos del vehículo." />
            ) : (
              <div className="thumbs">
                {media.map((m) => {
                  const n = ins.damages.filter((d) => d.photoId === m.id && d.status !== 'descartada').length;
                  const isUpload = m.id.startsWith('up-');
                  return (
                    <button
                      key={m.id}
                      className={cx('thumb', currentMedia?.id === m.id && 'is-active')}
                      onClick={() => setMediaId(m.id)}
                      aria-pressed={currentMedia?.id === m.id}
                    >
                      <Photo
                        src={m.kind === 'video' ? undefined : m.url}
                        kind={m.kind}
                        alt={m.label}
                        ratio="4-3"
                        placeholder={m.kind === 'video' ? 'Vídeo' : 'Foto'}
                        tag={
                          n > 0 ? (
                            <Badge tone="yellow">{n}</Badge>
                          ) : m.kind === 'video' ? (
                            <Badge tone="dark" icon={<Video size={11} />}>Vídeo</Badge>
                          ) : undefined
                        }
                      />
                      <span className="thumb-label truncate">{m.label}</span>
                      {isUpload && <span className="thumb-sub">Sin analizar</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <Card
          className="ai-panel"
          title="Incidencias"
          subtitle={`${ins.vehicle.plate} · ${ins.code}`}
        >
          <Segmented<Filter>
            label="Filtrar incidencias"
            value={filter}
            onChange={setFilter}
            items={[
              { id: 'pendiente', label: 'Pendientes', count: count('pendiente') },
              { id: 'confirmada', label: 'Confirmadas', count: count('confirmada') },
              { id: 'descartada', label: 'Descartadas', count: count('descartada') },
              { id: 'todas', label: 'Todas', count: ins.damages.length },
            ]}
          />
          <div className="stack" style={{ gap: 10, marginTop: 16 }}>
            {list.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title={filter === 'pendiente' ? 'Todo revisado' : 'Sin incidencias'}
                description={filter === 'pendiente' ? 'No quedan detecciones pendientes en esta inspección.' : undefined}
              />
            ) : (
              list.map((d) => (
                <DamageCard
                  key={d.id}
                  damage={d}
                  selected={selectedDamageId === d.id}
                  onSelect={() => setParam('danio', selectedDamageId === d.id ? null : d.id)}
                  onReview={(s) => review(d.id, s)}
                  busy={busy === d.id}
                />
              ))
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
