import { ChevronRight, CircleDot, Plus, RotateCcw, Video } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { ClientHeader, PlateBadge } from '@/components/client/ClientHeader';
import { RegisterVehicleSheet } from '@/components/client/RegisterVehicleSheet';
import { cx, formatKm } from '@/lib/format';
import { VEHICLE_TYPES, VIDEO_STATUS_LABEL, listVehicles, type ClientVehicle } from '@/services/client';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; vehicles: ClientVehicle[] };

const typeLabel = (t: string) => VEHICLE_TYPES.find((x) => x.value === t)?.label ?? t;

function videoLine(v: ClientVehicle): { text: string; tone: 'none' | 'wait' | 'ok' | 'bad' } {
  const j = v.last_video;
  if (!j) return { text: 'Sense vídeo 360°', tone: 'none' };
  if (j.status === 'completed')
    return { text: j.damage_count ? `360° analitzat · ${j.damage_count} ${j.damage_count === 1 ? 'dany' : 'danys'}` : '360° analitzat · sense danys', tone: j.damage_count ? 'bad' : 'ok' };
  if (j.status === 'failed') return { text: '360° sense analitzar', tone: 'bad' };
  return { text: VIDEO_STATUS_LABEL[j.status], tone: 'wait' };
}

/** "Mis vehículos": lista de coches del cliente y registro de uno nuevo. */
export default function Garage() {
  const { apiFetch, user } = useAuth();
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [sheet, setSheet] = useState(false);

  const fetchAll = useCallback(() => {
    setLoad({ state: 'loading' });
    listVehicles(apiFetch)
      .then((vehicles) => setLoad({ state: 'ok', vehicles }))
      .catch((e) => setLoad({ state: 'error', message: e instanceof Error ? e.message : 'No s’han pogut carregar els teus vehicles.' }));
  }, [apiFetch]);

  useEffect(fetchAll, [fetchAll]);
  const closeSheet = useCallback(() => setSheet(false), []);

  const count = load.state === 'ok' ? load.vehicles.length : null;
  const first = (user?.name ?? '').split(/[\s(]/)[0];

  return (
    <div className="app cl-app">
      <ClientHeader>
        <div className="vehicle-bar" data-enter="bar">
          <div className="vehicle-id">
            <h1>Els meus vehicles</h1>
            <p className="vehicle-sub">
              {count == null
                ? first
                  ? `Hola, ${first}.`
                  : 'S’estan carregant els vehicles…'
                : count === 0
                  ? 'Encara no tens cap vehicle registrat.'
                  : `${count} ${count === 1 ? 'vehicle registrat' : 'vehicles registrats'} al teu nom.`}
            </p>
          </div>
          <div className="vehicle-actions">
            <Button size="lg" icon={<Plus />} onClick={() => setSheet(true)}>
              Registra el vehicle
            </Button>
          </div>
        </div>
      </ClientHeader>

      <main className="cl-page">
        {load.state === 'loading' && (
          <ul className="cl-grid" aria-busy="true" aria-label="S’estan carregant els vehicles">
            {[0, 1, 2].map((i) => (
              <li key={i} className="cl-card cl-skeleton" aria-hidden />
            ))}
          </ul>
        )}

        {load.state === 'error' && (
          <div className="cl-state" role="alert">
            <h2>No s’han pogut carregar els teus vehicles</h2>
            <p>{load.message}</p>
            <Button variant="secondary" icon={<RotateCcw />} onClick={fetchAll}>
              Torna-ho a provar
            </Button>
          </div>
        )}

        {load.state === 'ok' && load.vehicles.length === 0 && (
          <div className="cl-state cl-empty">
            <img src="/rodi-assets/neumatico.png" alt="" width={432} height={541} className="cl-empty-tire" />
            <div className="cl-empty-text">
              <h2>Registra el teu primer vehicle</h2>
              <p>Per començar només cal la matrícula. Després, podràs gravar el vídeo 360° i fer fotos de les rodes des del mòbil.</p>
              <Button size="lg" icon={<Plus />} onClick={() => setSheet(true)}>
                Registra el vehicle
              </Button>
            </div>
          </div>
        )}

        {load.state === 'ok' && load.vehicles.length > 0 && (
          <ul className="cl-grid">
            {load.vehicles.map((v, i) => {
              const video = videoLine(v);
              const tires = Math.min(4, v.tires_photographed);
              return (
                <li key={v.id} style={{ ['--i' as string]: i }} data-enter="card">
                  <Link className="cl-card cl-vcard" to={`/vehiculos/${v.id}`}>
                    <div className="cl-vcard-top">
                      <PlateBadge plate={v.license_plate} />
                      <ChevronRight className="cl-vcard-chev" aria-hidden />
                    </div>
                    <div>
                      <h3 className="cl-vcard-name">
                        {v.make} {v.model}
                      </h3>
                      <p className="cl-vcard-meta">
                        {[v.year, typeLabel(v.vehicle_type), v.odometer_km != null ? formatKm(v.odometer_km) : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <ul className="cl-vcard-status">
                      <li className={cx('cl-status', `is-${video.tone}`)}>
                        <Video aria-hidden /> {video.text}
                      </li>
                      <li className={cx('cl-status', tires === 4 ? 'is-ok' : tires ? 'is-wait' : 'is-none')}>
                        <CircleDot aria-hidden /> {tires ? `Rodes amb foto: ${tires} de 4` : 'Sense fotos de les rodes'}
                      </li>
                    </ul>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {sheet && (
        <RegisterVehicleSheet
          onClose={closeSheet}
          onCreated={(v) => {
            setSheet(false);
            navigate(`/vehiculos/${v.id}`, { state: { justCreated: true } });
          }}
        />
      )}
    </div>
  );
}
