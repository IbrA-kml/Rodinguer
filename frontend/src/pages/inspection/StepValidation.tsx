import { CheckCircle2, Circle, FlaskConical, ShieldAlert } from 'lucide-react';
import { Card, Checkbox, Field, Input, Notice, Textarea } from '@/components/ui';
import { cx } from '@/lib/format';

export interface ValidationState {
  clientInformed: boolean;
  technician: string;
  notes: string;
}

export interface AutoCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export function StepValidation({
  autoChecks,
  value,
  onChange,
  simulatedTiresCount = 0,
  reviewTiresCount = 0,
}: {
  autoChecks: AutoCheck[];
  value: ValidationState;
  onChange: (v: ValidationState) => void;
  simulatedTiresCount?: number;
  reviewTiresCount?: number;
}) {
  return (
    <div className="stack" style={{ gap: 20 }}>
      {simulatedTiresCount > 0 && (
        <Notice tone="yellow" icon={FlaskConical}>
          <strong>Mode simulat (backend no disponible):</strong> {simulatedTiresCount} pneumàtic(s) d&apos;aquesta
          inspecció contenen <strong>dades simulades</strong> de demostració. Es marcaran explícitament a l&apos;informe
          final.
        </Notice>
      )}
      {reviewTiresCount > 0 && (
        <Notice tone="info" icon={ShieldAlert}>
          <strong>Revisió de pneumàtics pendent:</strong> {reviewTiresCount} pneumàtic(s) tenen{' '}
          <code>requires_review</code> actiu. Revisa&apos;ls al pas «Neumáticos» abans de validar si cal.
        </Notice>
      )}
      <div className="grid grid-2">
        <Card title="Comprobación automática" subtitle="Calculada a partir de los pasos anteriores">
          <ul className="auto-checks">
            {autoChecks.map((c) => (
              <li key={c.label} className={cx(c.ok ? 'ok' : 'ko')}>
                {c.ok ? <CheckCircle2 aria-hidden /> : <Circle aria-hidden />}
                <div>
                  <strong>{c.label}</strong>
                  <span>{c.detail}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Validación del técnico">
          <div className="stack">
            <Checkbox
              checked={value.clientInformed}
              onChange={() => onChange({ ...value, clientInformed: !value.clientInformed })}
              label="He informado al cliente de los daños y del estado de los neumáticos"
            />
            <Field label="Técnico que valida" required>
              <Input value={value.technician} onChange={(e) => onChange({ ...value, technician: e.target.value })} />
            </Field>
            <Field label="Observaciones para el informe" hint="Opcional">
              <Textarea value={value.notes} onChange={(e) => onChange({ ...value, notes: e.target.value })} />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}
