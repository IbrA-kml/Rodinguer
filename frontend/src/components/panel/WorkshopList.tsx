import type { VehicleRecord } from '@/data/types';

export function WorkshopList({
  records,
  current,
  onSelect,
  loading,
  incomplete,
}: {
  records: VehicleRecord[];
  current: string;
  onSelect: (plate: string) => void;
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
      <h2 id="work-list-title">Llista de treballs</h2>
      {loading ? (
        <p role="status">Carregant vehicles…</p>
      ) : (
        <>
          {incomplete && <p role="status">No s’han pogut carregar tots els vehicles i danys.</p>}
          {groups.map((group) => (
            <section className="work-list-group" key={group.title} aria-label={group.title}>
              <h3>{group.title} <span className="num">({group.records.length})</span></h3>
              {group.records.length === 0 ? <p>Cap vehicle.</p> : (
                <ul>
                  {group.records.map(({ vehicle, ficha, workshop }) => {
                    const count = ficha?.danos.length ?? workshop?.videoDamageCount;
                    return (
                      <li key={vehicle.plate}>
                        <button type="button" aria-current={current === vehicle.plate ? 'true' : undefined}
                          onClick={() => onSelect(vehicle.plate)}>
                          <strong className="num">{vehicle.plate}</strong>
                          <span>{count == null ? (incomplete ? 'Danys sense dades' : '0 danys') : `${count} ${count === 1 ? 'dany' : 'danys'}`}</span>
                          <span>{workshop?.mechanic ?? 'Sense assignar'}</span>
                        </button>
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
