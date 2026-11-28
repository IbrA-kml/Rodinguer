import { ChevronRight, FileText, SearchX } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { InspectionStatusBadge } from '@/components/domain/StatusBadges';
import { PageHeader } from '@/components/layout/AppLayout';
import { Button, Card, DataTable, EmptyState, SearchInput, Select, Skeleton } from '@/components/ui';
import { INSPECTION_STATUS_LABEL, INSPECTION_TYPE_LABEL } from '@/data/labels';
import type { Inspection, InspectionStatus, InspectionType } from '@/data/types';
import { formatDate, formatKm } from '@/lib/format';
import { tireStatus } from '@/lib/tires';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';
import { matchesQuery } from './Inspections';

function IncidentsCell({ ins }: { ins: Inspection }) {
  const damages = ins.damages.filter((d) => d.status !== 'descartada').length;
  const tires = ins.tires.filter((t) => {
    const s = tireStatus(t);
    return (s !== null && s !== 'correcto') || Boolean(t.analysis?.requiresReview);
  }).length;
  if (!damages && !tires) return <span className="subtle">Ninguna</span>;
  return (
    <span className="row" style={{ gap: 6 }}>
      {damages > 0 && <span className="badge badge-yellow">{damages} daño(s)</span>}
      {tires > 0 && <span className="badge badge-warning">{tires} neum.</span>}
    </span>
  );
}

export default function Reports() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data, loading } = useAsync(() => repository.listInspections(), []);
  const q = params.get('q') ?? '';
  const status = (params.get('estado') ?? '') as InspectionStatus | '';
  const type = (params.get('tipo') ?? '') as InspectionType | '';

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const rows = (data ?? [])
    .filter((i) => !status || i.status === status)
    .filter((i) => !type || i.type === type)
    .filter((i) => matchesQuery(i, q))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const filtered = Boolean(q || status || type);

  return (
    <>
      <PageHeader title="Informes" lead="Historial de inspecciones con acceso al informe y exportación a PDF." />

      <Card flush>
        <div className="table-toolbar">
          <SearchInput
            className="grow"
            placeholder="Buscar por matrícula, cliente, modelo o código…"
            aria-label="Buscar informes"
            value={q}
            onChange={(e) => set('q', e.target.value)}
          />
          <Select aria-label="Estado" value={status} onChange={(e) => set('estado', e.target.value)}>
            <option value="">Todos los estados</option>
            {Object.entries(INSPECTION_STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select aria-label="Tipo" value={type} onChange={(e) => set('tipo', e.target.value)}>
            <option value="">Todos los tipos</option>
            {Object.entries(INSPECTION_TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <div className="card-body stack">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} height={22} />
            ))}
          </div>
        ) : (
          <DataTable<Inspection>
            caption="Listado de inspecciones"
            rows={rows}
            rowKey={(i) => i.id}
            onRowClick={(i) => navigate(`/informes/${i.id}`)}
            empty={
              filtered ? (
                <EmptyState
                  icon={SearchX}
                  title="Sin resultados"
                  description="Ninguna inspección coincide con los filtros."
                  action={
                    <Button variant="secondary" onClick={() => setParams({}, { replace: true })}>
                      Limpiar filtros
                    </Button>
                  }
                />
              ) : (
                <EmptyState icon={FileText} title="Aún no hay informes" />
              )
            }
            columns={[
              {
                key: 'veh',
                header: 'Vehículo',
                primary: true,
                render: (i) => (
                  <div className="row">
                    <span className="plate">{i.vehicle.plate}</span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="truncate" style={{ fontWeight: 560 }}>
                        {i.vehicle.brand} {i.vehicle.model}
                      </div>
                      <div className="muted mono" style={{ fontSize: 12 }}>
                        {i.code}
                      </div>
                    </div>
                  </div>
                ),
              },
              { key: 'client', header: 'Cliente', render: (i) => i.vehicle.client.name },
              { key: 'type', header: 'Tipo', render: (i) => INSPECTION_TYPE_LABEL[i.type], hideOnMobile: true },
              { key: 'km', header: 'Km', render: (i) => <span className="mono">{formatKm(i.vehicle.mileage)}</span>, hideOnMobile: true },
              { key: 'date', header: 'Fecha', render: (i) => formatDate(i.createdAt) },
              { key: 'inc', header: 'Incidencias', render: (i) => <IncidentsCell ins={i} /> },
              { key: 'status', header: 'Estado', render: (i) => <InspectionStatusBadge status={i.status} /> },
              {
                key: 'go',
                header: '',
                align: 'right',
                hideOnMobile: true,
                width: 48,
                render: () => <ChevronRight size={16} className="subtle" aria-hidden />,
              },
            ]}
          />
        )}
        {!loading && rows.length > 0 && (
          <div className="card-footer muted" style={{ fontSize: 13 }}>
            {rows.length} de {data?.length ?? 0} inspecciones
          </div>
        )}
      </Card>
    </>
  );
}
