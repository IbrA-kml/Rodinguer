import { useEffect, useState } from 'react';
import { DAMAGE_TYPE_LABEL, SEVERITY_LABEL, VEHICLE_PART_LABEL, VEHICLE_PARTS } from '@/data/labels';
import type { Damage, DamageType, Severity, VehiclePart } from '@/data/types';
import { Button, Field, Modal, Select, Textarea } from '../ui';

export type NewDamage = Omit<Damage, 'id' | 'detectedAt'>;

/** Alta manual de un daño por parte del técnico. */
export function AddDamageModal({
  open,
  onClose,
  onSubmit,
  defaultPart,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (d: NewDamage) => Promise<void> | void;
  defaultPart?: VehiclePart;
}) {
  const [part, setPart] = useState<VehiclePart>(defaultPart ?? 'parachoques_delantero');
  const [type, setType] = useState<DamageType>('aranazo');
  const [severity, setSeverity] = useState<Severity>('leve');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setPart(defaultPart ?? 'parachoques_delantero');
      setType('aranazo');
      setSeverity('leve');
      setNotes('');
    }
  }, [open, defaultPart]);

  const submit = async () => {
    setSaving(true);
    try {
      await onSubmit({ part, type, severity, notes: notes.trim() || undefined, source: 'manual', status: 'confirmada' });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Añadir daño manualmente"
      description="Los daños añadidos por un técnico quedan confirmados directamente."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} loading={saving}>
            Añadir daño
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Pieza afectada" required>
          <Select value={part} onChange={(e) => setPart(e.target.value as VehiclePart)}>
            {VEHICLE_PARTS.map((p) => (
              <option key={p} value={p}>
                {VEHICLE_PART_LABEL[p]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="form-grid">
          <Field label="Tipo de daño" required>
            <Select value={type} onChange={(e) => setType(e.target.value as DamageType)}>
              {Object.entries(DAMAGE_TYPE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Gravedad" required>
            <Select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
              {Object.entries(SEVERITY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Observaciones" hint="Opcional. Ubicación exacta, tamaño, etc.">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej.: arañazo de 5 cm bajo la maneta" />
        </Field>
      </div>
    </Modal>
  );
}
