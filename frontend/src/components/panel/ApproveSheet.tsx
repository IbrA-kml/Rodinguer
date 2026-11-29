import { Check, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import type { VehicleRecord } from '@/data/types';
import { POSITIONS, POSITION_SHORT, HEALTH_LABEL, formatDepth, lifeRatio, minDepth, tireHealth } from '@/lib/tires';

export interface Approval {
  at: string;
  by: string | null;
}

/** Matrícula española (1234-BCD o B-1234-XY), con o sin espacios/guiones. */
const PLATE_RE = /^(\d{4}\s*-?\s*[B-DF-HJ-NP-TV-Z]{3}|[A-Z]{1,2}\s*-?\s*\d{4}\s*-?\s*[A-Z]{1,2})$/i;

/**
 * El OK del mecánico. El informe del cliente solo existe después: se guarda en Tiger Data una
 * copia de lo revisado (ruedas + daños confirmados) y el cliente la ve en su portal, enlazada
 * a su vehículo por la matrícula (o a su email).
 */
export function ApproveSheet({
  record,
  onClose,
  onApproved,
  acceptedExtra = [],
}: {
  record: VehicleRecord;
  /** Deteccions de la IA (modo referencia, ids +1000) que el taller ha acceptat: també van al PDF. */
  acceptedExtra?: number[];
  onClose: () => void;
  onApproved: (a: Approval) => void;
}) {
  const { apiFetch } = useAuth();
  const [plate, setPlate] = useState(PLATE_RE.test(record.vehicle.plate) ? record.vehicle.plate : '');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  // segon pas: «Estàs segur?» — un cop enviat, la revisió queda tancada
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const danos = record.ficha?.danos ?? [];
  const measured = POSITIONS.filter((p) => minDepth(record.tires[p].tread_depth) != null).length;
  const read = POSITIONS.filter((p) => record.tires[p].sidewall?.size_text).length;
  const plateOk = PLATE_RE.test(plate.trim());

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const report = {
        schema: 'rodi.client-report/v1',
        session: record.session,
        vehicle: record.vehicle,
        tires: record.tires,
        ficha: record.ficha,
        evidenceBase: record.evidenceBase,
        // el que surt al PDF (format de l'informe de Rodi): els danys acceptats i el vídeo
        pdf: { accepted: [...(record.ficha?.danos ?? []).map((d) => d.id), ...acceptedExtra], video: record.videoId ?? null },
        summary: POSITIONS.map((p) => ({
          tire: p,
          min_mm: minDepth(record.tires[p].tread_depth),
          life_to_legal: lifeRatio(record.tires[p].tread_depth),
          health: tireHealth(record.tires[p].tread_depth),
        })),
      };
      const r = await apiFetch(`/api/inspections/${encodeURIComponent(record.session!)}/approve`, {
        method: 'POST',
        body: JSON.stringify({ report, licensePlate: plate.trim(), clientEmail: email.trim() || undefined }),
      });
      const body = (await r.json().catch(() => ({}))) as { approved?: { approved_at: string; approved_by_name: string | null }; message?: string };
      if (!r.ok || !body.approved) throw new Error(body.message || `No s’ha pogut aprovar (HTTP ${r.status}).`);
      onApproved({ at: body.approved.approved_at, by: body.approved.approved_by_name });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No hi ha connexió amb l’API.');
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="ap-title">
        <header className="modal-head">
          <h2 id="ap-title">Aprova l’informe i envia’l al client</h2>
          <button type="button" className="icon-btn" aria-label="Tanca" onClick={onClose} disabled={busy}>
            <X aria-hidden />
          </button>
        </header>
        <div className="modal-body">
          <ul className="approve-list">
            {POSITIONS.map((p) => {
              const t = record.tires[p];
              const min = minDepth(t.tread_depth);
              const life = lifeRatio(t.tread_depth);
              return (
                <li key={p}>
                  <span className="approve-tire">{POSITION_SHORT[p]}</span>
                  <span className="num">{t.sidewall?.size_text ?? 'mida sense llegir'}</span>
                  <span className="num">
                    {min == null ? 'sense mesurar' : `${formatDepth(min)} mm · ${Math.round((life ?? 0) * 100)} % · ${HEALTH_LABEL[tireHealth(t.tread_depth)]}`}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="approve-sum">
            <Check aria-hidden /> {read}/4 flancs llegits · {measured}/4 rodes mesurades · {danos.length} danys confirmats
            {record.ficha?.descartados?.length ? ` · ${record.ficha.descartados.length} descartados` : ''}
          </p>
          <label className="field">
            <span className="field-label">Matrícula del vehicle</span>
            <input className="text-input" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="1234-BCD" autoComplete="off" />
            <span className="field-hint">L’informe arribarà al client que tingui registrat aquest vehicle.</span>
          </label>
          <label className="field">
            <span className="field-label">Correu electrònic del client (opcional)</span>
            <input className="text-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@correo.com" autoComplete="off" />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
        {confirming ? (
          <footer className="modal-foot approve-confirm" role="alertdialog" aria-labelledby="approve-confirm-q" aria-describedby="approve-confirm-note">
            <div className="approve-confirm-text">
              <strong id="approve-confirm-q">Estàs segur?</strong>
              <small id="approve-confirm-note">No hi ha volta enrere: la revisió es tanca i ni tu ni el client podreu modificar els danys.</small>
            </div>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
              Torna
            </Button>
            <Button icon={<Send />} onClick={send} loading={busy} autoFocus>
              Sí, envia l’informe
            </Button>
          </footer>
        ) : (
          <footer className="modal-foot">
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel·la
            </Button>
            <Button icon={<Send />} onClick={() => setConfirming(true)} disabled={!plateOk && !email.trim()}>
              Aprova i envia
            </Button>
          </footer>
        )}
      </div>
    </div>
  );
}
