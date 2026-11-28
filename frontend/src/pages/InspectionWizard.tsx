import { ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, FileDown, Lock, SearchX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { INSPECTION_STEPS } from '@/components/domain/InspectionCard';
import { ReportView } from '@/components/domain/ReportView';
import { InspectionStatusBadge } from '@/components/domain/StatusBadges';
import { PageHeader } from '@/components/layout/AppLayout';
import { Button, EmptyState, LinkButton, Skeleton, SkeletonCard, Stepper, useToast } from '@/components/ui';
import { INSPECTION_TYPE_LABEL, REQUIRED_EXTERIOR_ANGLES } from '@/data/labels';
import type { Inspection, InspectionMedia, InspectionPatch, Tire } from '@/data/types';
import { isTireSimulated } from '@/lib/tires';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';
import { StepCapture } from './inspection/StepCapture';
import { StepDamages } from './inspection/StepDamages';
import { IDENTIFICATION_CHECKS, StepIdentification } from './inspection/StepIdentification';
import { emptyTires, StepTires, tiresMeasured } from './inspection/StepTires';
import { StepValidation, type AutoCheck, type ValidationState } from './inspection/StepValidation';

interface Draft {
  checks: Record<string, boolean>;
  media: InspectionMedia[];
  tires: Tire[];
  validation: ValidationState;
}

function initialDraft(ins: Inspection): Draft {
  // Si la inspección ya pasó de la identificación, sus comprobaciones se dan por hechas.
  const passed = ins.step > 0;
  return {
    checks: Object.fromEntries(IDENTIFICATION_CHECKS.map((c) => [c.id, passed])),
    media: ins.media,
    tires: ins.tires.length ? ins.tires : emptyTires(),
    validation: { clientInformed: ins.step > 4, technician: ins.validatedBy ?? ins.technician, notes: ins.notes ?? '' },
  };
}

export default function InspectionWizard() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: ins, loading } = useAsync(() => repository.getInspection(id), [id]);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [saving, setSaving] = useState(false);

  // Al cambiar de inspección se descarta el borrador anterior.
  useEffect(() => setDraft(null), [id]);

  // Inicializa el borrador una sola vez por inspección.
  useEffect(() => {
    if (ins && !draft) {
      setDraft(initialDraft(ins));
      setStep(Math.min(ins.step, 5));
      setMaxReached(Math.min(ins.step, 5));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ins?.id]);

  const autoChecks: AutoCheck[] = useMemo(() => {
    if (!ins || !draft) return [];
    const photos = REQUIRED_EXTERIOR_ANGLES.filter((a) => draft.media.some((m) => m.kind === 'foto' && m.angle === a)).length;
    const pending = ins.damages.filter((d) => d.status === 'pendiente').length;
    const idOk = IDENTIFICATION_CHECKS.filter((c) => c.required).every((c) => draft.checks[c.id]);
    return [
      { label: 'Vehículo identificado', ok: idOk, detail: idOk ? 'Matrícula, VIN y kilometraje verificados' : 'Faltan comprobaciones' },
      {
        label: 'Fotografías exteriores',
        ok: photos === REQUIRED_EXTERIOR_ANGLES.length,
        detail: `${photos} de ${REQUIRED_EXTERIOR_ANGLES.length} ángulos`,
      },
      {
        label: 'Neumáticos medidos',
        ok: tiresMeasured(draft.tires),
        detail: (() => {
          const withSize = draft.tires.filter((t) => Boolean(t.size)).length;
          const reviewCount = draft.tires.filter((t) => t.analysis?.requiresReview).length;
          const simCount = draft.tires.filter((t) => isTireSimulated(t)).length;
          const base = tiresMeasured(draft.tires)
            ? 'Cuatro posiciones con medida y profundidades'
            : `${withSize} de 4 con medida · faltan lecturas o profundidades`;
          const extras: string[] = [];
          if (reviewCount > 0) extras.push(`${reviewCount} amb revisió pendent`);
          if (simCount > 0) extras.push(`${simCount} en mode simulat`);
          return extras.length ? `${base} · ${extras.join(' · ')}` : base;
        })(),
      },
      {
        label: 'Daños revisados',
        ok: pending === 0,
        detail: pending === 0 ? `${ins.damages.length} daño(s) revisado(s)` : `${pending} pendiente(s) de confirmar o descartar`,
      },
    ];
  }, [ins, draft]);

  if (loading || (ins && !draft)) {
    return (
      <div className="stack" style={{ gap: 20 }}>
        <Skeleton width={260} height={30} />
        <Skeleton height={40} />
        <SkeletonCard lines={5} height={280} />
      </div>
    );
  }

  if (!ins || !draft) {
    return (
      <EmptyState
        icon={SearchX}
        title="Inspección no encontrada"
        description="Puede que se haya eliminado o que el enlace no sea correcto."
        action={<LinkButton to="/inspecciones" variant="secondary">Volver a inspecciones</LinkButton>}
      />
    );
  }

  if (ins.status === 'completada') return <Navigate to={`/informes/${ins.id}`} replace />;

  // Motivo por el que no se puede avanzar desde el paso actual.
  const blocker: string | null = (() => {
    switch (step) {
      case 0:
        return autoChecks[0]!.ok ? null : 'Completa las comprobaciones obligatorias.';
      case 3:
        return autoChecks[3]!.ok ? null : 'Confirma o descarta todas las detecciones pendientes.';
      case 4:
        if (!autoChecks[0]!.ok || !autoChecks[3]!.ok) return 'Hay pasos anteriores incompletos.';
        if (!draft.validation.clientInformed) return 'Confirma que has informado al cliente.';
        if (!draft.validation.technician.trim()) return 'Indica el técnico que valida.';
        return null;
      default:
        return null;
    }
  })();

  const persist = async (patch: InspectionPatch) =>
    repository.updateInspection(ins.id, {
      media: draft.media,
      tires: draft.tires,
      notes: draft.validation.notes || undefined,
      ...patch,
    });

  const goNext = async () => {
    if (blocker) return;
    if (step === 1) {
      const missing = REQUIRED_EXTERIOR_ANGLES.filter(
        (a) => !draft.media.some((m) => m.kind === 'foto' && m.angle === a),
      ).length;
      if (missing > 0) toast.show({ title: `Faltan ${missing} fotografía(s)`, description: 'Puedes completarlas más tarde.', tone: 'warning' });
    }
    if (step === 2 && !tiresMeasured(draft.tires)) {
      toast.show({
        title: 'Pneumàtics incomplets',
        description: 'Alguns camps queden com a "No llegit" o "No mesurat". Pots completar-los més tard.',
        tone: 'warning',
      });
    }
    const next = step + 1;
    setSaving(true);
    try {
      await persist({
        step: Math.max(ins.step, next),
        status: next >= 5 ? 'pendiente_validacion' : 'en_curso',
        validatedBy: step === 4 ? draft.validation.technician.trim() : ins.validatedBy,
      });
      setStep(next);
      setMaxReached((m) => Math.max(m, next));
    } finally {
      setSaving(false);
    }
  };

  const finish = async () => {
    setSaving(true);
    try {
      await persist({ status: 'completada', step: 5, validatedBy: draft.validation.technician.trim() });
      toast.show({ title: 'Inspección finalizada', description: `${ins.code} · informe disponible`, tone: 'success' });
      navigate(`/informes/${ins.id}`);
    } finally {
      setSaving(false);
    }
  };

  const saveExit = async () => {
    setSaving(true);
    await persist({});
    setSaving(false);
    toast.show({ title: 'Progreso guardado', tone: 'success' });
    navigate('/inspecciones');
  };

  // Vista previa del informe con el borrador actual.
  const preview: Inspection = {
    ...ins,
    media: draft.media,
    tires: draft.tires,
    notes: draft.validation.notes || undefined,
    validatedBy: draft.validation.technician || undefined,
  };

  return (
    <>
      <div className="no-print">
        <PageHeader
          eyebrow={
            <Link to="/inspecciones" className="row" style={{ gap: 4 }}>
              <ChevronLeft /> Inspecciones
            </Link>
          }
          title={
            <span className="row wrap" style={{ gap: 12 }}>
              <span className="plate plate-lg">{ins.vehicle.plate}</span>
              <span>
                {ins.vehicle.brand} {ins.vehicle.model}
              </span>
            </span>
          }
          lead={
            <span className="row wrap" style={{ gap: 8 }}>
              <span className="mono">{ins.code}</span>·<span>{INSPECTION_TYPE_LABEL[ins.type]}</span>·
              <InspectionStatusBadge status={ins.status} />
            </span>
          }
          actions={
            <Button variant="secondary" onClick={saveExit} disabled={saving}>
              Guardar y salir
            </Button>
          }
        />

        <div className="wizard-stepper">
          <Stepper steps={[...INSPECTION_STEPS]} current={step} completedUntil={maxReached} onStepClick={setStep} />
        </div>

        <div className="wizard-heading">
          <span className="muted">
            Paso {step + 1} de {INSPECTION_STEPS.length}
          </span>
          <h2>{INSPECTION_STEPS[step]}</h2>
        </div>
      </div>

      <div className="wizard-body">
        {step === 0 && (
          <StepIdentification
            inspection={ins}
            checks={draft.checks}
            onToggle={(cid) => setDraft({ ...draft, checks: { ...draft.checks, [cid]: !draft.checks[cid] } })}
          />
        )}
        {step === 1 && <StepCapture media={draft.media} onChange={(media) => setDraft({ ...draft, media })} />}
        {step === 2 && (
          <StepTires
            tires={draft.tires}
            inspectionCode={ins.code}
            onChange={(updater) =>
              setDraft((prev) => (prev ? { ...prev, tires: updater(prev.tires) } : prev))
            }
          />
        )}
        {step === 3 && <StepDamages inspection={ins} />}
        {step === 4 && (
          <StepValidation
            autoChecks={autoChecks}
            value={draft.validation}
            onChange={(validation) => setDraft({ ...draft, validation })}
            simulatedTiresCount={draft.tires.filter((t) => isTireSimulated(t)).length}
            reviewTiresCount={draft.tires.filter((t) => t.analysis?.requiresReview).length}
          />
        )}
        {step === 5 && <ReportView inspection={preview} isDemo={repository.isDemo} />}
      </div>

      <div className="wizard-footer no-print">
        <Button variant="ghost" icon={<ArrowLeft />} onClick={() => setStep((s) => s - 1)} disabled={step === 0 || saving}>
          Atrás
        </Button>
        <div className="wizard-footer-right">
          {blocker && (
            <span className="wizard-blocker">
              <Lock size={14} aria-hidden /> {blocker}
            </span>
          )}
          {step < 5 ? (
            <Button onClick={goNext} disabled={!!blocker} loading={saving} iconRight={<ArrowRight />}>
              {step === 4 ? 'Validar y generar informe' : 'Guardar y continuar'}
            </Button>
          ) : (
            <>
              <Button variant="secondary" icon={<FileDown />} onClick={() => window.print()}>
                Exportar PDF
              </Button>
              <Button onClick={finish} loading={saving} icon={<CheckCircle2 />}>
                Finalizar inspección
              </Button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
