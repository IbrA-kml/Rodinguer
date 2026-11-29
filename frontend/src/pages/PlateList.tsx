import { ArrowLeft, Check } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { PlateBadge } from '@/components/client/ClientHeader';
import { ChalkDefs, ChalkTitle } from '@/components/chalk/Chalk';
import type { VehicleRecord } from '@/data/types';
import { acceptOrder } from '@/services/client';
import { fetchWorkshopRecords } from '@/services/inspections';

type Row = { plate: string; label: string; job: VehicleRecord['job'] };

const since = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `fa ${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `fa ${h} h` : `fa ${Math.round(h / 24)} dies`;
};

/**
 * Llista de vehicles del taller. Només hi surten els que el client ha enviat a revisió (ordre
 * oberta) i les inspeccions que ha començat el taller. A dalt, els que no té ningú (amb
 * «Accepta»); a sota, els assignats a tu i als altres mecànics.
 */
export default function PlateList() {
  const { user, apiFetch } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      fetchWorkshopRecords(apiFetch, signal)
        .then((records) =>
          setRows([
            ...new Map(
              records.map((r) => [
                r.vehicle.plate,
                { plate: r.vehicle.plate, label: `${r.vehicle.make} ${r.vehicle.model}`.trim(), job: r.job },
              ]),
            ).values(),
          ]),
        )
        .catch(() => setRows([]))
        .finally(() => setLoading(false)),
    [apiFetch],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (user?.role === 'cliente') return <Navigate to="/" replace />;

  const accept = async (row: Row) => {
    if (!row.job?.orderId) return;
    setAccepting(row.plate);
    setError(null);
    try {
      await acceptOrder(apiFetch, row.job.orderId);
      navigate(`/?${new URLSearchParams({ m: row.plate })}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No s’ha pogut acceptar.');
      setAccepting(null);
      void load();
    }
  };

  const search = query.trim().toLocaleLowerCase('ca');
  const filtered = rows.filter((item) => `${item.plate} ${item.label}`.toLocaleLowerCase('ca').includes(search));
  const unassigned = filtered.filter((r) => r.job && !r.job.mechanic);
  const mine = filtered.filter((r) => r.job?.mechanic && r.job.mine);
  const others = filtered.filter((r) => r.job?.mechanic && !r.job.mine);
  const noOrder = filtered.filter((r) => !r.job);

  const section = (title: string, list: Row[], kind: 'free' | 'mine' | 'others' | 'none', empty: string) => (
    <section className="plate-section" aria-labelledby={`plate-sec-${kind}`}>
      <h2 id={`plate-sec-${kind}`}>
        {title} <span className="plate-section-count num">{list.length}</span>
      </h2>
      {list.length === 0 ? (
        <p className="plate-section-empty">{empty}</p>
      ) : (
        <ul className="plate-page-list">
          {list.map((item) => (
            <li key={item.plate} className={kind === 'free' ? 'has-action' : undefined}>
              <Link to={`/?${new URLSearchParams({ m: item.plate })}`}>
                <PlateBadge plate={item.plate} />
                <span className="plate-row-text">
                  <span className="plate-row-label">{item.label || 'Vehicle'}</span>
                  {item.job && (
                    <span className="plate-row-meta num">
                      {item.job.orderNumber ? `Ordre ${item.job.orderNumber} · ` : ''}
                      {kind === 'others' && item.job.mechanic ? `${item.job.mechanic} · ` : ''}
                      enviat {since(item.job.queued_at)}
                    </span>
                  )}
                </span>
              </Link>
              {kind === 'free' && (
                <Button size="sm" icon={<Check />} loading={accepting === item.plate} disabled={accepting !== null} onClick={() => accept(item)}>
                  Accepta
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <main className="app plate-page">
      <ChalkDefs />
      <header className="plate-page-header">
        <Link className="btn btn-outline btn-sm" to="/"><ArrowLeft aria-hidden /> Torna a escollir</Link>
        <h1><ChalkTitle>Llista de vehicles</ChalkTitle></h1>
        <label htmlFor="plate-page-search">Cerca per matrícula o vehicle</label>
        <input id="plate-page-search" type="search" value={query}
          onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {})} />
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>S’estan carregant els vehicles…</p>
      ) : (
        <>
          {section('Sense assignar', unassigned, 'free', 'Cap vehicle pendent: quan un client enviï el seu cotxe a revisió, sortirà aquí.')}
          {section('Assignats a tu', mine, 'mine', 'Encara no has acceptat cap vehicle.')}
          {section('Assignats a altres mecànics', others, 'others', 'Cap vehicle en mans d’altres mecànics.')}
          {noOrder.length > 0 && section('Inspeccions sense ordre', noOrder, 'none', '')}
        </>
      )}
    </main>
  );
}
