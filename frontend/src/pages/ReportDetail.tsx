import { ArrowRight, ChevronLeft, FileDown, Send, SearchX } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ReportView } from '@/components/domain/ReportView';
import { PageHeader } from '@/components/layout/AppLayout';
import { Button, EmptyState, LinkButton, Notice, SkeletonCard, useToast } from '@/components/ui';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

export default function ReportDetail() {
  const { id = '' } = useParams();
  const toast = useToast();
  const { data: ins, loading } = useAsync(() => repository.getInspection(id), [id]);

  if (loading) return <SkeletonCard lines={10} height={600} />;
  if (!ins) {
    return (
      <EmptyState
        icon={SearchX}
        title="Informe no encontrado"
        action={<LinkButton to="/informes" variant="secondary">Volver a informes</LinkButton>}
      />
    );
  }

  const done = ins.status === 'completada';

  return (
    <>
      <div className="no-print">
        <PageHeader
          eyebrow={
            <Link to="/informes" className="row" style={{ gap: 4 }}>
              <ChevronLeft /> Informes
            </Link>
          }
          title={`Informe ${ins.code}`}
          lead={`${ins.vehicle.plate} · ${ins.vehicle.brand} ${ins.vehicle.model}`}
          actions={
            <>
              {!done && (
                <LinkButton to={`/inspecciones/${ins.id}`} variant="secondary" iconRight={<ArrowRight />}>
                  Continuar inspección
                </LinkButton>
              )}
              <Button
                variant="secondary"
                icon={<Send />}
                onClick={() =>
                  toast.show({
                    title: 'Envío no disponible',
                    description: 'El envío por correo se activará al conectar el backend.',
                  })
                }
              >
                Enviar al cliente
              </Button>
              <Button icon={<FileDown />} onClick={() => window.print()}>
                Exportar PDF
              </Button>
            </>
          }
        />
        {!done && (
          <Notice className="mb-5">
            Esta inspección todavía no está finalizada: el informe es un <strong>borrador</strong>.
          </Notice>
        )}
      </div>
      <ReportView inspection={ins} isDemo={repository.isDemo} />
    </>
  );
}
