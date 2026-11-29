import { ReviewRequestCard } from '@/components/client/ReviewRequestCard';
import { ClientReportCard } from '@/components/client/ClientReportCard';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { ClientHeader, PlateBadge } from '@/components/client/ClientHeader';
import { TireReviewSheet, type TireReviewHandlers } from '@/components/panel/TireReviewSheet';
import { TirePhotosCard } from '@/components/client/TirePhotosCard';
import { Video360Card, type UploadState } from '@/components/client/Video360Card';
import { VehicleDiagram } from '@/components/panel/VehicleDiagram';
import { ViewerFrame } from '@/components/panel/ViewerFrame';
import { ClientDamagesCard, type DraftPoint } from '@/components/client/ClientDamagesCard';
import { EMPTY_FEEDBACK, addReport, deleteReport, getFeedback, reportKey, setVerdict, type DamageFeedback } from '@/services/damageFeedback';
import type { TireAnalysis, TirePosition } from '@/data/types';
import { formatKm } from '@/lib/format';
import { POSITIONS } from '@/lib/tires';
import { isReference, isSure, viewerId } from '@/lib/damageSources';
import {
  ClientApiError,
  VEHICLE_TYPES,
  getVehicle,
  uploadTirePhoto,
  uploadVideo360,
  type PhotoKind,
  type PhotoPosition,
  type VehicleDetail as Detail, deleteTirePhoto } from '@/services/client';

type Load = { state: 'loading' } | { state: 'error'; message: string; notFound: boolean } | { state: 'ok'; data: Detail };

/** El esquema 2D pide las 4 ruedas; el cliente no mide el dibujo, así que van sin medir. */
const EMPTY_TIRES = Object.fromEntries(
  POSITIONS.map((p) => [
    p,
    { tire_id: p, sidewall: null, tread_depth: { inner_mm: null, center_mm: null, outer_mm: null, method: 'not_measured' }, requires_review: false, review_reasons: [] },
  ]),
) as unknown as Record<TirePosition, TireAnalysis>;

const MAX_VIDEO_BYTES = 250 * 1024 * 1024;
const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

/** Ficha de un vehículo del cliente: grabar el 360° y hacer fotos a las ruedas. */
/**
 * Últim vídeo de la revisió en curs. Amb una revisió nova oberta, els vídeos d'abans (de la
 * revisió ja tancada) no compten: el cotxe comença net fins que se'n puja un de nou.
 */
function currentJob(data: Detail | null) {
  const job = data?.videos[0];
  const review = data?.vehicle.review;
  if (!job) return null;
  if (review && new Date(job.created_at) < new Date(review.created_at)) return null;
  return job;
}

export default function VehicleDetail() {
  const { id = '' } = useParams();
  const location = useLocation();
  const { apiFetch, getAuthHeaders } = useAuth();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [video, setVideo] = useState<UploadState>({ phase: 'idle' });
  const [photo, setPhoto] = useState<UploadState>({ phase: 'idle' });
  const [position, setPosition] = useState<PhotoPosition>('front_left');
  const [kind, setKind] = useState<PhotoKind>('sidewall');
  const [hot, setHot] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const aiSession = useRef<Promise<string> | null>(null);
  const reviewHandlers = useMemo<TireReviewHandlers>(
    () => ({
      getSession: () => {
        aiSession.current ??= apiFetch(`/api/client/vehicles/${encodeURIComponent(id)}/ai-session`, { method: 'POST' })
          .then(async (r) => {
            if (!r.ok) throw new Error('No s’ha pogut obrir la sessió de revisió.');
            return ((await r.json()) as { session: string }).session;
          })
          .catch((e) => {
            aiSession.current = null;
            throw e;
          });
        return aiSession.current;
      },
      onSidewall: () => {},
      onTread: () => {},
    }),
    [apiFetch, id],
  );

  // opinions (accepta / refuta) i danys que afegeix el client
  const [feedback, setFeedback] = useState<DamageFeedback>(EMPTY_FEEDBACK);
  const [draft, setDraft] = useState<DraftPoint | null>(null);
  const [placing, setPlacing] = useState(false);
  // vídeo acabat de pujar: «Visualitzant cotxe…» i després l'animació del 3D
  const [visualizeSince, setVisualizeSince] = useState<number | null>(null);
  useEffect(() => {
    if (!id) return;
    const ctrl = new AbortController();
    getFeedback(apiFetch, id, ctrl.signal).then(setFeedback).catch(() => {});
    return () => ctrl.abort();
  }, [apiFetch, id]);
  const alive = useRef(true);
  const justCreated = Boolean((location.state as { justCreated?: boolean } | null)?.justCreated);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** `quiet`: refresco en segundo plano (sondeo de la IA o tras una subida), sin pantalla de carga. */
  const refresh = useCallback(
    (quiet = false) => {
      if (!quiet) setLoad({ state: 'loading' });
      return getVehicle(apiFetch, id)
        .then((data) => {
          if (alive.current) setLoad({ state: 'ok', data });
          return data;
        })
        .catch((e) => {
          if (quiet || !alive.current) return undefined;
          setLoad({
            state: 'error',
            message: e instanceof Error ? e.message : 'No s’ha pogut carregar el vehicle.',
            notFound: e instanceof ClientApiError && e.status === 404,
          });
        });
    },
    [apiFetch, id],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Mientras la IA tenga el 360° en cola o analizándolo, se consulta cada 8 s.
  const waiting = load.state === 'ok' && ['queued', 'processing'].includes(load.data.videos[0]?.status ?? '');
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void refresh(true), 8000);
    return () => clearInterval(t);
  }, [waiting, refresh]);

  const onVideo = async (file: File, mode: 'record_360' | 'upload_file') => {
    if (!file.type.startsWith('video/')) return setVideo({ phase: 'error', message: 'El fitxer ha de ser un vídeo (MP4, MOV o WebM).' });
    if (file.size > MAX_VIDEO_BYTES) return setVideo({ phase: 'error', message: 'El vídeo pesa més de 250 MB. Grava’n un de més curt. Amb uns 60 segons n’hi ha prou.' });
    try {
      setVideo({ phase: 'uploading', progress: 0 });
      const headers = await getAuthHeaders();
      await uploadVideo360(headers, id, file, mode, (r) => alive.current && setVideo({ phase: 'uploading', progress: r }));
      if (!alive.current) return;
      setVideo({ phase: 'done', message: 'Vídeo rebut. Ara el veuràs en 3D; els danys arriben en un minut.' });
      setVisualizeSince(Date.now());
      await refresh(true);
      // fins que el servidor l'ha passat a la IA (uns segons) i després fins als danys
      for (let i = 0; i < 40 && alive.current; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const fresh = await refresh(true);
        const job = fresh?.videos?.[0];
        if (job && ['completed', 'failed'].includes(job.status ?? '')) break;
      }
    } catch (e) {
      if (alive.current) setVideo({ phase: 'error', message: e instanceof Error ? e.message : 'No s’ha pogut pujar el vídeo.' });
    }
  };

  const onPhoto = async (file: File, mode: 'camera_capture' | 'upload_file') => {
    if (!file.type.startsWith('image/')) return setPhoto({ phase: 'error', message: 'El fitxer ha de ser una foto (JPG, PNG o WebP).' });
    if (file.size > MAX_PHOTO_BYTES) return setPhoto({ phase: 'error', message: 'La foto pesa més de 25 MB.' });
    try {
      setPhoto({ phase: 'uploading', progress: 0 });
      const headers = await getAuthHeaders();
      await uploadTirePhoto(headers, id, position, kind, file, mode, (r) => alive.current && setPhoto({ phase: 'uploading', progress: r }));
      if (!alive.current) return;
      setPhoto({ phase: 'done', message: 'Foto desada.' });
      await refresh(true);
    } catch (e) {
      if (alive.current) setPhoto({ phase: 'error', message: e instanceof Error ? e.message : 'No s’ha pogut enviar la foto.' });
    }
  };

  const closeSheet = useCallback(() => {
    setSheet(false);
    refresh(true);
  }, [refresh]);
  const choosePosition = (p: PhotoPosition) => {
    setPosition(p);
    setPhoto({ phase: 'idle' });
  };

  const data = load.state === 'ok' ? load.data : null;
  // el 3D del vídeo més nou: el que s'acaba de passar a la IA (ai_ref) o el de l'informe
  const view3d = useMemo(() => {
    const ref = currentJob(data)?.ai_ref;
    if (ref && ref.includes('/')) {
      const [session, videoId] = ref.split('/');
      return { session, videoId };
    }
    return { session: data?.ai?.session ?? null, videoId: data?.ai?.videoId ?? null };
  }, [data]);
  const danos = useMemo(() => {
    // la sesión de la IA del coche manda (informe Rodi + IA en modo referencia); si no, el último vídeo
    if (data?.ai?.ficha) {
      const extra = isReference(data.ai.ficha) ? (data.ai.ficha_ia?.danos ?? []).map((d) => ({ ...d, id: viewerId('ia', d.id) })) : [];
      return [...data.ai.ficha.danos, ...extra].filter(isSure);
    }
    const v = currentJob(data);
    return v?.status === 'completed' ? (v.ai_ficha?.danos ?? []).filter(isSure) : [];
  }, [data]);
  const photographed = data ? new Set(data.photos.filter((p) => p.tire_position !== 'spare').map((p) => p.tire_position)).size : 0;
  const v = data?.vehicle;

  return (
    <div className="app cl-app">
      <ClientHeader>
        <div className="vehicle-bar" data-enter="bar">
          <div className="vehicle-id cl-vehicle-id">
            <Link to="/" className="cl-back">
              <ArrowLeft aria-hidden /> Els meus vehicles
            </Link>
            {v ? (
              <div className="cl-title-row">
                <PlateBadge plate={v.license_plate} size="lg" />
                <div>
                  <h1>
                    {v.make} {v.model}
                  </h1>
                  <p className="vehicle-sub">
                    {[v.year, VEHICLE_TYPES.find((t) => t.value === v.vehicle_type)?.label ?? v.vehicle_type, v.odometer_km != null ? formatKm(v.odometer_km) : 'km sense registrar']
                      .filter(Boolean)
                      .join(' · ')}
                    {v.vin && <span className="tag-sample num">VIN {v.vin}</span>}
                  </p>
                </div>
              </div>
            ) : (
              <h1>{load.state === 'error' ? 'Vehicle' : 'S’està carregant…'}</h1>
            )}
          </div>
        </div>
        {justCreated && v && (
          <p className="cl-flash" role="status">
            Vehicle registrat. Comença pel vídeo 360° fent una volta al voltant del cotxe.
          </p>
        )}
      </ClientHeader>

      {load.state === 'loading' && (
        <main className="page cl-detail" aria-busy="true">
          <div className="col-left">
            <div className="cl-card cl-skeleton cl-skeleton-tall" aria-hidden />
            <div className="cl-card cl-skeleton" aria-hidden />
          </div>
          <div className="col-right">
            <div className="viewer cl-skeleton-dark" aria-hidden />
          </div>
        </main>
      )}

      {load.state === 'error' && (
        <main className="cl-page">
          <div className="cl-state" role="alert">
            <h2>{load.notFound ? 'No hem trobat aquest vehicle' : 'No s’ha pogut carregar el vehicle'}</h2>
            <p>{load.message}</p>
            <div className="cl-actions">
              {!load.notFound && (
                <Button variant="secondary" icon={<RotateCcw />} onClick={() => void refresh()}>
                  Torna-ho a provar
                </Button>
              )}
              <Link to="/" className="btn btn-primary">
                Torna als meus vehicles
              </Link>
            </div>
          </div>
        </main>
      )}

      {data && (
        <main className="page cl-detail">
          <div className="col-left">
            <ReviewRequestCard vehicle={data.vehicle} onSent={() => refresh(true)} />
            <ClientReportCard plate={data.vehicle.license_plate} />
            <ClientDamagesCard
              videoId={data.ai?.videoId ?? null}
              ficha={data.ai?.ficha ?? currentJob(data)?.ai_ficha ?? null}
              fichaIa={data.ai?.ficha_ia ?? null}
              feedback={feedback}
              draft={draft}
              placing={placing}
              onStartPlacing={() => {
                setPlacing(true);
                document.querySelector('.col-right')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              onClearDraft={() => {
                setDraft(null);
                setPlacing(false);
              }}
              onVerdict={async (key, verdict) => {
                const { verdict: row } = await setVerdict(apiFetch, id, key, verdict);
                setFeedback((fb) => ({ ...fb, verdicts: [...fb.verdicts.filter((v) => !(v.dano_key === key && v.side === 'cliente')), ...(row ? [row] : [])] }));
              }}
              onAdd={async (body) => {
                const { report } = await addReport(apiFetch, id, body);
                setFeedback((fb) => ({ ...fb, reports: [...fb.reports, report] }));
              }}
              locked={!!data.ai?.approved_at || !!feedback.locked}
              onDelete={async (reportId) => {
                await deleteReport(apiFetch, id, reportId);
                setFeedback((fb) => ({ ...fb, reports: fb.reports.filter((x) => x.id !== reportId), verdicts: fb.verdicts.filter((v) => v.dano_key !== reportKey(reportId)) }));
              }}
            />
            <Video360Card videos={data.videos} upload={video} onFile={onVideo} />
            <TirePhotosCard
              photos={data.photos}
              position={position}
              onPosition={choosePosition}
              kind={kind}
              onKind={setKind}
              upload={photo}
              onFile={onPhoto}
              onReview={() => setSheet(true)}
              onDelete={async (photoId) => {
                await deleteTirePhoto(apiFetch, photoId);
                await refresh(true);
              }}
            />
          </div>
          <div className="col-right" data-enter="viewer">
            <ViewerFrame
              forceMode={placing || draft ? '2d' : null}
              plate={data.vehicle.license_plate}
              session={view3d.session}
              videoId={view3d.videoId}
              visualizeSince={visualizeSince}
              footer={
                <>
                  <span className="vf-stat">
                    <strong className="num">{danos.length}</strong> danys 360°
                  </span>
                  <span className="vf-stat">
                    <strong className="num">{photographed}/4</strong> rodes amb foto
                  </span>
                  <span className="vf-stat">
                    <strong className="num">{data.videos.length}</strong> {data.videos.length === 1 ? 'vídeo' : 'vídeos'}
                  </span>
                </>
              }
            >
              <VehicleDiagram
                tires={EMPTY_TIRES}
                danos={danos}
                selectedTire={position === 'spare' ? null : position}
                selectedDano={null}
                zoneFilter={null}
                hot={hot}
                onHot={setHot}
                onSelectTire={(t) => {
                  choosePosition(t);
                  document.getElementById('fotos-ruedas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                onSelectDano={() => {}}
                onSelectZone={() => {}}
                clientPins={[
                  ...feedback.reports.map((p) => ({ key: reportKey(p.id), zona: p.zona, u: p.u, v: p.v, label: p.descripcion })),
                  ...(draft ? [{ key: 'draft', ...draft, label: 'Nou dany', draft: true }] : []),
                ]}
                placing={placing}
                onPlace={(p) => {
                  setDraft(p);
                  setPlacing(false);
                }}
              />
            </ViewerFrame>
          </div>
        </main>
      )}
      {sheet && <TireReviewSheet initialTire={position === 'spare' ? 'front_left' : position} onClose={closeSheet} handlers={reviewHandlers} />}
    </div>
  );
}
