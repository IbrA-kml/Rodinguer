import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { PlateBadge } from '@/components/client/ClientHeader';
import { ChalkDefs, ChalkTitle } from '@/components/chalk/Chalk';
import { PlateSearch } from '@/components/panel/PlateSearch';
import { MOCK_VEHICLES } from '@/data/mock';
import { fetchWorkshopRecords } from '@/services/inspections';

type Plate = { plate: string; label: string };

export default function PlateList() {
  const { user, apiFetch } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isChooser = location.pathname === '/';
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
  const lastPlate = localStorage.getItem('rodi.lastVehiclePlate');
  const lastVehicle = plates.find((item) => item.plate === lastPlate);

  return (
    <main className="app plate-page">
      <ChalkDefs />
      <header className="plate-page-header">
        {!isChooser && <Link className="btn btn-outline btn-sm" to="/"><ArrowLeft aria-hidden /> Torna a escollir</Link>}
        <h1><ChalkTitle>{isChooser ? 'Escull vehicle' : 'Matrícules'}</ChalkTitle></h1>
        {isChooser ? (
          <PlateSearch plates={plates} current={null} onSelect={(plate) => navigate(`/?${new URLSearchParams({ m: plate })}`)} />
        ) : (
          <>
            <label htmlFor="plate-page-search">Cerca per matrícula o vehicle</label>
            <input id="plate-page-search" type="search" value={query}
              onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {})} />
          </>
        )}
      </header>
      {isChooser && (
        <>
          {lastVehicle && (
            <section className="plate-recent" aria-label="Últim vehicle al qual has accedit">
              <h2><ChalkTitle>Últim vehicle al qual has accedit</ChalkTitle></h2>
              <Link to={`/?${new URLSearchParams({ m: lastVehicle.plate })}`}>
                <PlateBadge plate={lastVehicle.plate} />
                <span>{lastVehicle.label}</span>
              </Link>
            </section>
          )}
          <Link className="plate-all-link" to="/matricules">Veure totes les matrícules</Link>
        </>
      )}
      {!isChooser && (loading ? <p>S’estan carregant els vehicles…</p> : (
        <ul className="plate-page-list">
          {filtered.map((item) => (
            <li key={item.plate}>
              <Link to={`/?${new URLSearchParams({ m: item.plate })}`}>
                <PlateBadge plate={item.plate} />
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      ))}
      {!isChooser && !loading && filtered.length === 0 && <p>Cap matrícula coincideix.</p>}
    </main>
  );
}
