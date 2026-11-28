import { CircleDot, FileDown, Loader2, Video } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/Button';
import { AppHeader } from '@/components/panel/AppHeader';
import { DamageList, type ListItem } from '@/components/panel/DamageList';
import { TireStatusCard } from '@/components/panel/TireStatusCard';
import { TireReviewSheet, type TireReviewResult } from '@/components/panel/TireReviewSheet';
import { VehicleDiagram } from '@/components/panel/VehicleDiagram';
import { ViewerFrame } from '@/components/panel/ViewerFrame';
import { WorkshopCard } from '@/components/panel/WorkshopCard';
import { MOCK_VEHICLES } from '@/data/mock';
import type { JobStatus, TirePosition, VehicleRecord } from '@/data/types';
import { formatKm } from '@/lib/format';
import { POSITIONS, isUneven, minDepth, tireHealth, LEGAL_MIN_MM } from '@/lib/tires';
import * as api from '@/services/rodiApi';

/** Registros de la sesión del navegador (los cambios se pierden al recargar). */
const store = new Map(MOCK_VEHICLES.map((r) => [r.vehicle.plate, structuredClone(r)]));
const PLATES = MOCK_VEHICLES.map((r) => ({ plate: r.vehicle.plate, label: `${r.vehicle.make} ${r.vehicle.model}` }));

type Job =
  | { phase: 'uploading'; progress: number }
  | { phase: 'analyzing' }
  | { phase: 'done'; count: number }
  | { phase: 'error'; message: string };

function buildItems(r: VehicleRecord): ListItem[] {
  const items: ListItem[] = [];
  for (const d of r.ficha?.danos ?? []) {
    const img = d.frame ?? d.recorte;
    items.push({
      key: `d-${d.id}`,
      kind: 'dano',
      danoId: d.id,
      zona: d.zona,
      title: d.descripcion,
      severidad: d.severidad,
      estado: d.estado,
      confianza: d.confianza,
      image: img && r.evidenceBase ? r.evidenceBase + img : null,
      t_video: d.t_video,
      note: d.grupo ? `Mismo siniestro: ${d.grupo.replace('_', ' ')}` : undefined,
    });
  }
  const anyMeasured = POSITIONS.some((p) => minDepth(r.tires[p].tread_depth) != null);
  for (const p of POSITIONS) {
    const t = r.tires[p].tread_depth;
    const min = minDepth(t);
    const zones = `Interior ${f(t.inner_mm)} · centro ${f(t.center_mm)} · exterior ${f(t.outer_mm)}`;
    const base = { kind: 'neumatico' as const, zona: p, estado: 'confirmado' as const, confianza: null, image: null, note: zones };
    if (min == null) {
      if (anyMeasured) items.push({ ...base, key: `t-${p}-none`, title: 'Dibujo sin medir', severidad: 'baja', estado: 'pendiente_verificar' });
    } else if (min < LEGAL_MIN_MM) {
      items.push({ ...base, key: `t-${p}-legal`, title: 'Dibujo bajo el mínimo legal', severidad: 'alta' });
    } else if (tireHealth(t) === 'warn' && !isUneven(t)) {
      items.push({ ...base, key: `t-${p}-prev`, title: 'Cambio preventivo de neumático', severidad: 'media' });
    }
    if (min != null && isUneven(t)) items.push({ ...base, key: `t-${p}-uneven`, title: 'Desgaste irregular', severidad: 'media' });
  }
  const order = { alta: 0, media: 1, baja: 2 };
  return items.sort((a, b) => order[a.severidad] - order[b.severidad]);

  function f(v: number | null) {
    return v == null ? 'sin medir' : `${v.toFixed(1).replace('.', ',')} mm`;
  }
}

export default function Panel() {
  const [params, setParams] = useSearchParams();
  const plate = params.get('m') && store.has(params.get('m')!) ? params.get('m')! : PLATES[0]!.plate;
  const [record, setRecord] = useState<VehicleRecord>(() => store.get(plate)!);
  const [selectedTire, setSelectedTire] = useState<TirePosition | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [tireSheet, setTireSheet] = useState(false);
  const videoInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    setRecord(store.get(plate)!);
    setSelectedTire(null);
    setOpenKey(null);
    setZoneFilter(null);
    setJob(null);
  }, [plate]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const update = (fn: (r: VehicleRecord) => VehicleRecord) => {
    const next = fn(store.get(plate)!);
    store.set(plate, next);
    setRecord(next);
  };

  const ensureSession = async (): Promise<string> => {
    const current = store.get(plate)!.session;
    if (current) return current;
    const { session } = await api.createSession(plate);
    update((r) => ({ ...r, session }));
    return session;
  };

  /* ---------- + Grabar vídeo 360° ---------- */
  const onVideo = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) return setJob({ phase: 'error', message: 'El archivo tiene que ser un vídeo.' });
    try {
      setJob({ phase: 'uploading', progress: 0 });
      const session = await ensureSession();
      const up = await api.uploadVideo(session, file, (p) => setJob({ phase: 'uploading', progress: p }));
      if (up.damage.status === 'error' || up.damage.status === 'unavailable') {
        throw new Error(up.damage.status === 'unavailable' ? 'La IA de daños 360° no está instalada en el servidor.' : 'El servidor no ha podido leer el vídeo.');
      }
      setJob({ phase: 'analyzing' });
      const started = Date.now();
      while (alive.current && Date.now() - started < 15 * 60_000) {
        await new Promise((r) => setTimeout(r, 3000));
        const st = await api.videoStatus(session, up.id);
        if (st.damage.status === 'error') throw new Error('La IA de daños 360° ha fallado con este vídeo.');
        if (st.damage.status === 'done' && st.ficha) {
          const ficha = st.ficha;
          update((r) => ({ ...r, ficha, evidenceBase: api.evidenceBaseFor(session, up.id), sample: false }));
          setJob({ phase: 'done', count: ficha.danos.length });
          return;
        }
      }
      if (alive.current) throw new Error('El análisis está tardando demasiado. Vuelve a consultarlo más tarde.');
    } catch (e) {
      if (alive.current) setJob({ phase: 'error', message: e instanceof Error ? e.message : 'No se ha podido subir el vídeo.' });
    } finally {
      if (videoInput.current) videoInput.current.value = '';
    }
  };

  /* ---------- + Revisar neumático ---------- */
  const onTireSubmit = async (tire: TirePosition, sidewall: File | null, coin: { zone: 'inner' | 'center' | 'outer'; file: File } | null) => {
    const session = await ensureSession();
    const result: TireReviewResult = { tire };
    if (sidewall) result.sidewall = await api.readSidewall(session, tire, sidewall);
    if (coin) result.coin = await api.measureCoin(session, tire, coin.zone, coin.file);
    update((r) => {
      const prev = r.tires[tire];
      const tread = { ...prev.tread_depth };
      if (result.coin) {
        tread[`${result.coin.zone}_mm` as const] = result.coin.depth_mm;
        tread.method = 'coin_reference';
      }
      return {
        ...r,
        sample: false,
        tires: {
          ...r.tires,
          [tire]: {
            ...(result.sidewall ?? prev),
            tire_id: tire,
            sidewall: result.sidewall?.sidewall ?? prev.sidewall,
            tread_depth: tread,
          },
        },
      };
    });
    setSelectedTire(tire);
    return result;
  };

  const closeSheet = useCallback(() => setTireSheet(false), []);
  const items = useMemo(() => buildItems(record), [record]);
  const danos = record.ficha?.danos ?? [];
  const pending = danos.filter((d) => d.estado === 'pendiente_verificar').length;
  const tiresToCheck = POSITIONS.filter((p) => ['warn', 'critical'].includes(tireHealth(record.tires[p].tread_depth))).length;
  const selectedDano = openKey?.startsWith('d-') ? Number(openKey.slice(2)) : null;
  const v = record.vehicle;

  const openDano = (id: number) => {
    setZoneFilter(null);
    setOpenKey(`d-${id}`);
    requestAnimationFrame(() => document.getElementById(`item-d-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const busy = job?.phase === 'uploading' || job?.phase === 'analyzing';
  const toggleTire = (p: TirePosition) => setSelectedTire((cur) => (cur === p ? null : p));
  const setJobStatus = (status: JobStatus) => update((r) => (r.job ? { ...r, job: { ...r.job, status } } : r));

  const videoBtn = (block?: boolean) => (
    <Button size="lg" block={block} icon={<Video />} onClick={() => videoInput.current?.click()} loading={busy}>
      Grabar vídeo 360°
    </Button>
  );
  const tireBtn = (block?: boolean) => (
    <Button size="lg" variant="light" block={block} icon={<CircleDot />} onClick={() => setTireSheet(true)}>
      Revisar neumático
    </Button>
  );
  const pdfBtn = record.session ? (
    <a className="btn btn-outline btn-lg" href={api.reportUrl(record.session)} target="_blank" rel="noreferrer">
      <FileDown aria-hidden /> Descargar informe PDF
    </a>
  ) : (
    <Button
      size="lg"
      variant="outline"
      icon={<FileDown />}
      disabled
      title="El informe se genera cuando el vehículo tiene una foto o un vídeo enviado a la API"
    >
      Descargar informe PDF
    </Button>
  );

  return (
    <div className="app">
      <AppHeader plates={PLATES} current={plate} onSelect={(p) => setParams({ m: p })} history={record.history}>
        <div className="vehicle-bar">
          <div className="vehicle-id">
            <h1>
              {v.make} {v.model}
            </h1>
            <p className="vehicle-sub num">
              {[v.year, v.odometer_km != null ? formatKm(v.odometer_km) : 'km sin registrar'].filter(Boolean).join(' · ')}
              {record.sample && <span className="tag-sample">Datos de demostración</span>}
            </p>
          </div>
          <div className="vehicle-actions">
            <span className="only-desktop">{videoBtn()}</span>
            <span className="only-desktop">{tireBtn()}</span>
            {pdfBtn}
          </div>
        </div>
        {job && (
          <div className={`job is-${job.phase}`} role="status">
            {job.phase === 'uploading' && (
              <>
                <span className="job-text">
                  <Loader2 className="spin" aria-hidden /> Subiendo vídeo 360°… <span className="num">{Math.round(job.progress * 100)} %</span>
                </span>
                <span className="job-bar">
                  <span style={{ width: `${job.progress * 100}%` }} />
                </span>
              </>
            )}
            {job.phase === 'analyzing' && (
              <span className="job-text">
                <Loader2 className="spin" aria-hidden /> La IA está buscando daños en el vídeo…
              </span>
            )}
            {job.phase === 'done' && <span className="job-text">Análisis terminado: {job.count} daños detectados.</span>}
            {job.phase === 'error' && <span className="job-text">{job.message}</span>}
          </div>
        )}
      </AppHeader>

      <main className="page">
        <div className="col-left">
          <TireStatusCard tires={record.tires} open={selectedTire} onToggle={toggleTire} />

          <section className="dmg-card" aria-labelledby="dmg-title">
            <div className="dmg-card-head">
              <h2 id="dmg-title">Daños 360°</h2>
              <span className="dmg-count num">
                {danos.length} {danos.length === 1 ? 'daño' : 'daños'} · {pending} por verificar
              </span>
            </div>
            {items.length === 0 && !record.ficha ? (
              <div className="empty-block">
                <p>Todavía no hay vídeo 360° de este vehículo.</p>
                <p className="empty-sub">Grábalo para que la IA marque los daños en el esquema.</p>
              </div>
            ) : (
              <DamageList
                items={items}
                openKey={openKey}
                onToggle={(k) => setOpenKey(openKey === k ? null : k)}
                zoneFilter={zoneFilter}
                onClearZone={() => setZoneFilter(null)}
              />
            )}
          </section>

          <WorkshopCard job={record.job} onStatus={setJobStatus} />
        </div>

        <div className="col-right">
          <ViewerFrame
            plate={plate}
            footer={
              <>
                <span className="vf-stat">
                  <strong className="num">{danos.length}</strong> daños 360°
                </span>
                <span className="vf-stat">
                  <strong className="num">{pending}</strong> por verificar
                </span>
                <span className="vf-stat">
                  <strong className="num">{tiresToCheck}</strong> ruedas a cambiar
                </span>
              </>
            }
          >
            <VehicleDiagram
              tires={record.tires}
              danos={danos}
              selectedTire={selectedTire}
              selectedDano={selectedDano}
              zoneFilter={zoneFilter}
              onSelectTire={toggleTire}
              onSelectDano={openDano}
              onSelectZone={(z) => {
                setZoneFilter(z);
                setOpenKey(null);
              }}
            />
          </ViewerFrame>
        </div>
      </main>

      <div className="cta-mobile">
        {videoBtn(true)}
        {tireBtn(true)}
      </div>

      <input ref={videoInput} type="file" accept="video/*" capture="environment" hidden onChange={(e) => onVideo(e.target.files?.[0])} />

      {tireSheet && <TireReviewSheet initialTire={selectedTire ?? 'front_left'} onClose={closeSheet} onSubmit={onTireSubmit} />}
    </div>
  );
}
