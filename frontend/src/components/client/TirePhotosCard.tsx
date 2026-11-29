import { Camera, ImagePlus, Loader2, ScanLine, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { cx } from '@/lib/format';
import {
  PHOTO_KIND_LABEL,
  PHOTO_POSITION_LABEL,
  PHOTO_POSITION_SHORT,
  apiUrl,
  type PhotoKind,
  type PhotoPosition,
  type TirePhoto,
} from '@/services/client';
import type { UploadState } from './Video360Card';

export const PHOTO_POSITIONS: PhotoPosition[] = ['front_left', 'front_right', 'rear_left', 'rear_right', 'spare'];

const KIND_HINT: Record<PhotoKind, string> = {
  sidewall: 'De costat, amb la roda sencera a la foto i la mida del flanc llegible (per exemple, 225/45 R17).',
  tread_general: 'Des de dalt, amb la banda de rodament sencera i els solcs ben enfocats.',
};

/** Fotos de las llantas: elegir rueda y tipo de foto, hacerla con la cámara o subirla, y ver las ya enviadas. */
export function TirePhotosCard({
  photos,
  position,
  onPosition,
  kind,
  onKind,
  upload,
  onFile,
  onDelete,
  onReview,
}: {
  photos: TirePhoto[];
  position: PhotoPosition;
  onPosition: (p: PhotoPosition) => void;
  kind: PhotoKind;
  onKind: (k: PhotoKind) => void;
  upload: UploadState;
  onFile: (file: File, mode: 'camera_capture' | 'upload_file') => void;
  /** Borra la foto (tras confirmar). Rechaza con el mensaje si no se ha podido. */
  onDelete?: (photoId: string) => Promise<void>;
  /** Abre la hoja «Revisa el pneumàtic» (flanco en ráfaga + surcos con arco) de la rueda elegida. */
  onReview?: () => void;
  
}) {
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** Foto con la confirmación abierta (sin window.confirm: hay navegadores que lo bloquean). */
  const [asking, setAsking] = useState<string | null>(null);
  const remove = async (ph: TirePhoto) => {
    if (!onDelete) return;
    setAsking(null);
    setDeleting(ph.photo_id);
    setDeleteError(null);
    try {
      await onDelete(ph.photo_id);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'No s’ha pogut suprimir la foto.');
    } finally {
      setDeleting(null);
    }
  };
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const busy = upload.phase === 'uploading';
  const byPos = (p: PhotoPosition) => photos.filter((ph) => ph.tire_position === p);
  const shown = byPos(position);

  const pick = (mode: 'camera_capture' | 'upload_file') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFile(f, mode);
  };

  return (
    <section className="cl-card cl-section" id="fotos-ruedas" aria-labelledby="tp-title" data-enter="card">
      <div className="cl-section-head">
        <h2 id="tp-title">Fotos de les rodes</h2>
        <span className="cl-count num">{Math.min(4, new Set(photos.filter((p) => p.tire_position !== 'spare').map((p) => p.tire_position)).size)} de 4 amb foto</span>
      </div>

      <div className="cl-field">
        <span className="field-label" id="tp-pos">
          Roda
        </span>
        <div className="cl-tires" role="group" aria-labelledby="tp-pos">
          {PHOTO_POSITIONS.map((p) => {
            const n = byPos(p).length;
            return (
              <button key={p} type="button" className={cx('cl-tire-btn', n > 0 && 'has-photo')} aria-pressed={position === p} onClick={() => onPosition(p)}>
                <span>{PHOTO_POSITION_SHORT[p]}</span>
                <span className="cl-tire-n num">{n ? `${n} ${n === 1 ? 'foto' : 'fotos'}` : 'Sense foto'}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="cl-field">
        <span className="field-label" id="tp-kind">
          Què cal fotografiar
        </span>
        <div className="seg seg-2" role="group" aria-labelledby="tp-kind">
          {(['sidewall', 'tread_general'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => onKind(k)}>
              {PHOTO_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <p className="cl-hint">{KIND_HINT[kind]}</p>
      </div>

      {upload.phase === 'uploading' && (
        <div className="cl-progress" role="status">
          <span>
            S’està enviant la foto… <span className="num">{Math.round(upload.progress * 100)} %</span>
          </span>
          <span className="cl-progress-bar">
            <span style={{ width: `${upload.progress * 100}%` }} />
          </span>
        </div>
      )}
      {upload.phase === 'error' && (
        <p className="form-error" role="alert">
          {upload.message}
        </p>
      )}
      {upload.phase === 'done' && (
        <p className="result-ok" role="status">
          {upload.message}
        </p>
      )}

      {onReview && (
        <div className="cl-actions">
          <Button size="lg" icon={<ScanLine />} onClick={onReview}>
            Revisa el pneumàtic
          </Button>
        </div>
      )}
      <p className="cl-hint">O bé puja una foto solta:</p>
      <div className="cl-actions">
        <Button size="lg" variant="secondary" icon={<Camera />} onClick={() => cameraInput.current?.click()} loading={busy}>
          Fes una foto
        </Button>
        <Button size="lg" variant="secondary" icon={<ImagePlus />} onClick={() => galleryInput.current?.click()} disabled={busy}>
          Tria de la galeria
        </Button>
      </div>

      <div className="cl-gallery">
        <h3>{PHOTO_POSITION_LABEL[position]}</h3>
        {shown.length === 0 ? (
          <p className="cl-muted">Encara no hi ha fotos d’aquesta roda.</p>
        ) : (
          <ul className="cl-thumbs">
            {shown.map((ph) => (
              <li key={ph.photo_id}>
                <a href={apiUrl(ph.imageUrl)} target="_blank" rel="noreferrer" className="cl-thumb" aria-label={`Obre la foto: ${PHOTO_KIND_LABEL[ph.photo_kind]}, ${PHOTO_POSITION_LABEL[ph.tire_position]}`}>
                  <img src={apiUrl(ph.imageUrl)} alt="" loading="lazy" />
                  <span className="cl-thumb-tag">{PHOTO_KIND_LABEL[ph.photo_kind]}</span>
                </a>
                {onDelete &&
                  (asking === ph.photo_id ? (
                    <div className="cl-thumb-confirm" role="group" aria-label="Confirma que vols suprimir la foto">
                      <span>Vols suprimir-la?</span>
                      <button type="button" className="btn btn-sm cl-del-yes" onClick={() => remove(ph)}>
                        Sí, suprimeix-la
                      </button>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => setAsking(null)}>
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="cl-thumb-del"
                      aria-label={`Suprimeix la foto: ${PHOTO_KIND_LABEL[ph.photo_kind]}, ${PHOTO_POSITION_LABEL[ph.tire_position]}`}
                      onClick={() => setAsking(ph.photo_id)}
                      disabled={deleting !== null}
                    >
                      {deleting === ph.photo_id ? <Loader2 className="spin" aria-hidden /> : <Trash2 aria-hidden />}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        )}
        {deleteError && (
          <p className="form-error" role="alert">
            {deleteError}
          </p>
        )}
      </div>

      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={pick('camera_capture')} />
      <input ref={galleryInput} type="file" accept="image/*" hidden onChange={pick('upload_file')} />
    </section>
  );
}
