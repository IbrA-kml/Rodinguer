import { CheckCircle2, Circle } from 'lucide-react';
import { Card, Checkbox, Field, Input, Textarea } from '@/components/ui';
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
}: {
  autoChecks: AutoCheck[];
  value: ValidationState;
  onChange: (v: ValidationState) => void;
}) {
  return (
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
  );
}
