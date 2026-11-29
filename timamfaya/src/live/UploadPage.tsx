import { AlertTriangle, ArrowLeft, Camera, Clock, Maximize, RefreshCw, Sun, Upload, Video, Footprints } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { DEFAULT_TEMPLATE_ID, useTemplateIndex } from '@/viewer/templates';
import { createSession, links, uploadVideo, type UploadHandle } from './api';
import { fmtMB } from './format';
import '@/styles/live.css';

type Phase =
  | { kind: 'idle' }
  | { kind: 'session'; file: File }
  | { kind: 'upload'; file: File; sent: number; total: number }
  | { kind: 'done'; file: File }
  | { kind: 'error'; file: File | null; message: string };

const TIPS = [
  { icon: <Footprints size={18} aria-hidden="true" />, text: 'Fes una volta sencera al cotxe, a poc a poc' },
  { icon: <Maximize size={18} aria-hidden="true" />, text: 'Que tot el cotxe hi càpiga en tot moment' },
  { icon: <Sun size={18} aria-hidden="true" />, text: 'Millor amb llum de dia, sense contrallum' },
  { icon: <Clock size={18} aria-hidden="true" />, text: 'Entre 30 i 60 segons de vídeo' },
];

/** Upload a 360° walk-around video and jump to the live reconstruction. */
export default function UploadPage() {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [fresh, setFresh] = useState(false) // default: use the high-quality precomputed model when the video is known;
  const templates = useTemplateIndex();
  const [carModel, setCarModel] = useState(DEFAULT_TEMPLATE_ID);
  const [drag, setDrag] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<HTMLInputElement>(null);
  const upload = useRef<UploadHandle | null>(null);
  const busy = phase.kind === 'session' || phase.kind === 'upload' || phase.kind === 'done';

  useEffect(() => () => upload.current?.abort(), []);

  const send = async (file: File) => {
    // Some Android pickers report an empty type: only reject what is clearly not a video.
    if (file.type && !file.type.startsWith('video/')) {
      setPhase({ kind: 'error', file: null, message: 'Aquest fitxer no és un vídeo. Tria un MP4, MOV o WEBM.' });
      return;
    }
    try {
      setPhase({ kind: 'session', file });
      const session = await createSession();
      setPhase({ kind: 'upload', file, sent: 0, total: file.size });
      upload.current = uploadVideo(session, file, fresh ? 'fresh' : 'auto', (sent, total) =>
        setPhase(p => (p.kind === 'upload' ? { ...p, sent, total } : p)), carModel);
      const { id } = await upload.current.promise;
      upload.current = null;
      setPhase({ kind: 'done', file });
      window.location.assign(links.live(session, id));
    } catch (e) {
      upload.current = null;
      if (e instanceof DOMException && e.name === 'AbortError') { setPhase({ kind: 'idle' }); return; }
      const msg = e instanceof Error ? e.message : String(e);
      setPhase({ kind: 'error', file, message: `No s’ha pogut pujar el vídeo (${msg}).` });
    }
  };

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void send(f);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (!busy) onFiles(e.dataTransfer.files);
  };

  const pct = phase.kind === 'upload' && phase.total > 0 ? Math.min(100, (phase.sent / phase.total) * 100) : phase.kind === 'done' ? 100 : 0;

  return (
    <main className="up">
      <span className="lv-stage-bg" aria-hidden="true" />
      <header className="lv-top is-static">
        <a className="btn glass" href="/demo/" aria-label="Tornar a la demo"><ArrowLeft size={20} aria-hidden="true" /></a>
        <div className="brand">
          <span className="brand-name">Timamfaya 3D</span>
          <span className="brand-sub">Rodi Motor Services</span>
        </div>
      </header>

      <div className="up-inner">
        <p className="lv-kicker">Nou vehicle</p>
        <h1 className="up-title">Grava el cotxe.<br /><span>Te’l tornem en 3D.</span></h1>
        <p className="up-lead">Un vídeo fent la volta al cotxe i en uns minuts el veuràs reconstruït en 3D, pas a pas, mentre la IA en revisa els danys.</p>

        <div
          className={`up-drop${drag ? ' is-drag' : ''}${busy ? ' is-busy' : ''}`}
          onDragOver={e => { e.preventDefault(); if (!busy) setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
        >
          {phase.kind === 'idle' || phase.kind === 'error' ? (
            <>
              <span className="up-drop-icon" aria-hidden="true"><Video size={30} /></span>
              <strong>Puja el vídeo 360°</strong>
              <span className="muted small">Arrossega’l aquí o tria’l del mòbil</span>
              <div className="up-buttons">
                <button type="button" className="btn primary" onClick={() => recRef.current?.click()}>
                  <Camera size={18} aria-hidden="true" /> Grava ara
                </button>
                <button type="button" className="btn secondary" onClick={() => pickRef.current?.click()}>
                  <Upload size={18} aria-hidden="true" /> Tria un vídeo
                </button>
              </div>
            </>
          ) : (
            <div className="up-progress" role="status" aria-live="polite">
              <span className="up-file">{phase.file.name || 'vídeo'}</span>
              <div className="lv-bar" role="progressbar" aria-label="Pujada" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
                <i style={{ transform: `scaleX(${pct / 100})` }} />
              </div>
              <div className="lv-progress-meta">
                <b>{Math.round(pct)} %</b>
                <span>
                  {phase.kind === 'session' ? 'Obrint sessió…'
                    : phase.kind === 'upload' ? `${fmtMB(phase.sent)} de ${fmtMB(phase.total)}`
                    : 'Fet! Obrint la reconstrucció…'}
                </span>
              </div>
              {phase.kind === 'upload' && (
                <button type="button" className="btn ghost small" onClick={() => upload.current?.abort()}>Cancel·la</button>
              )}
            </div>
          )}
          <input ref={pickRef} type="file" accept="video/*" hidden onChange={e => { onFiles(e.target.files); e.target.value = ''; }} />
          <input ref={recRef} type="file" accept="video/*" capture="environment" hidden onChange={e => { onFiles(e.target.files); e.target.value = ''; }} />
        </div>

        {phase.kind === 'error' && (
          <div className="up-error" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>{phase.message}</span>
            {phase.file && (
              <button type="button" className="btn secondary" onClick={() => phase.file && void send(phase.file)}>
                <RefreshCw size={16} aria-hidden="true" /> Torna-ho a provar
              </button>
            )}
          </div>
        )}

        {templates.length > 1 && (
          <fieldset className="up-models" disabled={busy}>
            <legend>Quin tipus de cotxe és?</legend>
            <div className="up-model-chips" role="radiogroup" aria-label="Tipus de cotxe">
              {templates.map(t => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={carModel === t.id}
                  className={`up-model-chip${carModel === t.id ? ' on' : ''}`}
                  onClick={() => setCarModel(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <label className="up-check">
          <input type="checkbox" checked={fresh} disabled={busy} onChange={e => setFresh(e.target.checked)} />
          <span>Reconstrueix de nou encara que ja n’hi hagi una de precalculada</span>
        </label>

        <ul className="up-tips" aria-label="Consells per gravar">
          {TIPS.map(t => <li key={t.text}>{t.icon}<span>{t.text}</span></li>)}
        </ul>
      </div>
    </main>
  );
}
