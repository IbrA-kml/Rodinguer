import { Plus, ScanSearch, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { AddDamageModal } from '@/components/domain/AddDamageModal';
import { DamageCard } from '@/components/domain/DamageCard';
import { Button, Card, EmptyState, LinkButton, Notice, Segmented, useToast } from '@/components/ui';
import type { DamageReviewStatus, Inspection } from '@/data/types';
import { repository } from '@/services/repository';

type Filter = 'todas' | DamageReviewStatus;

export function StepDamages({ inspection: ins }: { inspection: Inspection }) {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('todas');
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const count = (s: DamageReviewStatus) => ins.damages.filter((d) => d.status === s).length;
  const visible = ins.damages.filter((d) => filter === 'todas' || d.status === filter);
  const hasAi = ins.damages.some((d) => d.source === 'ia');

  const review = async (damageId: string, status: DamageReviewStatus) => {
    setBusy(damageId);
    try {
      await repository.setDamageStatus(ins.id, damageId, status);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      {hasAi && repository.isDemo && (
        <Notice>
          Las detecciones marcadas como <strong>IA</strong> son <strong>datos de demostración</strong>: ningún modelo ha
          analizado estas fotografías. Sirven para diseñar el flujo de validación humana.
        </Notice>
      )}

      <Card
        title="Daños del vehículo"
        subtitle="Confirma o descarta cada detección y añade los daños que veas"
        actions={
          <div className="row" style={{ gap: 8 }}>
            <LinkButton to={`/rodi-ai?inspeccion=${ins.id}`} variant="secondary" size="sm" icon={<ScanSearch />}>
              Abrir en Rodi AI
            </LinkButton>
            <Button size="sm" icon={<Plus />} onClick={() => setAdding(true)}>
              Añadir daño
            </Button>
          </div>
        }
      >
        <Segmented<Filter>
          label="Filtrar daños"
          value={filter}
          onChange={setFilter}
          items={[
            { id: 'todas', label: 'Todas', count: ins.damages.length },
            { id: 'pendiente', label: 'Pendientes', count: count('pendiente') },
            { id: 'confirmada', label: 'Confirmadas', count: count('confirmada') },
            { id: 'descartada', label: 'Descartadas', count: count('descartada') },
          ]}
        />
        <div style={{ marginTop: 16 }}>
          {visible.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title={ins.damages.length === 0 ? 'Sin daños registrados' : 'Nada en este filtro'}
              description={
                ins.damages.length === 0
                  ? 'Si ves algún desperfecto en la carrocería, añádelo manualmente.'
                  : 'Prueba con otro filtro.'
              }
              action={
                ins.damages.length === 0 ? (
                  <Button variant="secondary" icon={<Plus />} onClick={() => setAdding(true)}>
                    Añadir daño
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="damage-grid">
              {visible.map((d) => (
                <DamageCard key={d.id} damage={d} busy={busy === d.id} onReview={(s) => review(d.id, s)} />
              ))}
            </div>
          )}
        </div>
      </Card>

      <AddDamageModal
        open={adding}
        onClose={() => setAdding(false)}
        onSubmit={async (d) => {
          await repository.addDamage(ins.id, d);
          toast.show({ title: 'Daño añadido', tone: 'success' });
        }}
      />
    </div>
  );
}
