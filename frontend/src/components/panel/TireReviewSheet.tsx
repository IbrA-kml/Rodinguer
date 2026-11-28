import { Camera, Check, ImageIcon, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import type { CoinResult, TireAnalysis, TirePosition } from '@/data/types';
import { cx, formatBytes } from '@/lib/format';
import { POSITIONS, POSITION_SHORT, formatDepth } from '@/lib/tires';

type Zone = CoinResult['zone'];
const ZONE_LABEL: Record<Zone, string> = { inner: 'Interior', center: 'Centro', outer: 'Exterior' };

export interface TireReviewResult {
  tire: TirePosition;
  sidewall?: TireAnalysis;
  coin?: CoinResult;
  /** Parte del envío ha fallado; lo que sí ha llegado ya está guardado. */
  error?: string;
}

/** "+ Revisar neumático": foto del flanco (OCR) y foto de la moneda (profundidad). */
export function TireReviewSheet({
  initialTire,
  onClose,
  onSubmit,
}: {
  initialTire: TirePosition;
  onClose: () => void;
  onSubmit: (tire: TirePosition, sidewall: File | null, coin: { zone: Zone; file: File } | null) => Promise<TireReviewResult>;
}) {
  const [tire, setTire] = useState(initialTire);
  const [sidewall, setSidewall] = useState<File | null>(null);
  const [coin, setCoin] = useState<File | null>(null);
  const [zone, setZone] = useState<Zone>('inner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<TireReviewResult | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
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

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await onSubmit(tire, sidewall, coin ? { zone, file: coin } : null);
      setDone(result);
      if (result.sidewall) setSidewall(null);
      if (result.coin) setCoin(null);
      if (result.error) setError(result.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido enviar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="tr-title">
        <header className="modal-head">
          <h2 id="tr-title">Revisar neumático</h2>
          <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose} disabled={busy}>
            <X aria-hidden />
          </button>
        </header>

        <div className="modal-body">
          <div className="field">
            <span className="field-label" id="tr-tire">
              Rueda
            </span>
            <div className="seg" role="group" aria-labelledby="tr-tire">
              {POSITIONS.map((p, i) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={tire === p}
                  onClick={() => {
                    setTire(p);
                    setDone(null);
                  }}
                  disabled={busy}
                  {...(i === 0 ? { 'data-autofocus': true } : {})}
                >
                  {POSITION_SHORT[p]}
                </button>
              ))}
            </div>
          </div>

          <PhotoPick label="Foto del flanco" hint="Lectura OCR de medida, marca y DOT" file={sidewall} onFile={setSidewall} disabled={busy} />

          <div className="field">
            <span className="field-label" id="tr-zone">
              Foto de la moneda de 1 € en el surco
            </span>
            <div className="seg seg-3" role="group" aria-labelledby="tr-zone">
              {(Object.keys(ZONE_LABEL) as Zone[]).map((z) => (
                <button key={z} type="button" aria-pressed={zone === z} onClick={() => setZone(z)} disabled={busy}>
                  {ZONE_LABEL[z]}
                </button>
              ))}
            </div>
          </div>
          <PhotoPick label={`Moneda · ${ZONE_LABEL[zone].toLowerCase()}`} hint="Profundidad del dibujo en mm" file={coin} onFile={setCoin} disabled={busy} />

          {done && (
            <p className="result-ok" role="status">
              <Check aria-hidden />
              {[
                done.sidewall && `Flanco: ${done.sidewall.sidewall?.size_text ?? 'sin lectura clara'}`,
                done.coin && `${ZONE_LABEL[done.coin.zone]}: ${done.coin.depth_mm == null ? 'sin medida' : `${formatDepth(done.coin.depth_mm)} mm`}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <footer className="modal-foot">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {done ? 'Terminar' : 'Cancelar'}
          </Button>
          <Button onClick={send} disabled={!sidewall && !coin} loading={busy}>
            Enviar fotos
          </Button>
        </footer>
      </div>
    </div>
  );
}

function PhotoPick({
  label,
  hint,
  file,
  onFile,
  disabled,
}: {
  label: string;
  hint: string;
  file: File | null;
  onFile: (f: File | null) => void;
  disabled?: boolean;
}) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const take = (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return setError('Tiene que ser una foto.');
    if (f.size > 20 * 1024 * 1024) return setError('La foto supera los 20 MB.');
    setError(null);
    onFile(f);
  };

  return (
    <div className="field">
      {file ? (
        <div className="file-row">
          <span className="file-thumb">{preview ? <img src={preview} alt="" /> : <ImageIcon aria-hidden />}</span>
          <span className="file-text">
            <span className="file-name">{label}</span>
            <span className="file-size num">
              {file.name} · {formatBytes(file.size)}
            </span>
          </span>
          <button type="button" className="icon-btn" aria-label={`Quitar ${label.toLowerCase()}`} onClick={() => onFile(null)} disabled={disabled}>
            <Trash2 aria-hidden />
          </button>
        </div>
      ) : (
        <div className={cx('pick', error && 'has-error')}>
          <span className="pick-text">
            <span className="pick-label">{label}</span>
            <span className="pick-hint">{hint}</span>
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => gal.current?.click()} disabled={disabled}>
            Galería
          </button>
          <button type="button" className="btn btn-dark btn-sm" onClick={() => cam.current?.click()} disabled={disabled}>
            <Camera aria-hidden /> Cámara
          </button>
        </div>
      )}
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => take(e.target.files?.[0])} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => take(e.target.files?.[0])} />
      {error && <p className="slot-error">{error}</p>}
    </div>
  );
}
