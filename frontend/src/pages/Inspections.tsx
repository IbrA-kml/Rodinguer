import { ClipboardList, Plus, SearchX } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { InspectionCard } from '@/components/domain/InspectionCard';
import { PageHeader } from '@/components/layout/AppLayout';
import { Button, EmptyState, LinkButton, SearchInput, Segmented, SkeletonCard } from '@/components/ui';
import type { Inspection, InspectionStatus } from '@/data/types';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

type Filter = 'abiertas' | InspectionStatus | 'todas';

export function matchesQuery(i: Inspection, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase().replace(/\s+/g, '');
  return [i.vehicle.plate, i.vehicle.brand, i.vehicle.model, i.vehicle.client.name, i.code]
    .join('|')
    .toLowerCase()
    .replace(/\s+/g, '')
    .includes(needle);
}

export default function Inspections() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const filter = (params.get('estado') as Filter | null) ?? 'abiertas';
  const { data, loading } = useAsync(() => repository.listInspections(), []);

  const update = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const all = data ?? [];
  const byFilter = (f: Filter) =>
    all.filter((i) =>
      f === 'todas' ? true : f === 'abiertas' ? i.status !== 'completada' : i.status === f,
    );
  const rows = byFilter(filter).filter((i) => matchesQuery(i, q));

  return (
    <>
      <PageHeader
        title="Inspecciones"
        lead="Continúa una inspección abierta o consulta el historial."
        actions={
          <LinkButton to="/nueva-inspeccion" icon={<Plus />}>
            Nueva inspección
          </LinkButton>
        }
      />

      <div className="toolbar">
        <Segmented<Filter>
          label="Filtrar por estado"
          value={filter}
          onChange={(v) => update('estado', v, 'abiertas')}
          items={[
            { id: 'abiertas', label: 'Abiertas', count: byFilter('abiertas').length },
            { id: 'en_curso', label: 'En curso', count: byFilter('en_curso').length },
            { id: 'pendiente_validacion', label: 'Por validar', count: byFilter('pendiente_validacion').length },
            { id: 'completada', label: 'Completadas', count: byFilter('completada').length },
            { id: 'todas', label: 'Todas', count: all.length },
          ]}
        />
        <SearchInput
          className="toolbar-search"
          placeholder="Matrícula, cliente, modelo…"
          aria-label="Buscar inspecciones"
          value={q}
          onChange={(e) => update('q', e.target.value, '')}
        />
      </div>

      {loading ? (
        <div className="grid grid-3">
          {Array.from({ length: 6 }, (_, i) => (
            <SkeletonCard key={i} lines={3} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="card">
          {q ? (
            <EmptyState
              icon={SearchX}
              title="Sin resultados"
              description={`No hay inspecciones que coincidan con «${q}».`}
              action={
                <Button variant="secondary" onClick={() => update('q', '', '')}>
                  Limpiar búsqueda
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={ClipboardList}
              title="No hay inspecciones en este estado"
              action={<LinkButton to="/nueva-inspeccion" icon={<Plus />}>Nueva inspección</LinkButton>}
            />
          )}
        </div>
      ) : (
        <div className="grid grid-3">
          {rows.map((i) => (
            <InspectionCard key={i.id} inspection={i} />
          ))}
        </div>
      )}
    </>
  );
}
