import { Link } from 'react-router-dom';
import type { VehicleRecord } from '@/data/types';

export function WorkshopList({
  records,
  loading,
  incomplete,
}: {
  records: VehicleRecord[];
  loading: boolean;
  incomplete: boolean;
}) {
  const registered = records.filter((record) => record.workshop);
  const groups = [
    { title: 'Pendents d’assignació', records: registered.filter((r) => !r.workshop?.mechanic) },
    { title: 'Assignats', records: registered.filter((r) => r.workshop?.mechanic) },
  ];

  return (
    <section className="work-list" aria-labelledby="work-list-title">
      <h1 id="work-list-title">Llista de treballs</h1>
      {loading ? (
        <p role="status">Carregant vehicles…</p>
      ) : (
        <>
          {incomplete && <p role="status">No s’han pogut carregar tots els vehicles i danys.</p>}
          {groups.map((group) => (
            <section className="work-list-group" key={group.title} aria-label={group.title}>
              <h2>{group.title} <span className="num">({group.records.length})</span></h2>
              {group.records.length === 0 ? <p>Cap vehicle.</p> : (
                <ul>
                  {group.records.map(({ vehicle, ficha, workshop }) => {
                    const count = ficha?.danos.length ?? workshop?.videoDamageCount;
                    return (
                      <li key={vehicle.plate}>
                        <Link to={`/?${new URLSearchParams({ m: vehicle.plate })}`}>
                          <span className="work-list-vehicle">
                            <strong className="num">{vehicle.plate}</strong>
                            <span>{[vehicle.make, vehicle.model].filter(Boolean).join(' ')}</span>
                            <span>{workshop?.owner ?? 'Client sense nom'}</span>
                          </span>
                          <span>{count == null ? (incomplete ? 'Danys sense dades' : '0 danys') : `${count} ${count === 1 ? 'dany' : 'danys'}`}</span>
                          <span>{workshop?.mechanic ?? 'Sense assignar'}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
