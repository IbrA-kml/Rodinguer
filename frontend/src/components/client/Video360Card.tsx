import { Loader2, Upload, Video } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/Button';
import { zoneName } from '@/components/panel/VehicleDiagram';
import { cx, formatBytes, formatDateTime } from '@/lib/format';
import { VIDEO_STATUS_LABEL, apiUrl, type VideoJob } from '@/services/client';

export type UploadState = { phase: 'idle' } | { phase: 'uploading'; progress: number } | { phase: 'error'; message: string } | { phase: 'done'; message: string };

const SEV_LABEL = { alta: 'Greu', media: 'Mitjana', baja: 'Lleu' } as const;

/** Vídeo 360° del vehículo: guía de grabación, subida con progreso, estado de la IA y daños detectados. */
export function Video360Card({
  videos,
  upload,
  onFile,
}: {
  videos: VideoJob[];
  upload: UploadState;
  onFile: (file: File, mode: 'record_360' | 'upload_file') => void;
}) {
  const recordInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const latest = videos[0] ?? null;
  const busy = upload.phase === 'uploading';
  const danos = latest?.status === 'completed' ? (latest.ai_ficha?.danos ?? []) : [];

  const pick = (mode: 'record_360' | 'upload_file') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFile(f, mode);
  };

  return (
    <section className="cl-card cl-section" aria-labelledby="v360-title" data-enter="card">
      <div className="cl-section-head">
        <h2 id="v360-title">Vídeo 360°</h2>
        {latest && (
          <span className={cx('cl-pill', `is-${latest.status}`)}>
            {(latest.status === 'queued' || latest.status === 'processing') && <Loader2 className="spin" aria-hidden />}
            {VIDEO_STATUS_LABEL[latest.status]}
          </span>
        )}
      </div>

      {!latest && (
        <ol className="cl-steps">
          <li>
            <strong>Fes una volta completa</strong> al voltant del cotxe, a un o dos metres, sense pressa. N’hi ha prou amb uns 60 segons.
          </li>
          <li>
            <strong>Amb bona llum</strong> i el mòbil en horitzontal, a l’altura de la porta.
          </li>
          <li>
            <strong>La IA de Rodi</strong> marca els cops i les ratllades a l’esquema del cotxe.
          </li>
        </ol>
      )}

      {latest && (
        <div className="cl-video">
          <video key={latest.job_id} src={apiUrl(latest.streamUrl)} controls preload="metadata" playsInline aria-label="Últim vídeo 360° del vehicle" />
          <p className="cl-video-meta">
            {formatDateTime(latest.created_at)} · {latest.capture_mode === 'record_360' ? 'Gravat amb la càmera' : 'Pujat des d’un fitxer'} ·{' '}
            {formatBytes(Number(latest.file_size_bytes))}
          </p>
          {latest.status === 'completed' && (
            <div className="cl-damage">
              <h3>{danos.length ? `${danos.length} ${danos.length === 1 ? 'dany detectat' : 'danys detectats'}` : 'Cap dany detectat'}</h3>
              {danos.length > 0 && (
                <ul>
                  {danos.map((d) => (
                    <li key={d.id}>
                      <span className={cx('sev-dot', `is-${d.severidad}`)} aria-hidden />
                      <span className="cl-damage-text">
                        <strong>{zoneName(d.zona)}</strong> {d.descripcion}
                      </span>
                      <span className="cl-damage-sev">{SEV_LABEL[d.severidad]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {latest.status === 'failed' && <p className="slot-error">{latest.ai_error || 'La IA no ha pogut llegir el vídeo. Prova de tornar-lo a gravar.'}</p>}
        </div>
      )}

      {upload.phase === 'uploading' && (
        <div className="cl-progress" role="status">
          <span>
            S’està pujant el vídeo… <span className="num">{Math.round(upload.progress * 100)} %</span>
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

      <div className="cl-actions">
        <Button size="lg" icon={<Video />} onClick={() => recordInput.current?.click()} loading={busy}>
          {latest ? 'Grava un altre 360°' : 'Grava un 360°'}
        </Button>
        <Button size="lg" variant="secondary" icon={<Upload />} onClick={() => fileInput.current?.click()} disabled={busy}>
          Puja un vídeo
        </Button>
      </div>

      <input ref={recordInput} type="file" accept="video/*" capture="environment" hidden onChange={pick('record_360')} />
      <input ref={fileInput} type="file" accept="video/*" hidden onChange={pick('upload_file')} />
    </section>
  );
}
