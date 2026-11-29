import { CircleCheck, CircleDot, FileDown, Loader2, Send, Video } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/Button';
import { AssistantDock } from '@/components/assistant/AssistantDock';
import { ChalkCircle, ChalkDefs, ChalkDoodle, ChalkTitle } from '@/components/chalk/Chalk';
import { AppHeader } from '@/components/panel/AppHeader';
import { DamageList, type ListItem } from '@/components/panel/DamageList';
import { ServiceSticker } from '@/components/panel/ServiceSticker';
import { TireStatusCard } from '@/components/panel/TireStatusCard';
import { TireReviewSheet, type TireReviewHandlers } from '@/components/panel/TireReviewSheet';
import { VehicleDiagram } from '@/components/panel/VehicleDiagram';
import { ViewerFrame } from '@/components/panel/ViewerFrame';
import { ApproveSheet } from '@/components/panel/ApproveSheet';
import { WorkshopList } from '@/components/panel/WorkshopList';
import { WorkshopCard } from '@/components/panel/WorkshopCard';
import { MOCK_VEHICLES } from '@/data/mock';
import type { JobStatus, TirePosition, VehicleRecord } from '@/data/types';
import { formatKm } from '@/lib/format';
import { playLoginEntrance, playVehicleSwitch } from '@/lib/motion';
import { POSITIONS, isUneven, minDepth, tireHealth, LEGAL_MIN_MM } from '@/lib/tires';
import * as api from '@/services/rodiApi';
import { fetchWorkshopRecords } from '@/services/inspections';
import { SolanaSeal } from '@/components/panel/SolanaSeal';
import { useAuth } from '@/auth/AuthContext';

/** Registros de la sesión del navegador (los cambios se pierden al recargar). */
const store = new Map(MOCK_VEHICLES.map((r) => [r.vehicle.plate, structuredClone(r)]));
const labelOf = (r: VehicleRecord) => ({ plate: r.vehicle.plate, label: `${r.vehicle.make} ${r.vehicle.model}`.trim() });
/** Coches de demostración; las inspecciones de Tiger Data se añaden delante al cargar el panel. */
const MOCK_PLATES = MOCK_VEHICLES.map(labelOf);

/** Estado de la subida y el análisis del vídeo 360° de un vehículo. */
/** Fallos seguidos al consultar el análisis antes de darlo por perdido. */
const MAX_POLL_FAILURES = 5;

type VideoJob =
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
      items.push({ ...base, key: `t-${p}-prev`, title: 'Cambiar neumático (menos de 3 mm)', severidad: 'media' });
    } else if (tireHealth(t) === 'plan' && !isUneven(t)) {
      items.push({ ...base, key: `t-${p}-plan`, title: 'Planificar el cambio (3–4 mm)', severidad: 'baja' });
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
  const { apiFetch } = useAuth();
  /** Inspecciones reales (Tiger Data) primero; luego los coches de demostración. */
  const [plates, setPlates] = useState(MOCK_PLATES);
  const [workshopState, setWorkshopState] = useState<'loading' | 'ready' | 'incomplete'>('loading');
  useEffect(() => {
    let cancelled = false;
    fetchWorkshopRecords(apiFetch)
      .then(({ records, incomplete }) => {
        if (cancelled) return;
        for (const r of records) store.set(r.vehicle.plate, r);
        const current = records.find((r) => r.vehicle.plate === shownPlate.current);
        if (current) setRecord(current);
        setWorkshopState(incomplete ? 'incomplete' : 'ready');
        const real = records.map(labelOf);
        setPlates([...real, ...MOCK_PLATES.filter((m) => !real.some((x) => x.plate === m.plate))]);
        if (real.length && !params.get('m')) setParams({ m: real[0]!.plate }, { replace: true });
      })
      .catch(() => {
        if (!cancelled) setWorkshopState('incomplete');
      });
    return () => {
      cancelled = true;
    };
    // una carga al entrar al panel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const plate = params.get('m') && store.has(params.get('m')!) ? params.get('m')! : plates[0]!.plate;
  const [record, setRecord] = useState<VehicleRecord>(() => store.get(plate)!);
  /** Elemento "caliente" (hover o foco) compartido por la lista y el esquema: `d-<id>` o `t-<rueda>`. */
  const [hot, setHot] = useState<string | null>(null);
  const [selectedTire, setSelectedTire] = useState<TirePosition | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  /** Un análisis por matrícula: si se cambia de coche, el del anterior sigue y guarda su resultado. */
  const [videoJobs, setVideoJobs] = useState<Record<string, VideoJob>>({});
  const videoJob = videoJobs[plate] ?? null;
  const setVideoJob = (p: string, j: VideoJob) => setVideoJobs((all) => ({ ...all, [p]: j }));
  const [tireSheet, setTireSheet] = useState(false);
  const [approveSheet, setApproveSheet] = useState(false);
  const videoInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  /** Matrícula en pantalla, para que las respuestas tardías no pinten el coche equivocado. */
  const shownPlate = useRef(plate);

  // Al cambiar de matrícula se cambia el registro en el mismo render (sin pintar
  // un fotograma del coche anterior con la matrícula nueva).
  const [shownFor, setShownFor] = useState(plate);
  if (shownFor !== plate) {
    setShownFor(plate);
    setRecord(store.get(plate)!);
    setSelectedTire(null);
    setOpenKey(null);
    setZoneFilter(null);
    setHot(null);
  }
  useEffect(() => {
    shownPlate.current = plate;
  }, [plate]);

  // Entrada: al llegar del login se monta todo el panel; al cambiar de coche, solo el contenido.
  const rootRef = useRef<HTMLDivElement>(null);
  /** Última matrícula animada: evita repetir la entrada (StrictMode ejecuta los efectos dos veces en desarrollo). */
  const animatedPlate = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!rootRef.current || animatedPlate.current === plate) return;
    const first = animatedPlate.current === null;
    animatedPlate.current = plate;
    if (first) playLoginEntrance(rootRef.current);
    else playVehicleSwitch(rootRef.current);
  }, [plate]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** Guarda el cambio en el registro de `p` y solo lo pinta si ese coche sigue en pantalla. */
  const update = (p: string, fn: (r: VehicleRecord) => VehicleRecord) => {
    const next = fn(store.get(p)!);
    store.set(p, next);
    if (!alive.current) return;
    if (shownPlate.current === p) setRecord(next);
    else if (next.workshop) setPlates((current) => [...current]);
  };

  const ensureSession = async (p: string): Promise<string> => {
    const current = store.get(p)!.session;
    if (current) return current;
    // vehículo registrado por un cliente: la misma sesión de IA a la que van sus fotos
    let session: string | null = null;
    if (!store.get(p)!.sample) {
      const r = await apiFetch('/api/inspections/vehicle-session', { method: 'POST', body: JSON.stringify({ plate: p }) }).catch(() => null);
      if (r?.ok) session = ((await r.json()) as { session: string }).session;
    }
    session ??= (await api.createSession(p)).session;
    update(p, (r) => ({ ...r, session }));
    return session;
  };

  /* ---------- + Grabar vídeo 360° ---------- */
  const onVideo = async (file: File | undefined) => {
    if (!file) return;
    const p = plate;
    const setJob = (j: VideoJob) => alive.current && setVideoJob(p, j);
    if (!file.type.startsWith('video/')) return setJob({ phase: 'error', message: 'El archivo tiene que ser un vídeo.' });
    try {
      setJob({ phase: 'uploading', progress: 0 });
      const session = await ensureSession(p);
      const up = await api.uploadVideo(session, file, (ratio) => setJob({ phase: 'uploading', progress: ratio }));
      if (up.damage.status === 'error' || up.damage.status === 'unavailable') {
        throw new Error(up.damage.status === 'unavailable' ? 'La IA de daños 360° no está instalada en el servidor.' : 'El servidor no ha podido leer el vídeo.');
      }
      setJob({ phase: 'analyzing' });
      const started = Date.now();
      let failures = 0;
      while (alive.current && Date.now() - started < 15 * 60_000) {
        await new Promise((r) => setTimeout(r, 3000));
        let st: api.VideoStatus;
        try {
          st = await api.videoStatus(session, up.id);
          failures = 0;
        } catch (e) {
          // Un corte de red puntual no cancela el análisis: la IA sigue en el servidor.
          if (++failures >= MAX_POLL_FAILURES) throw e;
          continue;
        }
        if (st.damage.status === 'error') throw new Error('La IA de daños 360° ha fallado con este vídeo.');
        if (st.damage.status === 'done' && st.ficha) {
          const ficha = st.ficha;
          update(p, (r) => ({ ...r, ficha, evidenceBase: api.evidenceBaseFor(session, up.id), videoId: up.id, sample: false }));
          setJob({ phase: 'done', count: ficha.danos.length });
          return;
        }
      }
      if (alive.current) throw new Error('El análisis está tardando demasiado. Vuelve a consultarlo más tarde.');
    } catch (e) {
      setJob({ phase: 'error', message: e instanceof Error ? e.message : 'No se ha podido subir el vídeo.' });
    } finally {
      if (videoInput.current) videoInput.current.value = '';
    }
  };

  /* ---------- + Revisar neumático ---------- */
  /**
   * Flanco en ráfaga y profundidad por surcos (como la demo del taller). Cada resultado se
   * guarda en el servidor al momento; aquí solo se pinta en el coche que estaba en pantalla
   * al abrir la hoja, aunque luego se cambie de coche.
   */
  const updateRef = useRef(update);
  updateRef.current = update;
  const ensureRef = useRef(ensureSession);
  ensureRef.current = ensureSession;
  const sheetPlate = useRef(plate);
  const tireHandlers = useMemo<TireReviewHandlers>(
    () => ({
      getSession: () => ensureRef.current(sheetPlate.current),
      onSidewall: (tire, analysis, copiedTo) => {
        const p = sheetPlate.current;
        updateRef.current(p, (r) => {
          const tires = { ...r.tires };
          tires[tire] = { ...analysis, tire_id: tire, tread_depth: r.tires[tire].tread_depth };
          // el servidor copia medida y marca a las ruedas sin lectura propia; el DOT no (cada una el suyo)
          for (const t of copiedTo) {
            const sw = analysis.sidewall ? { ...analysis.sidewall, dot: null } : null;
            tires[t] = { ...r.tires[t], sidewall: sw };
          }
          return { ...r, sample: false, approval: null, tires };
        });
        if (alive.current && shownPlate.current === p) setSelectedTire(tire);
      },
      onTread: (tire, tread) => {
        const p = sheetPlate.current;
        updateRef.current(p, (r) => ({ ...r, sample: false, approval: null, tires: { ...r.tires, [tire]: { ...r.tires[tire], tread_depth: tread } } }));
        if (alive.current && shownPlate.current === p) setSelectedTire(tire);
      },
    }),
    [],
  );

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

  const busy = videoJob?.phase === 'uploading' || videoJob?.phase === 'analyzing';
  const toggleTire = (p: TirePosition) => setSelectedTire((cur) => (cur === p ? null : p));
  const setWorkStatus = (status: JobStatus) => update(plate, (r) => (r.job ? { ...r, job: { ...r.job, status } } : r));

  const videoBtn = (block?: boolean) => (
    <Button block={block} icon={<Video />} onClick={() => videoInput.current?.click()} loading={busy}>
      Grabar vídeo 360°
    </Button>
  );
  const tireBtn = (block?: boolean) => (
    <Button variant="light" block={block} icon={<CircleDot />} onClick={() => {
        sheetPlate.current = plate;
        setTireSheet(true);
      }}>
      Revisar neumático
    </Button>
  );
  /**
   * El informe del cliente solo existe con el OK del mecánico: antes, «Dar el OK» (bloqueado
   * mientras quede algún daño por verificar); después, el PDF y la marca de enviado.
   */
  const approveBlock = !record.session
    ? 'Primero haz las fotos de las ruedas o el vídeo 360°.'
    : record.sample
      ? 'Los coches de demostración no se envían al cliente.'
      : pending
        ? `Revisa antes ${pending === 1 ? 'el daño pendiente' : `los ${pending} daños pendientes`} (Confirmar o Descartar).`
        : null;
  const pdfBtn = record.approval && record.session ? (
    <span className="approve-done">
      <a className="btn btn-outline" href={api.reportUrl(record.session)} target="_blank" rel="noreferrer">
        <FileDown aria-hidden /> Informe del cliente (PDF)
      </a>
      <span className="tag-sample approve-tag" title={`OK de ${record.approval.by ?? 'el mecánico'} · ${new Date(record.approval.at).toLocaleString('es-ES')}`}>
        <CircleCheck aria-hidden /> Enviado al cliente
      </span>
      <SolanaSeal key={record.session} session={record.session} />
    </span>
  ) : (
    <Button variant="outline" icon={<Send />} disabled={!!approveBlock} title={approveBlock ?? 'Revisado todo: genera el informe del cliente'} onClick={() => setApproveSheet(true)}>
      Dar el OK al informe
    </Button>
  );

  const reviewDano = (id: number, decision: 'confirmado' | 'descartado') =>
    update(plate, (r) => {
      if (!r.ficha) return r;
      const d = r.ficha.danos.find((x) => x.id === id);
      if (!d) return r;
      const danos =
        decision === 'confirmado'
          ? r.ficha.danos.map((x) => (x.id === id ? { ...x, estado: 'confirmado' as const } : x))
          : r.ficha.danos.filter((x) => x.id !== id);
      const descartados = decision === 'descartado' ? [...(r.ficha.descartados ?? []), d] : r.ficha.descartados;
      // cambiar la revisión después del OK obliga a darlo otra vez
      return { ...r, approval: null, ficha: { ...r.ficha, danos, descartados } };
    });

  return (
    <div className="app" ref={rootRef}>
      <AppHeader
        plates={plates}
        current={plate}
        onSelect={(p) => setParams({ m: p })}
        history={record.history}
        workshop={record.job && <WorkshopCard job={record.job} onStatus={setWorkStatus} />}
      >
        <WorkshopList
          records={plates.map(({ plate: listedPlate }) => store.get(listedPlate)!)}
          current={plate}
          onSelect={(p) => setParams({ m: p })}
          loading={workshopState === 'loading'}
          incomplete={workshopState === 'incomplete'}
        />
        <div className="vehicle-bar">
          <div className="vehicle-head">
            <div className="vehicle-id">
              <h1>
                {/* Si falta el modelo (datos reales incompletos), lo que haya va en grande */}
                {v.model?.trim() && v.make?.trim() && <span className="vehicle-make">{v.make}</span>}
                <span className="vehicle-model">{v.model?.trim() || v.make?.trim() || 'Vehículo'}</span>
              </h1>
              <p className="vehicle-sub num">
                {/* año y km apuntados a mano, como en la ficha del taller */}
                <span className="vehicle-hand">
                  {[v.year, v.odometer_km != null ? formatKm(v.odometer_km) : 'km sin registrar'].filter(Boolean).join(' · ')}
                </span>
                {record.sample && <span className="tag-sample">Datos de demostración</span>}
              </p>
            </div>
            <ServiceSticker last={record.history[0]} />
          </div>
          <div className="vehicle-actions">
            <span className="only-desktop">{videoBtn()}</span>
            <span className="only-desktop">{tireBtn()}</span>
            {pdfBtn}
          </div>
        </div>
        {videoJob && (
          <div className={`job is-${videoJob.phase}`} role="status">
            {videoJob.phase === 'uploading' && (
              <>
                <span className="job-text">
                  <Loader2 className="spin" aria-hidden /> Subiendo vídeo 360°… <span className="num">{Math.round(videoJob.progress * 100)} %</span>
                </span>
                <span className="job-bar">
                  <span style={{ width: `${videoJob.progress * 100}%` }} />
                </span>
              </>
            )}
            {videoJob.phase === 'analyzing' && (
              <span className="job-text">
                <Loader2 className="spin" aria-hidden /> La IA está buscando daños en el vídeo…
              </span>
            )}
            {videoJob.phase === 'done' && <span className="job-text">Análisis terminado: {videoJob.count} daños detectados.</span>}
            {videoJob.phase === 'error' && <span className="job-text">{videoJob.message}</span>}
          </div>
        )}
      </AppHeader>

      <main className="page">
        <div className="col-left">
          <TireStatusCard tires={record.tires} open={selectedTire} onToggle={toggleTire} />

          <section className="dmg-card" aria-labelledby="dmg-title">
            <div className="dmg-card-head">
              <h2 id="dmg-title">
                <ChalkTitle>Daños 360°</ChalkTitle>
              </h2>
              <span className="dmg-count num">
                {danos.length} {danos.length === 1 ? 'daño' : 'daños'} · {pending} por verificar
              </span>
            </div>
            {items.length === 0 && !record.ficha ? (
              <div className="empty-block">
                <ChalkDoodle kind="camera" />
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
                hot={hot}
                onHot={setHot}
                onReview={record.sample ? undefined : reviewDano}
              />
            )}
          </section>
        </div>

        <div className="col-right">
          <ViewerFrame
            plate={plate}
            session={record.session}
            videoId={record.videoId ?? null}
            onDano={openDano}
            focusDano={selectedDano}
            bay={record.job?.bay ?? null}
            footer={
              <>
                <span className="vf-stat">
                  <strong className="num">{danos.length}</strong> daños 360°
                </span>
                <span className="vf-stat">
                  <strong className="num">{pending}</strong> por verificar
                </span>
                <span className="vf-stat">
                  <strong className="num chalk-mark">
                    {tiresToCheck}
                    {tiresToCheck > 0 && <ChalkCircle tone="red" />}
                  </strong>{' '}
                  <span className="vf-after-mark">ruedas a cambiar</span>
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
              hot={hot}
              onHot={setHot}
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

      <AssistantDock record={record} />
      <ChalkDefs />

      {approveSheet && (
        <ApproveSheet
          record={record}
          onClose={() => setApproveSheet(false)}
          onApproved={(a) => {
            update(plate, (r) => ({ ...r, approval: a }));
            setApproveSheet(false);
          }}
        />
      )}
      {tireSheet && <TireReviewSheet initialTire={selectedTire ?? 'front_left'} onClose={closeSheet} handlers={tireHandlers} />}
    </div>
  );
}
