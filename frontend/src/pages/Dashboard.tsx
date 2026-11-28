import { AlertTriangle, ArrowRight, CalendarCheck, ClipboardList, Plus, ScanSearch, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ActivityFeed } from '@/components/domain/ActivityFeed';
import { DamageCard } from '@/components/domain/DamageCard';
import { InspectionCard } from '@/components/domain/InspectionCard';
import { StatCard } from '@/components/domain/StatCard';
import { InspectionStatusBadge } from '@/components/domain/StatusBadges';
import { PageHeader } from '@/components/layout/AppLayout';
import { Card, DataTable, EmptyState, LinkButton, Notice, Skeleton, SkeletonCard } from '@/components/ui';
import { DEMO_TECHNICIAN } from '@/data/demo';
import { INSPECTION_TYPE_LABEL } from '@/data/labels';
import type { Inspection } from '@/data/types';
import { formatKm, formatRelative } from '@/lib/format';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 14) return 'Buenos días';
  if (h < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { data: inspections, loading } = useAsync(() => repository.listInspections(), []);
  const { data: activity } = useAsync(() => repository.listActivity(), []);

  const list = inspections ?? [];
  const open = list.filter((i) => i.status !== 'completada');
  const inProgress = list.filter((i) => i.status === 'en_curso' || i.status === 'borrador');
  const toValidate = list.filter((i) => i.status === 'pendiente_validacion');
  const today = list.filter((i) => Date.now() - new Date(i.createdAt).getTime() < 86_400_000);
  const pendingDamages = list.flatMap((i) =>
    i.damages.filter((d) => d.status === 'pendiente').map((d) => ({ damage: d, inspection: i })),
  );
  const firstName = DEMO_TECHNICIAN.split(' ')[0];
  const todayLabel = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${firstName}`}
        lead={
          <>
            {todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1)}
            {inspections && ` · ${open.length} inspecciones abiertas en el taller`}
          </>
        }
        actions={
          <LinkButton to="/nueva-inspeccion" icon={<Plus />} size="lg">
            Nueva inspección
          </LinkButton>
        }
      />

      {repository.isDemo && (
        <Notice tone="neutral" className="mb-5">
          <strong>Modo demostración.</strong> Vehículos, clientes y detecciones son ficticios. La API y el servicio de
          IA todavía no están conectados.
        </Notice>
      )}

      <div className="grid grid-4 mb-6">
        {loading ? (
          Array.from({ length: 4 }, (_, i) => <SkeletonCard key={i} lines={1} />)
        ) : (
          <>
            <StatCard label="Inspecciones hoy" value={today.length} icon={CalendarCheck} hint="Últimas 24 horas" />
            <StatCard label="En curso" value={inProgress.length} icon={ClipboardList} hint="Incluye borradores" />
            <StatCard label="Por validar" value={toValidate.length} icon={ShieldCheck} hint="Esperando revisión final" />
            <StatCard
              label="Daños por revisar"
              value={pendingDamages.length}
              icon={ScanSearch}
              hint="Confirmar o descartar"
              accent
            />
          </>
        )}
      </div>

      <div className="grid grid-main-aside">
        <div className="stack" style={{ gap: 20 }}>
          <Card
            title="Inspecciones pendientes"
            subtitle="Continúa donde lo dejaste"
            actions={
              <Link to="/inspecciones" className="link-more">
                Ver todas <ArrowRight size={14} />
              </Link>
            }
          >
            {loading ? (
              <div className="grid grid-2">
                <SkeletonCard />
                <SkeletonCard />
              </div>
            ) : open.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="Todo al día"
                description="No hay inspecciones abiertas. Crea una nueva cuando llegue un vehículo."
                action={<LinkButton to="/nueva-inspeccion" icon={<Plus />}>Nueva inspección</LinkButton>}
              />
            ) : (
              <div className="grid grid-2">
                {open.slice(0, 4).map((i) => (
                  <InspectionCard key={i.id} inspection={i} />
                ))}
              </div>
            )}
          </Card>

          <Card title="Vehículos recientes" flush>
            {loading ? (
              <div className="card-body stack">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} height={18} />
                ))}
              </div>
            ) : (
              <DataTable<Inspection>
                caption="Vehículos recientes"
                rows={list.slice(0, 6)}
                rowKey={(i) => i.id}
                onRowClick={(i) => navigate(i.status === 'completada' ? `/informes/${i.id}` : `/inspecciones/${i.id}`)}
                columns={[
                  {
                    key: 'veh',
                    header: 'Vehículo',
                    primary: true,
                    render: (i) => (
                      <div className="row">
                        <span className="plate">{i.vehicle.plate}</span>
                        <span className="truncate">
                          <strong>{i.vehicle.brand}</strong> {i.vehicle.model}
                        </span>
                      </div>
                    ),
                  },
                  { key: 'client', header: 'Cliente', render: (i) => i.vehicle.client.name, hideOnMobile: true },
                  { key: 'type', header: 'Tipo', render: (i) => INSPECTION_TYPE_LABEL[i.type] },
                  { key: 'km', header: 'Km', render: (i) => <span className="mono">{formatKm(i.vehicle.mileage)}</span>, hideOnMobile: true },
                  { key: 'status', header: 'Estado', render: (i) => <InspectionStatusBadge status={i.status} /> },
                  { key: 'when', header: 'Actualizado', render: (i) => <span className="muted">{formatRelative(i.updatedAt)}</span>, align: 'right' },
                ]}
              />
            )}
          </Card>
        </div>

        <div className="stack" style={{ gap: 20 }}>
          <Card
            title="Incidencias detectadas"
            subtitle="Pendientes de validación humana"
            actions={
              <Link to="/rodi-ai" className="link-more">
                Revisar <ArrowRight size={14} />
              </Link>
            }
          >
            {loading ? (
              <div className="stack">
                <Skeleton height={64} />
                <Skeleton height={64} />
              </div>
            ) : pendingDamages.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="Sin incidencias pendientes" description="Todas las detecciones están revisadas." />
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {pendingDamages.slice(0, 4).map(({ damage, inspection }) => (
                  <div key={damage.id}>
                    <div className="row muted" style={{ fontSize: 12, marginBottom: 6, gap: 6 }}>
                      <span className="plate" style={{ fontSize: 11, padding: '0 6px' }}>{inspection.vehicle.plate}</span>
                      {inspection.vehicle.brand} {inspection.vehicle.model}
                    </div>
                    <DamageCard
                      damage={damage}
                      compact
                      onSelect={() => navigate(`/rodi-ai?inspeccion=${inspection.id}&danio=${damage.id}`)}
                    />
                  </div>
                ))}
                {pendingDamages.length > 4 && (
                  <LinkButton to="/rodi-ai" variant="secondary" block>
                    Ver las {pendingDamages.length} incidencias
                  </LinkButton>
                )}
              </div>
            )}
          </Card>

          <Card title="Actividad reciente">
            {!activity ? (
              <div className="stack">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} height={34} />
                ))}
              </div>
            ) : activity.length === 0 ? (
              <EmptyState icon={AlertTriangle} title="Sin actividad" />
            ) : (
              <ActivityFeed items={activity.slice(0, 6)} />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
