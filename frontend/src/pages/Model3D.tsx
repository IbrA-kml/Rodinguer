import { AlertTriangle, ArrowLeft, Box, ChevronDown, Loader2, Maximize2, Minimize2, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { PlateBadge } from '@/components/client/ClientHeader';
import { zoneName } from '@/components/panel/VehicleDiagram';
import type { Ficha, Severidad } from '@/data/types';
import { SOURCE_META, damageTitle, fromViewerId, isReference, isSure, mainSource, pct, viewerId, type DamageSource } from '@/lib/damageSources';
import { cx } from '@/lib/format';
import { useFullscreen } from '@/lib/useFullscreen';
import { getVehicle } from '@/services/client';
import { fetchWorkshopRecords } from '@/services/inspections';
import { evidenceBaseFor } from '@/services/rodiApi';

/**
 * Secció «Model 3D»: la web de Timamfaya (render-WOW) sencera, en un iframe a pantalla gran o
 * completa, amb els danys del vehicle al costat. Els danys tenen dos orígens que van per
 * separat però es veuen junts: l'informe de Rodi (vídeo d'exemple reconegut) i la IA 360°.
 *   /model-3d?m=<matrícula>   des del panell del taller
 *   /model-3d?v=<id vehicle>  des de la fitxa del client
 */
const VIEWER_URL = (import.meta.env.VITE_MARC_3D_URL || '/demo/3d/').trim();

type Filter = 'tot' | DamageSource;

interface Car {
  plate: string;
  title: string;
  session: string | null;
  videoId: string | null;
  ficha: Ficha | null;
  fichaIa: Ficha | null;
  evidenceBase: string | null;
  backHref: string;
  backLabel: string;
}

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'missing' } | { state: 'ok'; car: Car };

interface Row {
  key: number; // id al visor 3D
  source: DamageSource;
  title: string;
  zona: string;
  severidad: Severidad;
  confianza: number;
  sure: boolean;
  image: string | null;
}

const SEV: Record<Severidad, string> = { alta: 'Alta', media: 'Mitjana', baja: 'Baixa' };

function rowsFor(car: Car): Row[] {
  const main = mainSource(car.ficha);
  const toRows = (f: Ficha | null, source: DamageSource, shift: boolean): Row[] =>
    (f?.danos ?? []).map((d) => {
      const img = d.recorte ?? d.frame;
      return {
        key: shift ? viewerId('ia', d.id) : d.id,
        source,
        title: damageTitle(d),
        zona: d.zona,
        severidad: d.severidad,
        confianza: d.confianza,
        sure: isSure(d),
        image: img && car.evidenceBase ? car.evidenceBase + img : null,
      };
    });
  // ficha principal: ids tal qual al visor; la de la IA (modo referencia) amb +1000
  return [...toRows(car.ficha, main, false), ...(main === 'rodi' ? toRows(car.fichaIa, 'ia', true) : [])];
}

export default function Model3D() {
  const [params] = useSearchParams();
  const { apiFetch } = useAuth();
  const plateParam = params.get('m');
  const vehicleParam = params.get('v');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoad({ state: 'loading' });
    const done = (l: Load) => !ctrl.signal.aborted && setLoad(l);
    const fail = (e: unknown) => done({ state: 'error', message: e instanceof Error ? e.message : 'No s’ha pogut carregar el vehicle.' });
    if (vehicleParam) {
      getVehicle(apiFetch, vehicleParam)
        .then(({ vehicle, ai }) =>
          done({
            state: 'ok',
            car: {
              plate: vehicle.license_plate,
              title: [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' '),
              session: ai?.session ?? null,
              videoId: ai?.videoId ?? null,
              ficha: ai?.ficha ?? null,
              fichaIa: ai?.ficha_ia ?? null,
              evidenceBase: ai?.session && ai.videoId ? evidenceBaseFor(ai.session, ai.videoId) : null,
              backHref: `/vehiculos/${vehicleParam}`,
              backLabel: 'Torna al vehicle',
            },
          }),
        )
        .catch(fail);
    } else if (plateParam) {
      fetchWorkshopRecords(apiFetch, ctrl.signal)
        .then((records) => {
          const r = records.find((x) => x.vehicle.plate === plateParam);
          if (!r) return done({ state: 'missing' });
          done({
            state: 'ok',
            car: {
              plate: r.vehicle.plate,
              title: [r.vehicle.make, r.vehicle.model, r.vehicle.year].filter(Boolean).join(' '),
              session: r.session,
              videoId: r.videoId ?? null,
              ficha: r.ficha,
              fichaIa: r.fichaIa ?? null,
              evidenceBase: r.evidenceBase,
              backHref: `/?m=${encodeURIComponent(r.vehicle.plate)}`,
              backLabel: 'Torna al panell',
            },
          });
        })
        .catch(fail);
    } else {
      setLoad({ state: 'missing' });
    }
    return () => ctrl.abort();
  }, [apiFetch, plateParam, vehicleParam, attempt]);

  if (load.state === 'loading') {
    return (
      <div className="m3d m3d-center" role="status">
        <Loader2 className="spin" aria-hidden />
        <p>Carregant el vehicle…</p>
      </div>
    );
  }
  if (load.state !== 'ok') {
    return (
      <div className="m3d m3d-center">
        <AlertTriangle aria-hidden />
        <p>{load.state === 'error' ? load.message : 'No hem trobat aquest vehicle.'}</p>
        <div className="m3d-center-actions">
          {load.state === 'error' && (
            <button type="button" className="btn btn-dark" onClick={() => setAttempt((a) => a + 1)}>
              <RotateCw aria-hidden /> Torna-ho a provar
            </button>
          )}
          <Link className="btn btn-secondary" to="/">
            Torna a l’inici
          </Link>
        </div>
      </div>
    );
  }
  return <Model3DView car={load.car} />;
}

function Model3DView({ car }: { car: Car }) {
  const rows = useMemo(() => rowsFor(car), [car]);
  const twoSources = isReference(car.ficha) && !!car.fichaIa;
  const [filter, setFilter] = useState<Filter>('tot');
  const [active, setActive] = useState<number | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(stage);
  const viewerOrigin = useMemo(() => new URL(VIEWER_URL, window.location.href).origin, []);

  const src = car.session && car.videoId
    ? `${VIEWER_URL}${VIEWER_URL.includes('?') ? '&' : '?'}s=${encodeURIComponent(car.session)}&v=${encodeURIComponent(car.videoId)}&mode=recon&inapp=1`
    : null;

  const post = useCallback((msg: unknown) => frame.current?.contentWindow?.postMessage(msg, viewerOrigin), [viewerOrigin]);
  // a pantalla completa el visor torna al «Combinat» sencer; si no, compacte
  useEffect(() => {
    post({ type: 'rodi:ui', full: fs.active });
  }, [fs.active, post]);

  // el visor avisa del dany tocat → es ressalta a la llista
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== viewerOrigin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type !== 'rodi:dano') return;
      const id = typeof e.data.id === 'number' ? e.data.id : null;
      setActive(id);
      if (id != null) {
        const { source } = fromViewerId(id);
        if (twoSources && filter !== 'tot' && filter !== source) setFilter('tot');
        if (rows.some((r) => r.key === id && !r.sure)) setShowMaybe(true);
        requestAnimationFrame(() => document.getElementById(`m3d-row-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [viewerOrigin, twoSources, filter, rows]);

  const pickFilter = (f: Filter) => {
    setFilter(f);
    post({ type: 'rodi:source', source: f });
  };
  const pickRow = (key: number) => {
    const next = active === key ? null : key;
    setActive(next);
    post({ type: 'rodi:focus', id: next });
  };

  const shown = filter === 'tot' ? rows : rows.filter((r) => r.source === filter);
  const groups = (['rodi', 'ia'] as const)
    .map((s) => ({ source: s, rows: shown.filter((r) => r.source === s && r.sure) }))
    .filter((g) => g.rows.length > 0);
  const maybe = shown.filter((r) => !r.sure);
  const [showMaybe, setShowMaybe] = useState(false);
  const sureCount = rows.filter((r) => r.sure).length;

  const rowView = (r: Row) => {
    const on = active === r.key;
    return (
      <li key={r.key} id={`m3d-row-${r.key}`}>
        <button type="button" className={cx('m3d-row', on && 'is-active')} aria-pressed={on} onClick={() => pickRow(r.key)}>
          {r.image ? <img src={r.image} alt="" loading="lazy" /> : <span className="m3d-noimg" aria-hidden />}
          <span className="m3d-row-text">
            <strong>{r.title}</strong>
            <span>{zoneName(r.zona)}</span>
          </span>
          <span className="m3d-row-end">
            <span className={cx('pill', `sev-${r.severidad}`)}>{SEV[r.severidad]}</span>
            {r.source === 'ia' && <span className="m3d-conf num" title="Confiança de la IA">{pct(r.confianza)}</span>}
          </span>
        </button>
        {on && r.image && (
          <a className="m3d-evidence" href={r.image} target="_blank" rel="noreferrer">
            <img src={r.image} alt={`Evidència: ${r.title} a ${zoneName(r.zona)}`} />
          </a>
        )}
      </li>
    );
  };

  return (
    <div className="m3d">
      <header className="m3d-head">
        <Link className="cl-back" to={car.backHref}>
          <ArrowLeft aria-hidden /> {car.backLabel}
        </Link>
        <div className="m3d-title">
          <h1>Model 3D</h1>
          <div className="m3d-car">
            <PlateBadge plate={car.plate} />
            {car.title && <span className="m3d-car-name">{car.title}</span>}
          </div>
        </div>
        {src && (
          <button type="button" className="btn btn-primary m3d-fs-btn" onClick={fs.toggle}>
            {fs.active ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            {fs.active ? 'Surt de pantalla completa' : 'Pantalla completa'}
          </button>
        )}
      </header>

      <main className="m3d-body">
        <div ref={stage} className={cx('m3d-stage', fs.pseudo && 'is-pseudo-fs', fs.active && 'is-fs')}>
          {src ? (
            <>
              <iframe
                ref={frame}
                className="m3d-iframe"
                title={`Model 3D del vehicle ${car.plate}`}
                src={src}
                allow="fullscreen; xr-spatial-tracking"
                allowFullScreen
                onLoad={() => {
                  post({ type: 'rodi:ui', full: fs.active });
                  if (filter !== 'tot') post({ type: 'rodi:source', source: filter });
                  if (active != null) post({ type: 'rodi:focus', id: active });
                }}
              />
              {fs.active && (
                <button type="button" className="m3d-fs-exit" onClick={fs.exit}>
                  <Minimize2 aria-hidden /> Surt
                </button>
              )}
            </>
          ) : (
            <div className="m3d-empty">
              <Box aria-hidden />
              <p>Aquest vehicle encara no té vídeo 360° analitzat.</p>
              <p className="m3d-empty-sub">El model 3D es reconstrueix a partir del vídeo i hi apareixen els danys.</p>
            </div>
          )}
        </div>

        <aside className="m3d-side" aria-labelledby="m3d-dmg-title">
          <div className="m3d-side-head">
            <h2 id="m3d-dmg-title">Danys</h2>
            <span className="m3d-total">
              <span className="num">{sureCount}</span>
              {rows.length > sureCount && <span className="m3d-total-sub"> + {rows.length - sureCount} possibles</span>}
            </span>
          </div>
          {twoSources && (
            <div className="m3d-filter" role="radiogroup" aria-label="Origen dels danys">
              {(['tot', 'rodi', 'ia'] as const).map((f) => (
                <button key={f} type="button" role="radio" aria-checked={filter === f} className={cx(filter === f && 'is-on')} onClick={() => pickFilter(f)}>
                  {f === 'tot' ? 'Tot' : SOURCE_META[f].label}
                </button>
              ))}
            </div>
          )}
          {rows.length === 0 ? (
            <p className="m3d-none">{car.ficha ? 'Cap dany detectat en el vídeo.' : 'Encara no hi ha cap anàlisi de danys.'}</p>
          ) : (
            <>
              {groups.length === 0 && <p className="m3d-none">Cap dany clar: només possibles amb confiança baixa.</p>}
              {groups.map((g) => (
                <section key={g.source} className="m3d-group">
                  {(twoSources || g.source === 'rodi') && (
                    <h3 className={cx('m3d-group-head', `is-${g.source}`)}>
                      <span className="m3d-src-dot" aria-hidden />
                      {SOURCE_META[g.source].label}
                      <span className="num">{g.rows.length}</span>
                    </h3>
                  )}
                  <ul>{g.rows.map((r) => rowView(r))}</ul>
                </section>
              ))}
              {maybe.length > 0 && (
                <section className="m3d-group m3d-maybe">
                  <button type="button" className="m3d-maybe-head" aria-expanded={showMaybe} onClick={() => setShowMaybe((v) => !v)}>
                    <span>
                      <strong>
                        Possibles <span className="num">{maybe.length}</span>
                      </strong>
                      <span>Confiança &lt; 50 %: el model en dubta. Revisa-ho a ull.</span>
                    </span>
                    <ChevronDown aria-hidden />
                  </button>
                  {showMaybe && <ul>{maybe.map((r) => rowView(r))}</ul>}
                </section>
              )}
            </>
          )}
        </aside>
      </main>
    </div>
  );
}
