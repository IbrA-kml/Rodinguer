import { ClientReportCard } from '@/components/client/ClientReportCard';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { ClientHeader, PlateBadge } from '@/components/client/ClientHeader';
import { TirePhotosCard } from '@/components/client/TirePhotosCard';
import { Video360Card, type UploadState } from '@/components/client/Video360Card';
import { VehicleDiagram } from '@/components/panel/VehicleDiagram';
import { ViewerFrame } from '@/components/panel/ViewerFrame';
import type { TireAnalysis, TirePosition } from '@/data/types';
import { formatKm } from '@/lib/format';
import { POSITIONS } from '@/lib/tires';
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
        .then((data) => alive.current && setLoad({ state: 'ok', data }))
        .catch((e) => {
          if (quiet || !alive.current) return;
          setLoad({
            state: 'error',
            message: e instanceof Error ? e.message : 'No se ha podido cargar el vehículo.',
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
    if (!file.type.startsWith('video/')) return setVideo({ phase: 'error', message: 'El archivo tiene que ser un vídeo (MP4, MOV o WebM).' });
    if (file.size > MAX_VIDEO_BYTES) return setVideo({ phase: 'error', message: 'El vídeo pesa más de 250 MB. Grábalo más corto, unos 60 segundos bastan.' });
    try {
      setVideo({ phase: 'uploading', progress: 0 });
      const headers = await getAuthHeaders();
      await uploadVideo360(headers, id, file, mode, (r) => alive.current && setVideo({ phase: 'uploading', progress: r }));
      if (!alive.current) return;
      setVideo({ phase: 'done', message: 'Vídeo recibido. La IA de Rodi lo analizará y verás aquí los daños.' });
      await refresh(true);
    } catch (e) {
      if (alive.current) setVideo({ phase: 'error', message: e instanceof Error ? e.message : 'No se ha podido subir el vídeo.' });
    }
  };

  const onPhoto = async (file: File, mode: 'camera_capture' | 'upload_file') => {
    if (!file.type.startsWith('image/')) return setPhoto({ phase: 'error', message: 'El archivo tiene que ser una foto (JPG, PNG o WebP).' });
    if (file.size > MAX_PHOTO_BYTES) return setPhoto({ phase: 'error', message: 'La foto pesa más de 25 MB.' });
    try {
      setPhoto({ phase: 'uploading', progress: 0 });
      const headers = await getAuthHeaders();
      await uploadTirePhoto(headers, id, position, kind, file, mode, (r) => alive.current && setPhoto({ phase: 'uploading', progress: r }));
      if (!alive.current) return;
      setPhoto({ phase: 'done', message: 'Foto guardada.' });
      await refresh(true);
    } catch (e) {
      if (alive.current) setPhoto({ phase: 'error', message: e instanceof Error ? e.message : 'No se ha podido enviar la foto.' });
    }
  };

  const choosePosition = (p: PhotoPosition) => {
    setPosition(p);
    setPhoto({ phase: 'idle' });
  };

  const data = load.state === 'ok' ? load.data : null;
  const danos = useMemo(() => {
    const v = data?.videos[0];
    return v?.status === 'completed' ? (v.ai_ficha?.danos ?? []) : [];
  }, [data]);
  const photographed = data ? new Set(data.photos.filter((p) => p.tire_position !== 'spare').map((p) => p.tire_position)).size : 0;
  const v = data?.vehicle;

  return (
    <div className="app cl-app">
      <ClientHeader>
        <div className="vehicle-bar" data-enter="bar">
          <div className="vehicle-id cl-vehicle-id">
            <Link to="/" className="cl-back">
              <ArrowLeft aria-hidden /> Mis vehículos
            </Link>
            {v ? (
              <div className="cl-title-row">
                <PlateBadge plate={v.license_plate} size="lg" />
                <div>
                  <h1>
                    {v.make} {v.model}
                  </h1>
                  <p className="vehicle-sub">
                    {[v.year, VEHICLE_TYPES.find((t) => t.value === v.vehicle_type)?.label ?? v.vehicle_type, v.odometer_km != null ? formatKm(v.odometer_km) : 'km sin registrar']
                      .filter(Boolean)
                      .join(' · ')}
                    {v.vin && <span className="tag-sample num">VIN {v.vin}</span>}
                  </p>
                </div>
              </div>
            ) : (
              <h1>{load.state === 'error' ? 'Vehículo' : 'Cargando…'}</h1>
            )}
          </div>
        </div>
        {justCreated && v && (
          <p className="cl-flash" role="status">
            Vehículo registrado. Empieza por el vídeo 360°: una vuelta alrededor del coche.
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
            <h2>{load.notFound ? 'No encontramos este vehículo' : 'No se ha podido cargar el vehículo'}</h2>
            <p>{load.message}</p>
            <div className="cl-actions">
              {!load.notFound && (
                <Button variant="secondary" icon={<RotateCcw />} onClick={() => void refresh()}>
                  Reintentar
                </Button>
              )}
              <Link to="/" className="btn btn-primary">
                Volver a mis vehículos
              </Link>
            </div>
          </div>
        </main>
      )}

      {data && (
        <main className="page cl-detail">
          <div className="col-left">
            <ClientReportCard plate={data.vehicle.license_plate} />
            <Video360Card videos={data.videos} upload={video} onFile={onVideo} />
            <TirePhotosCard
              photos={data.photos}
              position={position}
              onPosition={choosePosition}
              kind={kind}
              onKind={setKind}
              upload={photo}
              onFile={onPhoto}
              onDelete={async (photoId) => {
                await deleteTirePhoto(apiFetch, photoId);
                await refresh(true);
              }}
            />
          </div>
          <div className="col-right" data-enter="viewer">
            <ViewerFrame
              plate={data.vehicle.license_plate}
              footer={
                <>
                  <span className="vf-stat">
                    <strong className="num">{danos.length}</strong> daños 360°
                  </span>
                  <span className="vf-stat">
                    <strong className="num">{photographed}/4</strong> ruedas con foto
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
              />
            </ViewerFrame>
          </div>
        </main>
      )}
    </div>
  );
}
