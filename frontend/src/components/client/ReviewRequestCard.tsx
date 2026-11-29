import { CircleCheck, Hourglass, Send } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/Button';
import { requestReview, type ClientVehicle } from '@/services/client';

/**
 * Enviar el vehicle a revisió. Fins que el client no ho fa, el taller no veu el vehicle
 * (ni les seves fotos): l'enviament crea una ordre de treball oberta i sense mecànic, que
 * apareix a «Sense assignar» de la llista de vehicles del taller.
 */
export function ReviewRequestCard({ vehicle, onSent }: { vehicle: ClientVehicle; onSent: () => Promise<unknown> | void }) {
  const { apiFetch } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const review = vehicle.review ?? null;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await requestReview(apiFetch, vehicle.id);
      await onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No s’ha pogut enviar a revisió.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cl-card cl-review" aria-labelledby="cl-review-title">
      <h2 id="cl-review-title">Revisió al taller</h2>
      {review ? (
        <p className="cl-review-state">
          {review.assigned ? <CircleCheck aria-hidden /> : <Hourglass aria-hidden />}
          <span>
            {review.assigned ? 'En revisió al taller' : 'Enviat a revisió · pendent que un mecànic l’accepti'}
            <span className="cl-review-order num"> · ordre {review.order_number}</span>
          </span>
        </p>
      ) : (
        <>
          <p className="cl-muted">
            El taller encara no veu aquest vehicle. Quan tinguis el vídeo 360° i les fotos de les rodes, envia’l a revisió.
          </p>
          <Button icon={<Send />} loading={busy} onClick={send}>
            Envia a revisió
          </Button>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
