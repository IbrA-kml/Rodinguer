import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, MousePointerClick } from 'lucide-react';
import { evidenceUrl } from '@/ficha/api';
import { SOURCE_LABEL, fichaForSource, type DamageSource } from '@/ficha/sources';
import { fichaToMarkers } from '@/ficha/markers';
import type { DemoVideoResponse, Ficha, Zona } from '@/ficha/types';
import { unseenZones } from '@/ficha/views';
import { bodyTypeFromFicha } from '@/personalize/body';
import { DamageCard } from '@/ui/DamageCard';
import { DamageList } from '@/ui/DamageList';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { Lightbox } from '@/ui/Lightbox';
import { matchesFilter, plural, sortItems, toItems, type Filter } from '@/ui/model';
import { Personalize } from '@/ui/Personalize';
import { Sheet } from '@/ui/Sheet';
import { StatusScreen } from '@/ui/StatusScreen';
import { FilterChips, Summary } from '@/ui/Summary';
import { readParams, useFicha, type Params } from '@/ui/useFicha';
import { usePaintDetection, usePrefs } from '@/ui/usePersonalize';
import { VideoOverlay } from '@/ui/VideoOverlay';
import { ZoneCard } from '@/ui/ZoneCard';
import { ModeSwitch, type StageMode } from '@/recon/ModeSwitch';
import { ReconStage } from '@/recon/ReconStage';
import { useRecon } from '@/recon/useRecon';
import { reconFileUrl } from '@/recon/api';
import { RealCarBar, type RealCarState } from '@/recon/RealCarBar';
import { previewUrl } from '@/live/api';
import type { RealCarMode, RealCarProps, ViewerTemplate } from '@/viewer/contract';
import { findTemplate, useTemplateIndex } from '@/viewer/templates';

const Viewer3D = lazy(() => import('@/viewer/Viewer3D'));
const UploadPage = lazy(() => import('@/live/UploadPage'));
const LivePage = lazy(() => import('@/live/LivePage'));

const MAX_PAINT_SAMPLES = 6;
/** Damage analysis still running: the car without pins yet. */
const PENDING_FICHA: Ficha = { danos: [] };

/** Routes on the query string: ?nou → upload, ?s&v&live=1 → live reconstruction, else viewer. */
export default function App() {
  const params = useMemo(() => readParams(), []);
  if (params.upload) {
    return <Suspense fallback={<StatusScreen kind="loading" title="Carregant…" backHref="/demo/" />}><UploadPage /></Suspense>;
  }
  if (params.live) {
    const backHref = params.session ? `/demo/?s=${encodeURIComponent(params.session)}` : '/demo/';
    if (!params.session || !params.videoId) {
      return <StatusScreen kind="error" title="Enllaç no vàlid" message="Falta la sessió o el vídeo de la reconstrucció." backHref={backHref} />;
    }
    return (
      <Suspense fallback={<StatusScreen kind="loading" title="Carregant…" backHref={backHref} />}>
        <LivePage session={params.session} videoId={params.videoId} />
      </Suspense>
    );
  }
  return <ViewerApp params={params} />;
}

function ViewerApp({ params }: { params: Params }) {
  const [attempt, setAttempt] = useState(0);
  const state = useFicha(params, attempt);
  const backHref = params.session ? `/demo/?s=${encodeURIComponent(params.session)}` : '/demo/';
  const hosted = params.embed || params.inapp;
  // Rodi report vs damage AI (reference mode): both by default, the parent web can pick one.
  const [source, setSource] = useState<DamageSource>('tot');
  useEffect(() => {
    if (!hosted) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'rodi:source') return;
      if (e.data.source === 'tot' || e.data.source === 'rodi' || e.data.source === 'ia') setSource(e.data.source);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [hosted]);
  const iaFicha = state.kind === 'ready' ? state.video?.ficha_ia ?? null : null;
  const shownFicha = useMemo(
    () => (state.kind === 'ready' ? fichaForSource(state.ficha, iaFicha, source) : null),
    [state, iaFicha, source],
  );

  // "El teu cotxe" does not need the damage ficha: don't block it behind the damage AI.
  // Inside the Rodi web the car is shown (fitted, with its appear animation) while the damage AI
  // still runs; its pins are added in place when the ficha arrives (same component: no replay).
  if (hosted && params.mode === 'recon' && params.session && params.videoId && state.kind !== 'ready' && state.kind !== 'error') {
    return (
      <Workspace
        ficha={PENDING_FICHA}
        video={null}
        session={params.session}
        videoId={params.videoId}
        backHref={backHref}
        initialMode="recon"
        embed={params.embed}
        hosted={hosted}
      />
    );
  }
  if (params.mode === 'recon' && params.session && params.videoId && state.kind !== 'ready') {
    return <ReconOnly session={params.session} videoId={params.videoId} backHref={backHref} damagePending={state.kind !== 'error'} embed={params.embed} hosted={hosted} />;
  }
  if (state.kind === 'loading') {
    return <StatusScreen kind="loading" title="Carregant la fitxa de danys…" backHref={backHref} />;
  }
  if (state.kind === 'pending') {
    return (
      <StatusScreen
        kind="loading"
        title={state.phase === 'queued' ? 'Anàlisi de danys en cua…' : 'Analitzant danys…'}
        message="Pot trigar un minut o dos. Aquesta pàgina s'actualitza sola."
        backHref={backHref}
      />
    );
  }
  if (state.kind === 'error') {
    return (
      <StatusScreen
        kind="error"
        title="No es pot mostrar el cotxe en 3D"
        message={state.message}
        backHref={backHref}
        onRetry={state.retry ? () => setAttempt(a => a + 1) : undefined}
      />
    );
  }
  return (
    <Workspace
      ficha={shownFicha ?? state.ficha}
      sources={iaFicha ? {
        value: source,
        onChange: setSource,
        counts: { tot: state.ficha.danos.length + iaFicha.danos.length, rodi: state.ficha.danos.length, ia: iaFicha.danos.length },
      } : undefined}
      hosted={hosted}
      video={state.video}
      session={state.source === 'api' ? params.session : null}
      videoId={state.source === 'api' ? params.videoId : null}
      backHref={backHref}
      initialMode={params.mode === 'recon' && state.source === 'api' ? 'recon' : 'generic'}
      embed={params.embed}
    />
  );
}

/** Reconstruction-only view, used by ?mode=recon while the damage ficha is not available. */
function ReconOnly({ session, videoId, backHref, damagePending, embed = false, hosted = false }: { session: string; videoId: string; backHref: string; damagePending: boolean; embed?: boolean; hosted?: boolean }) {
  const recon = useRecon(session, videoId);
  // keep ?embed / ?inapp when leaving "El teu cotxe" for the damages
  const damagesHref = (() => {
    const q = new URLSearchParams(window.location.search);
    q.delete('mode');
    q.set('s', session); q.set('v', videoId);
    return `?${q.toString()}`;
  })();
  return (
    <div className={hosted ? 'app embed hosted' : 'app'}>
      <div className="stage stage-full">
        <ErrorBoundary fallback={<div className="viewer-fallback">No s'ha pogut mostrar la reconstrucció en aquest dispositiu.</div>}>
          <ReconStage
            session={session}
            videoId={videoId}
            status={recon.status}
            onRequest={recon.request}
            onShowDamages={() => window.location.assign(damagesHref)}
            damagesLabel={damagePending ? 'Veure els danys (encara analitzant…)' : 'Veure els danys'}
          />
        </ErrorBoundary>
        {!hosted && (
        <header className="topbar">
          {!embed && !hosted && (
            <a className="btn glass" href={backHref} aria-label="Tornar a la demo">
              <ArrowLeft size={20} aria-hidden="true" />
            </a>
          )}
          <div className="brand">
            <span className="brand-name">Timamfaya 3D</span>
            <span className="brand-sub">El teu cotxe</span>
          </div>
        </header>
        )}
      </div>
    </div>
  );
}

interface WorkspaceProps {
  ficha: Ficha;
  video: DemoVideoResponse | null;
  /** Both null with the sample ficha. */
  session: string | null;
  videoId: string | null;
  backHref: string;
  initialMode: StageMode;
  /** Inside the Rodi web panel: 3D only, pins reported to the parent window. */
  embed?: boolean;
  /** Inside the Rodi web (panel or 3D section): no back link, talks to the parent window. */
  hosted?: boolean;
  /** Rodi report vs damage AI switch, only for known example videos with both results. */
  sources?: { value: DamageSource; onChange: (s: DamageSource) => void; counts: Record<DamageSource, number> };
}

/** Message the Rodi web panel listens to: the damage tapped in the 3D (ficha.json id). */
export interface EmbedDamageMessage {
  type: 'rodi:dano';
  id: number | null;
}

function Workspace({ ficha, video, session, videoId, backHref, initialMode, embed = false, hosted = embed, sources }: WorkspaceProps) {
  const real = !!(session && videoId);
  const fileUrl = useMemo(
    () => (session && videoId ? (rel: string) => evidenceUrl(session, videoId, rel) : null),
    [session, videoId],
  );

  // ---- derived data ----
  const { markers, warnings } = useMemo(() => fichaToMarkers(ficha, fileUrl ?? undefined), [ficha, fileUrl]);
  useEffect(() => { if (warnings.length) console.warn('[timamfaya] markers', warnings); }, [warnings]);
  const items = useMemo(() => {
    const thumbs = new Map(markers.map(m => [m.id, m.thumbUrl ?? null]));
    return sortItems(toItems(ficha, fileUrl)).map(it => ({ ...it, crop: it.crop ?? thumbs.get(it.id) ?? null }));
  }, [ficha, fileUrl, markers]);
  const unseen = useMemo(() => unseenZones(ficha.zonas_sin_ver), [ficha]);
  const unseenSet = useMemo(() => new Set<Zona>(unseen), [unseen]);

  // ---- UI state ----
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedZone, setSelectedZone] = useState<Zona | null>(null);
  const [focusZone, setFocusZone] = useState<Zona | null>(null);
  const [highlightGroup, setHighlightGroup] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const [clip, setClip] = useState<{ t0: number; t1: number } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<StageMode>(initialMode);
  const recon = useRecon(real ? session : null, real ? videoId : null);

  // ---- "El teu cotxe" on the clean generic car fitted to the reconstruction ----
  const fit = recon.status?.status === 'done' && recon.status.align?.ok ? recon.status.align : null;
  const fitted = mode === 'recon' && !!fit && !!session && !!videoId;
  const [carModePick, setCarModePick] = useState<RealCarMode | null>(null);
  // Default: the cleaned reconstruction snapped onto the coloured model ("Combinat").
  // Inside the Rodi web the small viewer is compact (car + pins + «Model real / Model 3D»);
  // in fullscreen the parent says so and the whole "Combinat" comes back, as in the demo.
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!hosted) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === 'rodi:ui') setFull(!!e.data.full);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [hosted]);
  const compact = hosted && !full;
  const [compactPick, setCompactPick] = useState<'real' | 'model'>('real');
  // compact «Model real» = the cleaned reconstruction (Combinat at 0 %: model only in the holes)
  const carMode: RealCarMode = compact ? (compactPick === 'model' ? 'model' : 'combinat') : carModePick ?? 'combinat';
  const [overlayPick, setModelOverlay] = useState(0); // Combinat slider: 3D model over the reconstruction
  const modelOverlay = compact ? 0 : overlayPick;
  const [realState, setRealState] = useState<RealCarState>({ splat: 'loading', bake: 'loading', clean: 'loading' });
  const onRealStatus = useCallback<NonNullable<RealCarProps['onStatus']>>((part, st) => {
    setRealState(prev => (prev[part] === st ? prev : { ...prev, [part]: st }));
  }, []);
  const onBakeProgress = useCallback((f: number) => {
    const pct = Math.round(f * 100);
    setRealState(prev => (prev.bakePct === pct ? prev : { ...prev, bakePct: pct }));
  }, []);
  const onCleanProgress = useCallback((f: number) => {
    const pct = Math.round(f * 100);
    setRealState(prev => (prev.cleanPct === pct ? prev : { ...prev, cleanPct: pct }));
  }, []);
  const realCar = useMemo<RealCarProps | undefined>(
    () => (fitted && fit && session && videoId
      ? {
          splatUrl: reconFileUrl(session, videoId, (fit.car_splat ?? 0) > 500 ? 'car.splat' : 'model.splat'),
          transform: fit.splat_transform,
          mode: carMode,
          overlay: modelOverlay,
          appear: compact ? 'quick' : 'epic',
          bakeColors: carMode === 'model' || modelOverlay > 0, // paint the model only once it is shown
          slowReveal: recon.status?.source === 'precalculada',
          sfmUrl: previewUrl(session, videoId, 'sfm.json'),
          texBase: `/demo/recon/${encodeURIComponent(session)}/${encodeURIComponent(videoId)}/preview`,
          onStatus: onRealStatus,
          onProgress: onBakeProgress,
          onCleanProgress,
        }
      : undefined),
    [fitted, fit, session, videoId, carMode, modelOverlay, compact, recon.status?.source, onRealStatus, onBakeProgress, onCleanProgress],
  );
  const fitBox = fitted && fit ? fit.box_m : undefined;
  const liveHref = session && videoId ? `?s=${encodeURIComponent(session)}&v=${encodeURIComponent(videoId)}&live=1` : '';

  const visible = useMemo(() => items.filter(i => matchesFilter(i, filter)), [items, filter]);
  const visibleIds = useMemo(() => new Set(visible.map(i => i.id)), [visible]);
  // Inside the Rodi web only what the model is sure about (≥ 50 %) is pinned, like its lists;
  // a "possible" shows only while it is selected from the web.
  const possibleIds = useMemo(() => new Set(items.filter(i => i.possible).map(i => i.id)), [items]);
  const viewerMarkers = useMemo(
    () => markers.filter(m => visibleIds.has(m.id) && (!hosted || !possibleIds.has(m.id) || m.id === selectedId)),
    [markers, visibleIds, hosted, possibleIds, selectedId],
  );
  // Navigation order = what the list shows (sure first, then possibles when "Tots").
  const order = useMemo(
    () => (filter === 'all' ? [...visible.filter(i => !i.possible), ...visible.filter(i => i.possible)] : visible),
    [visible, filter],
  );
  const selected = selectedId ? items.find(i => i.id === selectedId) ?? null : null;
  const selIndex = selected ? order.findIndex(i => i.id === selected.id) : -1;
  const groupCount = selected?.d.grupo ? items.filter(i => i.d.grupo === selected.d.grupo).length : 0;

  // ---- personalisation ----
  const storageKey = `timamfaya3d:${real ? `${session}:${videoId}` : 'sample'}`;
  const [prefs, setPrefs] = usePrefs(storageKey, bodyTypeFromFicha(ficha.carroceria) ?? 'sedan');
  const paintUrls = useMemo(
    () => (fileUrl ? ficha.danos.filter(d => d.recorte).slice(0, MAX_PAINT_SAMPLES).map(d => fileUrl(d.recorte as string)) : null),
    [ficha, fileUrl],
  );
  const { detected, busy } = usePaintDetection(paintUrls);
  const paintColor = prefs.paint === 'auto' ? detected?.hex : prefs.paint;

  // ---- car template: viewer override > picked on upload > default sedan ----
  const templates = useTemplateIndex();
  const template = findTemplate(templates, [prefs.model, video?.car_model, recon.status?.car_model].find(id => !!id && templates.some(t => t.id === id)));
  const viewerTemplate = useMemo<ViewerTemplate>(
    () => ({ url: template.url, partsZones: template.partsZones }),
    [template.url, template.partsZones],
  );

  // ---- actions ----
  const scrollPanelTop = () => bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

  const select = useCallback((id: string | null) => {
    // With the fitted car the pins live in "El teu cotxe" too: keep the current view.
    if (id && !fitted) setMode('generic');
    setSelectedId(id);
    setSelectedZone(null);
    if (id) {
      const it = items.find(i => i.id === id);
      if (it) {
        setFocusZone(it.d.zona);
        if (highlightGroup && it.d.grupo !== highlightGroup) setHighlightGroup(null);
      }
      setSheetOpen(false); // phones: keep the 3D (now framing the damage) visible above the card
      requestAnimationFrame(scrollPanelTop);
    }
  }, [items, highlightGroup, fitted]);

  const onViewerSelect = useCallback((id: string | null) => {
    if (hosted && window.parent !== window) {
      const msg: EmbedDamageMessage = { type: 'rodi:dano', id: id === null ? null : Number(id) };
      window.parent.postMessage(msg, window.location.origin);
    }
    if (id === null) { setSelectedId(null); return; }
    select(id);
  }, [select, hosted]);

  // The panel asks to frame a damage picked in its own "Daños 360°" list.
  useEffect(() => {
    if (!hosted) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'rodi:focus') return;
      const id = e.data.id == null ? null : String(e.data.id);
      if (id === null) setSelectedId(null);
      else if (items.some(i => i.id === id)) select(id);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [hosted, items, select]);

  const onZoneSelect = useCallback((zona: Zona | null) => {
    setSelectedId(null);
    setSelectedZone(zona);
    if (zona) { setFocusZone(zona); requestAnimationFrame(scrollPanelTop); }
  }, []);

  const step = (delta: number) => {
    if (!order.length) return;
    const base = selIndex < 0 ? (delta > 0 ? -1 : 0) : selIndex;
    const next = order[(base + delta + order.length) % order.length];
    select(next.id);
  };

  const backToList = () => { setSelectedId(null); setSelectedZone(null); setHighlightGroup(null); };

  // Escape (outside overlays) clears the selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightbox && !clip) backToList();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, clip]);

  const closeLightbox = useCallback(() => setLightbox(null), []);
  const closeClip = useCallback(() => setClip(null), []);

  const sure = items.filter(i => !i.possible).length;
  const peek = sure
    ? plural(sure, 'dany', 'danys') + (items.length > sure ? ` · ${items.length - sure} possibles` : '')
    : items.length ? plural(items.length, 'possible dany', 'possibles danys') : 'Cap dany detectat';

  return (
    <div className={compact ? 'app embed hosted' : 'app'}>
      <div className="stage">
        {mode === 'recon' && session && videoId && !fitted ? (
          <ErrorBoundary fallback={<div className="viewer-fallback">No s'ha pogut mostrar la reconstrucció en aquest dispositiu.</div>}>
            <ReconStage session={session} videoId={videoId} status={recon.status} onRequest={recon.request} onShowDamages={() => setMode('generic')} />
          </ErrorBoundary>
        ) : (
        <ErrorBoundary fallback={<div className="viewer-fallback">No s'ha pogut carregar el visor 3D en aquest dispositiu.</div>}>
          <Suspense fallback={<div className="viewer-fallback"><Loader2 size={32} className="spin accent" aria-hidden="true" /> Carregant el model 3D…</div>}>
            <Viewer3D
              className="viewer"
              markers={viewerMarkers}
              selectedId={selectedId}
              highlightGroup={highlightGroup}
              unseenZones={unseen}
              focusZone={focusZone}
              paintColor={paintColor}
              bodyType={prefs.body}
              fitBox={fitBox}
              realCar={realCar}
              template={viewerTemplate}
              onSelect={onViewerSelect}
              onZoneSelect={onZoneSelect}
              minimal={compact}
            />
          </Suspense>
        </ErrorBoundary>
        )}

        {!compact && (
        <header className="topbar">
          {!embed && !hosted && (
            <a className="btn glass" href={backHref} aria-label="Tornar a la demo">
              <ArrowLeft size={20} aria-hidden="true" />
            </a>
          )}
          <div className="brand">
            <span className="brand-name">Timamfaya 3D</span>
            <span className="brand-sub">Rodi Motor Services</span>
          </div>
          {ficha.is_simulated && <span className="badge-sim" role="status">DADES SIMULADES</span>}
          {sources && (
            <div className="source-switch glass" role="radiogroup" aria-label="Origen dels danys">
              {(['tot', 'rodi', 'ia'] as const).map(k => (
                <button key={k} type="button" role="radio" aria-checked={sources.value === k}
                  className={sources.value === k ? 'is-on' : undefined} onClick={() => sources.onChange(k)}>
                  {SOURCE_LABEL[k]} <span className="num">{sources.counts[k]}</span>
                </button>
              ))}
            </div>
          )}
          {real && <span className="topbar-right"><ModeSwitch mode={mode} onChange={setMode} status={recon.status} /></span>}
        </header>
        )}

        {fitted && recon.status && !compact && (
          <RealCarBar mode={carMode} onMode={setCarModePick} overlay={modelOverlay} onOverlay={setModelOverlay} status={recon.status} state={realState} liveHref={liveHref} />
        )}

        {fitted && compact && (
          <div className="compact-modes" role="radiogroup" aria-label="Com es veu el cotxe">
            {([['real', 'Model real'], ['model', 'Model 3D']] as const).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={compactPick === k} className={compactPick === k ? 'is-on' : undefined} onClick={() => setCompactPick(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
        {(mode === 'generic' || fitted) && !compact && <>
        <div className="legend" aria-hidden="true">
          <span><i className="lg alta" />Alta</span>
          <span><i className="lg media" />Mitjana</span>
          <span><i className="lg baja" />Baixa</span>
          <span><i className="lg possible" />Possible</span>
          {unseen.length > 0 && <span><i className="lg unseen" />No revisat</span>}
        </div>
        <p className="hint"><MousePointerClick size={14} aria-hidden="true" /> Toca un punt o una peça</p>
        </>}
      </div>

      {!compact && (
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen} peek={peek} bodyRef={bodyRef}>
        {selected ? (
          <DamageCard
            it={selected}
            index={Math.max(0, selIndex)}
            total={order.length || 1}
            groupCount={groupCount}
            groupActive={!!selected.d.grupo && highlightGroup === selected.d.grupo}
            canPlayVideo={real}
            onBack={backToList}
            onPrev={() => step(-1)}
            onNext={() => step(1)}
            onToggleGroup={() => setHighlightGroup(g => (g === selected.d.grupo ? null : selected.d.grupo))}
            onOpenImage={(src, alt) => setLightbox({ src, alt })}
            onOpenVideo={(t0, t1) => setClip({ t0, t1 })}
          />
        ) : selectedZone ? (
          <ZoneCard
            zona={selectedZone}
            items={items.filter(i => i.d.zona === selectedZone)}
            unseen={unseenSet.has(selectedZone)}
            onPick={id => select(id)}
            onClose={backToList}
          />
        ) : (
          <>
            <Summary
              items={items}
              filtrados={ficha.filtrados ?? []}
              unseenViews={ficha.zonas_sin_ver ?? []}
              seconds={video?.damage?.seconds}
              keyframes={ficha.meta?.keyframes}
            />
            <FilterChips items={items} value={filter} onChange={setFilter} />
            <DamageList items={visible} filter={filter} selectedId={selectedId} onPick={id => select(id)} />
          </>
        )}
        <Personalize
          body={prefs.body}
          paint={prefs.paint}
          detected={detected}
          detecting={busy}
          canDetect={!!paintUrls && paintUrls.length > 0}
          onBody={b => setPrefs({ body: b })}
          onPaint={p => setPrefs({ paint: p })}
          templates={templates}
          template={template}
          onTemplate={id => setPrefs({ model: id })}
        />
      </Sheet>
      )}

      {lightbox && <Lightbox src={lightbox.src} alt={lightbox.alt} onClose={closeLightbox} />}
      {clip && session && videoId && (
        <VideoOverlay
          src={`/demo/media/${encodeURIComponent(session)}/${encodeURIComponent(videoId)}`}
          t0={clip.t0}
          t1={clip.t1}
          onClose={closeClip}
        />
      )}
    </div>
  );
}
