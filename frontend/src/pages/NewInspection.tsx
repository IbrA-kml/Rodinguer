import { ArrowRight, Car, ChevronLeft, ClipboardCheck, PackageCheck, Search, Wrench } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { INSPECTION_STEPS } from '@/components/domain/InspectionCard';
import { PageHeader } from '@/components/layout/AppLayout';
import { Button, Card, ChoiceGroup, Field, Input, Textarea, useToast, type ChoiceOption } from '@/components/ui';
import type { InspectionType, NewInspectionInput } from '@/data/types';
import { normalizePlate, PLATE_PATTERN } from '@/lib/format';
import { repository } from '@/services/repository';

const TYPE_OPTIONS: ChoiceOption<InspectionType>[] = [
  { value: 'recepcion', title: 'Recepción', description: 'Estado del vehículo al entrar al taller', icon: <Car /> },
  { value: 'mantenimiento', title: 'Mantenimiento', description: 'Revisión periódica y neumáticos', icon: <Wrench /> },
  { value: 'pre_entrega', title: 'Pre-entrega', description: 'Comprobación antes de devolverlo', icon: <PackageCheck /> },
  { value: 'peritaje', title: 'Peritaje', description: 'Valoración detallada de daños', icon: <Search /> },
];

interface FormState {
  plate: string;
  brand: string;
  model: string;
  year: string;
  mileage: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  type: InspectionType | undefined;
  notes: string;
}

const EMPTY: FormState = {
  plate: '',
  brand: '',
  model: '',
  year: '',
  mileage: '',
  clientName: '',
  clientPhone: '',
  clientEmail: '',
  type: undefined,
  notes: '',
};

type Errors = Partial<Record<keyof FormState, string>>;

function validate(f: FormState): Errors {
  const e: Errors = {};
  if (!f.plate.trim()) e.plate = 'Introduce la matrícula.';
  else if (!PLATE_PATTERN.test(f.plate.trim())) e.plate = 'Formato no válido. Ejemplo: 1234 ABC.';
  if (!f.brand.trim()) e.brand = 'Introduce la marca.';
  if (!f.model.trim()) e.model = 'Introduce el modelo.';
  const year = Number(f.year);
  if (f.year && (year < 1950 || year > new Date().getFullYear() + 1)) e.year = 'Año no válido.';
  if (!f.mileage.trim()) e.mileage = 'Introduce el kilometraje.';
  else if (!(Number(f.mileage) >= 0)) e.mileage = 'Debe ser un número positivo.';
  if (!f.clientName.trim()) e.clientName = 'Introduce el nombre del cliente.';
  if (f.clientEmail && !/^\S+@\S+\.\S+$/.test(f.clientEmail)) e.clientEmail = 'Correo no válido.';
  if (!f.type) e.type = 'Elige el tipo de inspección.';
  return e;
}

export default function NewInspection() {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    const next = { ...form, [key]: value };
    setForm(next);
    if (submitted) setErrors(validate(next));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.show({ title: 'Revisa el formulario', description: 'Hay campos obligatorios sin completar.', tone: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const input: NewInspectionInput = {
        plate: form.plate,
        brand: form.brand,
        model: form.model,
        year: form.year ? Number(form.year) : undefined,
        mileage: Number(form.mileage),
        clientName: form.clientName,
        clientPhone: form.clientPhone || undefined,
        clientEmail: form.clientEmail || undefined,
        type: form.type!,
        notes: form.notes || undefined,
      };
      const ins = await repository.createInspection(input);
      toast.show({ title: 'Inspección creada', description: `${ins.code} · ${ins.vehicle.plate}`, tone: 'success' });
      navigate(`/inspecciones/${ins.id}`);
    } catch {
      toast.show({ title: 'No se pudo crear la inspección', tone: 'danger' });
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/" className="row" style={{ gap: 4 }}>
            <ChevronLeft /> Dashboard
          </Link>
        }
        title="Nueva inspección"
        lead="Registra el vehículo y el cliente para comenzar el proceso guiado."
      />

      <form className="grid grid-main-aside" onSubmit={onSubmit} noValidate>
        <div className="stack" style={{ gap: 20 }}>
          <Card title="Vehículo" subtitle="Datos de identificación">
            <div className="form-grid">
              <Field label="Matrícula" required error={errors.plate} hint="Ejemplo: 1234 ABC">
                <Input
                  value={form.plate}
                  onChange={(e) => set('plate', e.target.value.toUpperCase())}
                  onBlur={() => form.plate && set('plate', normalizePlate(form.plate))}
                  placeholder="0000 XXX"
                  autoComplete="off"
                  autoCapitalize="characters"
                  className="input-plate"
                />
              </Field>
              <Field label="Kilometraje" required error={errors.mileage}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  suffix="km"
                  value={form.mileage}
                  onChange={(e) => set('mileage', e.target.value)}
                  placeholder="0"
                />
              </Field>
              <Field label="Marca" required error={errors.brand}>
                <Input value={form.brand} onChange={(e) => set('brand', e.target.value)} placeholder="Ej.: Seat" />
              </Field>
              <Field label="Modelo" required error={errors.model}>
                <Input value={form.model} onChange={(e) => set('model', e.target.value)} placeholder="Ej.: León 1.5 TSI" />
              </Field>
              <Field label="Año" error={errors.year} hint="Opcional">
                <Input
                  type="number"
                  inputMode="numeric"
                  value={form.year}
                  onChange={(e) => set('year', e.target.value)}
                  placeholder="2021"
                />
              </Field>
            </div>
          </Card>

          <Card title="Cliente">
            <div className="form-grid">
              <Field label="Nombre y apellidos" required error={errors.clientName} className="span-2">
                <Input value={form.clientName} onChange={(e) => set('clientName', e.target.value)} autoComplete="name" />
              </Field>
              <Field label="Teléfono" hint="Opcional">
                <Input type="tel" inputMode="tel" value={form.clientPhone} onChange={(e) => set('clientPhone', e.target.value)} autoComplete="tel" />
              </Field>
              <Field label="Correo electrónico" hint="Opcional · para enviar el informe" error={errors.clientEmail}>
                <Input type="email" inputMode="email" value={form.clientEmail} onChange={(e) => set('clientEmail', e.target.value)} autoComplete="email" />
              </Field>
            </div>
          </Card>

          <Card title="Tipo de inspección">
            <ChoiceGroup label="Tipo de inspección" options={TYPE_OPTIONS} value={form.type} onChange={(v) => set('type', v)} />
            {errors.type && (
              <p className="field-error" style={{ marginTop: 10 }} role="alert">
                {errors.type}
              </p>
            )}
            <div style={{ marginTop: 20 }}>
              <Field label="Observaciones iniciales" hint="Opcional. Motivo de la visita, avisos del cliente…">
                <Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} />
              </Field>
            </div>
          </Card>
        </div>

        <aside className="stack sticky-aside" style={{ gap: 20 }}>
          <Card title="Proceso guiado" subtitle="6 pasos · unos 10 minutos">
            <ol className="steps-list">
              {INSPECTION_STEPS.map((s, i) => (
                <li key={s}>
                  <span className="steps-num">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
          </Card>
          <div className="stack" style={{ gap: 10 }}>
            <Button type="submit" size="lg" block loading={saving} iconRight={<ArrowRight />} icon={<ClipboardCheck />}>
              Comenzar inspección
            </Button>
            <Button variant="ghost" block onClick={() => navigate(-1)}>
              Cancelar
            </Button>
          </div>
        </aside>
      </form>
    </>
  );
}
