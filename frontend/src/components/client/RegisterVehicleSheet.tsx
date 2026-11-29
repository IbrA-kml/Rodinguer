import { X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/Button';
import { useAuth } from '@/auth/AuthContext';
import { cx } from '@/lib/format';
import { ClientApiError, VEHICLE_TYPES, registerVehicle, type ClientVehicle, type VehicleType } from '@/services/client';

type FieldName = 'licensePlate' | 'make' | 'model' | 'year' | 'odometerKm' | 'vin';
type Errors = Partial<Record<FieldName, string>>;

const PLATE_RE = /^(\d{4}[B-DF-HJ-NP-TV-Z]{3}|[A-Z]{1,2}\d{4}[A-Z]{1,2})$/;
const MAX_YEAR = new Date().getFullYear() + 1;

/** Comprobación en el navegador; el servidor vuelve a validar y responde por campo. */
function validate(f: Record<FieldName, string>): Errors {
  const e: Errors = {};
  const plate = f.licensePlate.toUpperCase().replace(/[\s-]/g, '');
  if (!plate) e.licensePlate = 'Escribe la matrícula.';
  else if (!PLATE_RE.test(plate)) e.licensePlate = 'Matrícula no válida. Ejemplo: 1234 BCD.';
  if (!f.make.trim()) e.make = 'Escribe la marca.';
  if (!f.model.trim()) e.model = 'Escribe el modelo.';
  if (f.year) {
    const y = Number(f.year);
    if (!Number.isInteger(y) || y < 1950 || y > MAX_YEAR) e.year = `Entre 1950 y ${MAX_YEAR}.`;
  }
  if (f.odometerKm) {
    const km = Number(f.odometerKm.replace(/\./g, ''));
    if (!Number.isInteger(km) || km < 0) e.odometerKm = 'Solo números, sin decimales.';
  }
  if (f.vin && !/^[A-HJ-NPR-Z0-9]{17}$/i.test(f.vin.trim())) e.vin = 'El VIN tiene 17 caracteres (sin I, O ni Q).';
  return e;
}

/** Hoja "Registrar vehículo": modal en escritorio, hoja inferior en móvil. */
export function RegisterVehicleSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (v: ClientVehicle) => void }) {
  const { apiFetch } = useAuth();
  const [form, setForm] = useState<Record<FieldName, string>>({ licensePlate: '', make: '', model: '', year: '', odometerKm: '', vin: '' });
  const [type, setType] = useState<VehicleType>('turismo');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus();
    };
  }, [busy, onClose]);

  const set = (k: FieldName) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    try {
      const v = await registerVehicle(apiFetch, {
        licensePlate: form.licensePlate,
        make: form.make.trim(),
        model: form.model.trim(),
        year: form.year ? Number(form.year) : null,
        odometerKm: form.odometerKm ? Number(form.odometerKm.replace(/\./g, '')) : null,
        vehicleType: type,
        vin: form.vin.trim() || undefined,
      });
      onCreated(v);
    } catch (err) {
      if (err instanceof ClientApiError && Object.keys(err.fields).length) {
        const fe: Errors = {};
        for (const [k, msgs] of Object.entries(err.fields)) fe[k as FieldName] = msgs[0];
        setErrors(fe);
      } else {
        setFormError(err instanceof Error ? err.message : 'No se ha podido registrar el vehículo.');
      }
    } finally {
      setBusy(false);
    }
  };

  const field = (k: FieldName, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={cx('cl-field', errors[k] && 'has-error')}>
      <span className="field-label">{label}</span>
      <input
        className="cl-input"
        value={form[k]}
        onChange={set(k)}
        aria-invalid={errors[k] ? true : undefined}
        aria-describedby={errors[k] ? `err-${k}` : undefined}
        {...props}
      />
      {errors[k] && (
        <span className="slot-error" id={`err-${k}`}>
          {errors[k]}
        </span>
      )}
    </label>
  );

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form ref={ref} className="modal cl-form" role="dialog" aria-modal="true" aria-labelledby="rv-title" onSubmit={submit} noValidate>
        <header className="modal-head">
          <h2 id="rv-title">Registrar vehículo</h2>
          <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose} disabled={busy}>
            <X aria-hidden />
          </button>
        </header>

        <div className="modal-body">
          {field('licensePlate', 'Matrícula', {
            placeholder: '1234 BCD',
            autoComplete: 'off',
            autoCapitalize: 'characters',
            spellCheck: false,
            className: 'cl-input cl-input-plate',
          })}
          <div className="cl-grid-2">
            {field('make', 'Marca', { placeholder: 'Seat', autoComplete: 'off' })}
            {field('model', 'Modelo', { placeholder: 'León', autoComplete: 'off' })}
          </div>
          <div className="cl-grid-2">
            {field('year', 'Año', { inputMode: 'numeric', placeholder: '2021' })}
            {field('odometerKm', 'Kilómetros', { inputMode: 'numeric', placeholder: '45000' })}
          </div>
          <div className="cl-field">
            <span className="field-label" id="rv-type">
              Tipo
            </span>
            <div className="seg cl-seg-5" role="group" aria-labelledby="rv-type">
              {VEHICLE_TYPES.map((t) => (
                <button key={t.value} type="button" aria-pressed={type === t.value} onClick={() => setType(t.value)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          {field('vin', 'VIN (opcional)', { placeholder: '17 caracteres', autoComplete: 'off', autoCapitalize: 'characters', spellCheck: false })}
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
        </div>

        <footer className="modal-foot">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" loading={busy}>
            Registrar vehículo
          </Button>
        </footer>
      </form>
    </div>
  );
}
