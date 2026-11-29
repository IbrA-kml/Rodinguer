import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { MOCK_VEHICLES } from '@/data/mock';
import { fetchWorkshopRecords } from '@/services/inspections';

type Plate = { plate: string; label: string };

export default function PlateList() {
  const { user, apiFetch } = useAuth();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const [plates, setPlates] = useState<Plate[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetchWorkshopRecords(apiFetch, controller.signal)
      .then((records) => {
        const all = [...records, ...MOCK_VEHICLES];
        setPlates([...new Map(all.map((record) => [record.vehicle.plate, {
          plate: record.vehicle.plate,
          label: `${record.vehicle.make} ${record.vehicle.model}`.trim(),
        }])).values()]);
      })
      .catch(() => setPlates(MOCK_VEHICLES.map((record) => ({
        plate: record.vehicle.plate,
        label: `${record.vehicle.make} ${record.vehicle.model}`.trim(),
      }))))
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [apiFetch]);

  if (user?.role === 'cliente') return <Navigate to="/" replace />;
  const search = query.trim().toLocaleLowerCase('ca');
  const filtered = plates.filter((item) => `${item.plate} ${item.label}`.toLocaleLowerCase('ca').includes(search));

  return (
    <main className="app plate-page">
      <Link className="btn btn-outline btn-sm" to="/"><ArrowLeft aria-hidden /> Torna al panell</Link>
      <h1>Matrícules</h1>
      <label htmlFor="plate-page-search">Cerca per matrícula o vehicle</label>
      <input id="plate-page-search" type="search" value={query}
        onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {})} />
      {loading ? <p>S’estan carregant els vehicles…</p> : (
        <ul className="plate-page-list">
          {filtered.map((item) => (
            <li key={item.plate}>
              <Link to={`/?${new URLSearchParams({ m: item.plate })}`}>
                <span className="plate-chip">{item.plate}</span>
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!loading && filtered.length === 0 && <p>Cap matrícula coincideix.</p>}
    </main>
  );
}
