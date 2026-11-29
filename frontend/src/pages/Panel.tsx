import { Box, CircleCheck, CircleDot, FileDown, Loader2, Lock, Send, Video } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/Button';
import { AssistantDock } from '@/components/assistant/AssistantDock';
import { ChalkCircle, ChalkDefs, ChalkDoodle, ChalkTitle, ChalkStrike } from '@/components/chalk/Chalk';
import { AppHeader } from '@/components/panel/AppHeader';
import { PlateBadge } from '@/components/client/ClientHeader';
import { DamageList, type FoldedGroup, type ListItem } from '@/components/panel/DamageList';
import { TireStatusCard } from '@/components/panel/TireStatusCard';
import { TireReviewSheet, type TireReviewHandlers } from '@/components/panel/TireReviewSheet';
import { VehicleDiagram } from '@/components/panel/VehicleDiagram';
import { ViewerFrame } from '@/components/panel/ViewerFrame';
import { ApproveSheet } from '@/components/panel/ApproveSheet';
import { ServiceSticker } from '@/components/panel/ServiceSticker';
import type { TireAnalysis, TirePosition, VehicleRecord } from '@/data/types';
import { formatKm } from '@/lib/format';
import { IA_ID_OFFSET, SOURCE_META, damageTitle, isReference, isSure, mainSource, viewerId } from '@/lib/damageSources';
import { EMPTY_FEEDBACK, danoKey, getFeedback, reportKey, setVerdict, verdictMap, type DamageFeedback, type Verdict } from '@/services/damageFeedback';
import { POSITIONS, isUneven, minDepth, tireHealth, LEGAL_MIN_MM } from '@/lib/tires';
import * as api from '@/services/rodiApi';
import { fetchWorkshopRecords } from '@/services/inspections';
import { SolanaSeal } from '@/components/panel/SolanaSeal';
import { useAuth } from '@/auth/AuthContext';

const CHOOSER_PLATE = '__CHOOSER__';
const emptyTire = (position: TirePosition): TireAnalysis => ({
  tire_id: position, sidewall: null,
  tread_depth: { inner_mm: null, center_mm: null, outer_mm: null, method: 'not_measured' },
  requires_review: true, review_reasons: [],
});
/** Registre buit per dibuixar el panell abans d'escollir cap vehicle. */
const emptyRecord: VehicleRecord = {
  vehicle: { plate: '', make: '', model: '', year: null, odometer_km: null },
  history: [], session: null, ficha: null, evidenceBase: null, videoId: null,
  approval: null, job: null, sample: false,
  tires: {
    front_left: emptyTire('front_left'), front_right: emptyTire('front_right'),
    rear_left: emptyTire('rear_left'), rear_right: emptyTire('rear_right'),
  },
};
/** Registres de la sessió del navegador. */
const store = new Map<string, VehicleRecord>([[CHOOSER_PLATE, emptyRecord]]);
const labelOf = (r: VehicleRecord) => ({ plate: r.vehicle.plate, label: `${r.vehicle.make} ${r.vehicle.model}`.trim() });

/** Estado de la subida y el análisis del vídeo 360° de un vehículo. */
/** Fallos seguidos al consultar el análisis antes de darlo por perdido. */
const MAX_POLL_FAILURES = 5;

type VideoJob =
  | { phase: 'uploading'; progress: number }
  | { phase: 'analyzing' }
  | { phase: 'done'; count: number }
  | { phase: 'error'; message: string };

/** Daños de la IA sobre el vídeo de ejemplo (modo referencia), con su id del visor 3D (+1000). */
function iaExtra(r: VehicleRecord) {
  return isReference(r.ficha) ? (r.fichaIa?.danos ?? []).map((d) => ({ ...d, id: viewerId('ia', d.id) })) : [];
}

/** Bloque plegado de la lista: lo que el modelo detecta con < 50 % (criterio de la demo). */
const POSSIBLES = 'Possibles';

const CLIENT_GROUP = 'Afegits pel client';

function buildItems(r: VehicleRecord, fb: DamageFeedback = EMPTY_FEEDBACK): ListItem[] {
  const items: ListItem[] = [];
  const main = mainSource(r.ficha);
  const extra = iaExtra(r);
  const votes = verdictMap(fb.verdicts);
  // dos orígens (informe Rodi + IA), possibles < 50 % o danys del client: la llista va per blocs
  const grouped = extra.length > 0 || fb.reports.length > 0 || (r.ficha?.danos ?? []).some((d) => !isSure(d));
  const opinion = (key: string) => {
    const v = votes.get(key);
    return {
      verdictKey: key,
      myVerdict: v?.taller?.verdict ?? null,
      otherVerdict: v?.cliente ? { who: 'Client', verdict: v.cliente.verdict } : null,
    };
  };
  const danoItem = (d: (typeof extra)[number], source: 'rodi' | 'ia', reviewable: boolean): ListItem => {
    const img = d.frame ?? d.recorte;
    const origId = reviewable ? d.id : d.id - IA_ID_OFFSET;
    return {
      ...opinion(danoKey(r.videoId, reviewable ? main : 'ia', origId)),
      key: `d-${d.id}`,
      kind: 'dano',
      danoId: d.id,
      source,
      reviewable,
      group: grouped ? (isSure(d) ? SOURCE_META[source].label : POSSIBLES) : undefined,
      zona: d.zona,
      title: damageTitle(d),
      severidad: d.severidad,
      estado: d.estado,
      confianza: d.confianza,
      image: img && r.evidenceBase ? r.evidenceBase + img : null,
      t_video: d.t_video,
      note: d.grupo ? `Mateix sinistre: ${d.grupo.replace('_', ' ')}` : undefined,
    };
  };
  for (const d of r.ficha?.danos ?? []) items.push(danoItem(d, main, true));
  for (const d of extra) items.push(danoItem(d, 'ia', false));
  for (const rep of fb.reports) {
    const key = reportKey(rep.id);
    items.push({
      ...opinion(key),
      // el client és qui l'ha afegit: el seu «hi és» va implícit
      otherVerdict: null,
      key: `c-${rep.id}`,
      hotKey: key,
      kind: 'dano',
      zona: rep.zona,
      title: rep.descripcion,
      severidad: rep.severidad,
      estado: 'pendiente_verificar',
      confianza: null,
      image: null,
      group: CLIENT_GROUP,
      note: `Afegit per ${rep.author_name ?? 'el client'} el ${new Date(rep.created_at).toLocaleDateString('ca-ES')}.`,
    });
  }
  const anyMeasured = POSITIONS.some((p) => minDepth(r.tires[p].tread_depth) != null);
  for (const p of POSITIONS) {
    const t = r.tires[p].tread_depth;
    const min = minDepth(t);
    const zones = `Interior ${f(t.inner_mm)} · centre ${f(t.center_mm)} · exterior ${f(t.outer_mm)}`;
    const base = { kind: 'neumatico' as const, zona: p, estado: 'confirmado' as const, confianza: null, image: null, note: zones, group: grouped ? 'Pneumàtics' : undefined };
    if (min == null) {
      if (anyMeasured) items.push({ ...base, key: `t-${p}-none`, title: 'Dibuix sense mesurar', severidad: 'baja', estado: 'pendiente_verificar' });
    } else if (min < LEGAL_MIN_MM) {
      items.push({ ...base, key: `t-${p}-legal`, title: 'Dibuix per sota del mínim legal', severidad: 'alta' });
    } else if (tireHealth(t) === 'warn' && !isUneven(t)) {
      items.push({ ...base, key: `t-${p}-prev`, title: 'Canvia el pneumàtic (menys de 3 mm)', severidad: 'media' });
    } else if (tireHealth(t) === 'plan' && !isUneven(t)) {
      items.push({ ...base, key: `t-${p}-plan`, title: 'Planifica el canvi (3–4 mm)', severidad: 'baja' });
    }
    if (min != null && isUneven(t)) items.push({ ...base, key: `t-${p}-uneven`, title: 'Desgast irregular', severidad: 'media' });
  }
  const order = { alta: 0, media: 1, baja: 2 };
  const groupOrder = (i: ListItem) =>
    !grouped ? 0 : i.kind === 'neumatico' ? 4 : i.group === POSSIBLES ? 3 : i.group === CLIENT_GROUP ? 2 : i.source === 'ia' && extra.length ? 1 : 0;
  return items.sort((a, b) => groupOrder(a) - groupOrder(b) || order[a.severidad] - order[b.severidad]);

  function f(v: number | null) {
    return v == null ? 'sense mesurar' : `${v.toFixed(1).replace('.', ',')} mm`;
  }
}

export default function Panel() {
  const [params, setParams] = useSearchParams();
  const { apiFetch } = useAuth();
  const [plates, setPlates] = useState<{ plate: string; label: string }[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    let cancelled = false;
    fetchWorkshopRecords(apiFetch, controller.signal)
      .then((records) => {
        if (cancelled) return;
        for (const r of records) store.set(r.vehicle.plate, r);
        const current = records.find((r) => r.vehicle.plate === shownPlate.current);
        if (current) setRecord(current);
        setPlates(records.map(labelOf));
      })
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(timeout);
        if (!cancelled) setLoadingVehicles(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [apiFetch]);
  const requestedPlate = params.get('m');
  const isChoosing = !requestedPlate;
  const plate = plates.find((item) => item.plate === requestedPlate)?.plate ?? CHOOSER_PLATE;
  const [showEntryService, setShowEntryService] = useState(true);
  const [record, setRecord] = useState<VehicleRecord>(() => store.get(plate)!);
  const [visualize, setVisualize] = useState<{ plate: string; since: number } | null>(null);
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
    setApproveSheet(false);
    setTireSheet(false);
  }
  useEffect(() => {
    shownPlate.current = plate;
  }, [plate]);
  useEffect(() => {
    if (!loadingVehicles && requestedPlate === plate) {
      localStorage.setItem('rodi.lastVehiclePlate', plate);
    }
  }, [loadingVehicles, plate, requestedPlate]);
  const lastVehicle = plates.find((item) => item.plate === localStorage.getItem('rodi.lastVehiclePlate'));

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
    if (!file.type.startsWith('video/') && !(!file.type && /\.(mp4|mov|webm)$/i.test(file.name))) return setJob({ phase: 'error', message: 'El fitxer ha de ser un vídeo.' });
    try {
      setJob({ phase: 'uploading', progress: 0 });
      const session = await ensureSession(p);
      const up = await api.uploadVideo(session, file, (ratio) => setJob({ phase: 'uploading', progress: ratio }));
      if (up.damage.status === 'error' || up.damage.status === 'unavailable') {
        throw new Error(up.damage.status === 'unavailable' ? 'La IA de danys 360° no està instal·lada al servidor.' : 'El servidor no ha pogut llegir el vídeo.');
      }
      setJob({ phase: 'analyzing' });
      // el 3D del vídeo nou ja: «Visualitzant cotxe…» i l'animació mentre la IA busca danys
      update(p, (r) => ({ ...r, session, videoId: up.id }));
      if (alive.current && shownPlate.current === p) setVisualize({ plate: p, since: Date.now() });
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
        if (st.damage.status === 'error') throw new Error('La IA de danys 360° ha fallat amb aquest vídeo.');
        if (st.damage.status === 'done' && st.ficha) {
          const ficha = st.ficha;
          update(p, (r) => ({ ...r, ficha, evidenceBase: api.evidenceBaseFor(session, up.id), videoId: up.id, approval: null, sample: false }));
          setJob({ phase: 'done', count: ficha.danos.filter(isSure).length });
          return;
        }
      }
      if (alive.current) throw new Error('L’anàlisi triga més del previst. Torna-ho a consultar més endavant.');
    } catch (e) {
      setJob({ phase: 'error', message: e instanceof Error ? e.message : 'No s’ha pogut pujar el vídeo.' });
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
  const closeApproval = useCallback(() => setApproveSheet(false), []);
  // opinions (accepta / refuta) i danys que ha afegit el client, del vehicle a Tiger Data
  const [feedback, setFeedback] = useState<DamageFeedback>(EMPTY_FEEDBACK);
  const vehicleId = record.vehicleId ?? null;
  useEffect(() => {
    setFeedback(EMPTY_FEEDBACK);
    if (!vehicleId) return;
    const ctrl = new AbortController();
    getFeedback(apiFetch, vehicleId, ctrl.signal).then(setFeedback).catch(() => {});
    return () => ctrl.abort();
  }, [apiFetch, vehicleId]);
  // el que el taller ja havia decidit es torna a aplicar a la fitxa (per a l'aprovació)
  useEffect(() => {
    const mine = feedback.verdicts.filter((v) => v.side === 'taller');
    if (!mine.length) return;
    update(plate, (r) => {
      if (!r.ficha) return r;
      const main = mainSource(r.ficha);
      const of = (id: number) => mine.find((v) => v.dano_key === danoKey(r.videoId, main, id))?.verdict;
      const drop = r.ficha.danos.filter((d) => of(d.id) === 'refuta');
      const danos = r.ficha.danos
        .filter((d) => of(d.id) !== 'refuta')
        .map((d) => (of(d.id) === 'accepta' ? { ...d, estado: 'confirmado' as const } : d));
      if (!drop.length && danos.every((d, i) => d === r.ficha!.danos[i])) return r;
      return { ...r, ficha: { ...r.ficha, danos, descartados: [...(r.ficha.descartados ?? []), ...drop] } };
    });
  }, [feedback]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => buildItems(record, feedback), [record, feedback]);
  const clientPins = useMemo(
    () => feedback.reports.map((p) => ({ key: reportKey(p.id), zona: p.zona, u: p.u, v: p.v, label: p.descripcion })),
    [feedback.reports],
  );
  /** El taller accepta o refuta un problema: es desa i, si és de la fitxa, també la confirma o la descarta. */
  const onVerdict = (item: ListItem, verdict: Verdict | null) => {
    if (item.reviewable && item.danoId != null && verdict) reviewDano(item.danoId, verdict === 'accepta' ? 'confirmado' : 'descartado');
    if (!vehicleId || !item.verdictKey) return;
    const key = item.verdictKey;
    setVerdict(apiFetch, vehicleId, key, verdict)
      .then(({ verdict: row }) =>
        setFeedback((fb) => ({ ...fb, verdicts: [...fb.verdicts.filter((v) => !(v.dano_key === key && v.side === 'taller')), ...(row ? [row] : [])] })),
      )
      .catch(() => {});
  };
  const allDanos = record.ficha?.danos ?? [];
  // «danys» = lo que la IA ve claro (≥ 50 %) o el informe de Rodi; el resto son posibles plegados
  const danos = allDanos.filter(isSure);
  const possibles = allDanos.length - danos.length;
  // al esquema 2D: solo los claros, de la ficha principal y (modo referencia) de la IA
  const diagramDanos = useMemo(() => [...(record.ficha?.danos ?? []), ...iaExtra(record)].filter(isSure), [record]);
  const pending = allDanos.filter((d) => d.estado === 'pendiente_verificar').length;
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


  const videoBtn = (block?: boolean) => (
    <Button block={block} icon={<Video />} onClick={() => videoInput.current?.click()} loading={busy}>
      Grava un vídeo 360°
    </Button>
  );
  const tireBtn = (block?: boolean) => (
    <Button variant="light" block={block} icon={<CircleDot />} onClick={() => {
        sheetPlate.current = plate;
        setTireSheet(true);
      }}>
      Revisa el pneumàtic
    </Button>
  );
  /**
   * El informe del cliente solo existe con el OK del mecánico: antes, «Dar el OK» (bloqueado
   * mientras quede algún daño por verificar); después, el PDF y la marca de enviado.
   */
  const approveBlock = !record.session
    ? 'Primer fes les fotos de les rodes o grava un vídeo 360°.'
    : record.sample
      ? 'Els cotxes de demostració no s’envien al client.'
      : pending
        ? `Revisa abans ${pending === 1 ? 'el dany pendent' : `els ${pending} danys pendents`} (Confirma o Descarta).`
        : null;
  // deteccions de la IA (modo referencia) que el taller ha acceptat: també surten al PDF
  const acceptedExtra = items.filter((i) => i.source === 'ia' && i.reviewable === false && i.myVerdict === 'accepta' && i.danoId != null).map((i) => i.danoId!);
  const pdfOptions: api.ReportOptions = {
    accepted: [...(record.ficha?.danos ?? []).map((d) => d.id), ...acceptedExtra],
    confirmed: true,
    video: record.videoId ?? null,
    plate: record.vehicle.plate,
    vehicle: [record.vehicle.make, record.vehicle.model].filter(Boolean).join(' '),
    km: record.vehicle.odometer_km,
    order: record.job?.orderNumber ?? null,
  };
  const pdfBtn = record.approval && record.session ? (
    <span className="approve-done">
      <a className="btn btn-outline" href={api.reportUrl(record.session, pdfOptions)} target="_blank" rel="noreferrer">
        <FileDown aria-hidden /> Informe del client (PDF)
      </a>
      <span className="tag-sample approve-tag" title={`Aprovat per ${record.approval.by ?? 'el mecànic'} · ${new Date(record.approval.at).toLocaleString('ca-ES')}`}>
        <CircleCheck aria-hidden /> Enviat al client
      </span>
      <SolanaSeal key={record.session} session={record.session} />
    </span>
  ) : (
    <Button variant="outline" icon={<Send />} disabled={!!approveBlock} title={approveBlock ?? 'Revisa tots els danys per generar l’informe del client'} onClick={() => setApproveSheet(true)}>
      Aprova l’informe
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

  /** Descarta de cop tots els possibles (< 50 %) que encara estan per verificar. */
  const discardPossibles = () =>
    update(plate, (r) => {
      if (!r.ficha) return r;
      const drop = r.ficha.danos.filter((d) => !isSure(d) && d.estado === 'pendiente_verificar');
      if (!drop.length) return r;
      const ids = new Set(drop.map((d) => d.id));
      return {
        ...r,
        approval: null,
        ficha: { ...r.ficha, danos: r.ficha.danos.filter((d) => !ids.has(d.id)), descartados: [...(r.ficha.descartados ?? []), ...drop] },
      };
    });
  const pendingPossibles = allDanos.filter((d) => !isSure(d) && d.estado === 'pendiente_verificar').length;
  const folded: Record<string, FoldedGroup> = {
    [POSSIBLES]: {
      hint: 'Confiança < 50 %: el model en dubta. Revisa-ho a ull.',
      action:
        !record.sample && pendingPossibles > 0
          ? {
              label: `Refuta’ls (${pendingPossibles})`,
              onClick: () => {
                // es desen com a refutats pel taller (també surten així al client)
                if (vehicleId) items.filter((i) => i.group === POSSIBLES && i.reviewable && i.verdictKey).forEach((i) => onVerdict({ ...i, reviewable: false }, 'refuta'));
                discardPossibles();
              },
            }
          : undefined,
    },
  };

  if (loadingVehicles && requestedPlate) {
    return <main className="session-loading" role="status">S’estan carregant els vehicles…</main>;
  }
  if (requestedPlate && !plates.some((item) => item.plate === requestedPlate)) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className={`app${isChoosing ? ' is-choosing' : ''}`}>
      <AppHeader
        plates={plates}
        current={isChoosing ? null : plate}
        onSelect={(p) => { setShowEntryService(false); setParams({ m: p }); }}
        history={record.history}
        reviewStatus={record.approval ? 'Informe aprovat' : pending ? 'Pendent de verificar' : record.session ? 'Pendent d’aprovació' : 'Sense revisió'}
      >

        {isChoosing ? (
          <div className="vehicle-bar chooser-bar">
            <div className="chooser-content">
              <h1><ChalkTitle>Escull vehicle</ChalkTitle></h1>
              {lastVehicle && (
                <Link
                  className="sticker chooser-sticker"
                  to={`/?${new URLSearchParams({ m: lastVehicle.plate })}`}
                  aria-label={`Últim vehicle al qual has accedit: ${lastVehicle.plate} ${lastVehicle.label}`}
                >
                  <span className="sticker-head">Últim vehicle</span>
                  <PlateBadge plate={lastVehicle.plate} />
                  <span className="sticker-hand">{lastVehicle.label || 'Vehicle'}</span>
                  <span className="sticker-meta">Toca per tornar-hi</span>
                </Link>
              )}
              <Link className="chooser-all" to="/matricules">Llista de vehicles</Link>
            </div>
            <div className="vehicle-actions chooser-actions">
              <span className="only-desktop"><Button icon={<Video />} disabled>Grava un vídeo 360°</Button></span>
              <span className="only-desktop"><Button variant="light" icon={<CircleDot />} disabled>Revisa el pneumàtic</Button></span>
              <Button variant="outline" icon={<Send />} disabled>Aprova l’informe</Button>
            </div>
          </div>
        ) : <div className="vehicle-bar">
          <div className="vehicle-head">
            <div className="vehicle-id">
              <h1>
                {/* Si falta el modelo (datos reales incompletos), lo que haya va en grande */}
                {v.model?.trim() && v.make?.trim() && <span className="vehicle-make">{v.make}</span>}
                <span className="vehicle-model">{v.model?.trim() || v.make?.trim() || 'Vehicle'}</span>
              </h1>
              <p className="vehicle-sub num">
                {/* año y km apuntados a mano, como en la ficha del taller */}
                <span className="vehicle-hand">
                  {[v.year, v.odometer_km != null ? formatKm(v.odometer_km) : 'km sense registrar'].filter(Boolean).join(' · ')}
                </span>
                {record.sample && <span className="tag-sample">Dades de demostració</span>}
              </p>
            </div>
            {showEntryService && <ServiceSticker last={record.history[0]} />}
          </div>
          <div className="vehicle-actions">
            <span className="only-desktop">{videoBtn()}</span>
            <span className="only-desktop">{tireBtn()}</span>
            <Link className="btn btn-light" to={`/model-3d?m=${encodeURIComponent(plate)}`}>
              <Box aria-hidden /> Model 3D
            </Link>
            {pdfBtn}
          </div>
        </div>}
        {videoJob && (
          <div className={`job is-${videoJob.phase}`} role="status">
            {videoJob.phase === 'uploading' && (
              <>
                <span className="job-text">
                  <Loader2 className="spin" aria-hidden /> S’està pujant el vídeo 360°… <span className="num">{Math.round(videoJob.progress * 100)} %</span>
                </span>
                <span className="job-bar">
                  <span style={{ width: `${videoJob.progress * 100}%` }} />
                </span>
              </>
            )}
            {videoJob.phase === 'analyzing' && (
              <span className="job-text">
                <Loader2 className="spin" aria-hidden /> La IA està cercant danys al vídeo…
              </span>
            )}
            {videoJob.phase === 'done' && <span className="job-text">Anàlisi acabada: {videoJob.count} danys detectats.</span>}
            {videoJob.phase === 'error' && <span className="job-text">{videoJob.message}</span>}
          </div>
        )}
      </AppHeader>

      <main className="page" aria-label={isChoosing ? 'Previsualització del panell del vehicle' : undefined}
        ref={(node) => { node?.toggleAttribute('inert', isChoosing); }}>
        <div className="col-left">
          <div className="strike-wrap">
            <TireStatusCard tires={record.tires} open={selectedTire} onToggle={toggleTire} />
            {isChoosing && <ChalkStrike />}
          </div>

          <div className="strike-wrap">
          <section className="dmg-card" aria-labelledby="dmg-title">
            <div className="dmg-card-head">
              <h2 id="dmg-title">
                <ChalkTitle>Danys 360°</ChalkTitle>
              </h2>
              <span className="dmg-count num">
                {danos.length} {danos.length === 1 ? 'dany' : 'danys'}
                {possibles > 0 && ` + ${possibles} ${possibles === 1 ? 'possible' : 'possibles'}`} · {pending} per verificar
              </span>
            </div>
            {items.length === 0 && !record.ficha ? (
              <div className="empty-block">
                <ChalkDoodle kind="camera" />
                <p>Encara no hi ha cap vídeo 360° d’aquest vehicle.</p>
                <p className="empty-sub">Grava’l perquè la IA marqui els danys a l’esquema.</p>
              </div>
            ) : (
              <>
              {record.approval && (
                <p className="locked-note">
                  <Lock aria-hidden /> Revisió tancada: l’informe ja s’ha enviat al client i els danys no es poden modificar.
                </p>
              )}
              <DamageList
                items={items}
                openKey={openKey}
                onToggle={(k) => setOpenKey(openKey === k ? null : k)}
                zoneFilter={zoneFilter}
                onClearZone={() => setZoneFilter(null)}
                hot={hot}
                onHot={setHot}
                onVerdict={record.sample || record.approval ? undefined : onVerdict}
                folded={record.approval ? { [POSSIBLES]: { hint: folded[POSSIBLES].hint } } : folded}
              />
              </>
            )}
          </section>
          {isChoosing && <ChalkStrike />}
          </div>
        </div>

        <div className="col-right strike-wrap">
          {isChoosing && <ChalkStrike />}
          <ViewerFrame
            key={plate}
            plate={isChoosing ? '' : plate}
            session={record.session}
            videoId={record.videoId ?? null}
            onDano={openDano}
            focusDano={selectedDano}
            visualizeSince={visualize?.plate === plate ? visualize.since : null}
            footer={
              <>
                <span className="vf-stat">
                  <strong className="num">{danos.length}</strong> danys 360°
                </span>
                <span className="vf-stat">
                  <strong className="num">{pending}</strong> per verificar
                </span>
                <span className="vf-stat">
                  <strong className="num chalk-mark">
                    {tiresToCheck}
                    {tiresToCheck > 0 && <ChalkCircle tone="red" />}
                  </strong>{' '}
                  <span className="vf-after-mark">rodes per canviar</span>
                </span>
              </>
            }
          >
            <VehicleDiagram
              tires={record.tires}
              danos={diagramDanos}
              clientPins={clientPins}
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

      {!isChoosing && <div className="cta-mobile">
        {videoBtn(true)}
        {tireBtn(true)}
      </div>}

      <input ref={videoInput} type="file" accept="video/*" capture="environment" hidden onChange={(e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        void onVideo(file);
      }} />

      {!isChoosing && <AssistantDock record={record} />}
      <ChalkDefs />

      {approveSheet && (
        <ApproveSheet
          record={record}
          acceptedExtra={acceptedExtra}
          onClose={closeApproval}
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
