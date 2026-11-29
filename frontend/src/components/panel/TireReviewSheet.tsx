import { Camera, Check, Images, Ruler, ScanLine, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import type { TireAnalysis, TirePosition, TreadDepthResult } from '@/data/types';
import { cx } from '@/lib/format';
import { POSITIONS, POSITION_SHORT, formatDepth } from '@/lib/tires';
import * as api from '@/services/rodiApi';

/**
 * «Revisar neumático», como en la demo del taller:
 * - Flanco: fotos seguidas con la cámara abierta. Cada foto se lee al momento en el
 *   servidor mientras el mecánico hace las siguientes; medida, carga/velocidad, marca y
 *   DOT salen del voto de todas (POST /demo/burst/photo).
 * - Profundidad: una foto de la banda con el arco amarillo de guía; el servidor estima
 *   los tres surcos comparándolos con neumáticos medidos con profundímetro
 *   (POST /demo/grooves). Experimental: siempre «revisar».
 */
export interface TireReviewHandlers {
  getSession: () => Promise<string>;
  /** Lectura del flanco votada; `copiedTo` = ruedas a las que el servidor copió medida y marca. */
  onSidewall: (tire: TirePosition, analysis: TireAnalysis, copiedTo: TirePosition[]) => void;
  onTread: (tire: TirePosition, tread: TreadDepthResult) => void;
}

type Mode = 'menu' | 'burst' | 'grooves';

export function TireReviewSheet({
  initialTire,
  onClose,
  handlers,
}: {
  initialTire: TirePosition;
  onClose: () => void;
  handlers: TireReviewHandlers;
}) {
  const [tire, setTire] = useState(initialTire);
  const [mode, setMode] = useState<Mode>('menu');
  const [last, setLast] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && mode === 'menu' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus();
    };
  }, [mode, onClose]);

  if (mode === 'burst')
    return (
      <BurstCamera
        tire={tire}
        handlers={handlers}
        onDone={(msg) => {
          setLast(msg);
          setMode('menu');
        }}
      />
    );
  if (mode === 'grooves')
    return (
      <GrooveCamera
        tire={tire}
        handlers={handlers}
        onDone={(msg) => {
          setLast(msg);
          setMode('menu');
        }}
      />
    );

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby="tr-title">
        <header className="modal-head">
          <h2 id="tr-title">Revisar neumático</h2>
          <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}>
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
                    setLast(null);
                  }}
                  {...(i === 0 ? { 'data-autofocus': true } : {})}
                >
                  {POSITION_SHORT[p]}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="capture-option" onClick={() => setMode('burst')}>
            <span className="capture-icon" aria-hidden>
              <ScanLine />
            </span>
            <span className="capture-text">
              <span className="capture-title">Flanco · fotos seguidas</span>
              <span className="capture-hint">
                Haz fotos de cerca alrededor de la rueda sin esperar. Medida, carga, marca y DOT salen de todas juntas.
              </span>
            </span>
          </button>

          <button type="button" className="capture-option" onClick={() => setMode('grooves')}>
            <span className="capture-icon" aria-hidden>
              <Ruler />
            </span>
            <span className="capture-text">
              <span className="capture-title">Profundidad · surcos con el arco</span>
              <span className="capture-hint">
                Una foto de la banda encajando la goma en el arco amarillo. Estima interior, centro y exterior.
              </span>
            </span>
          </button>

          {last && (
            <p className="result-ok" role="status">
              <Check aria-hidden />
              {last}
            </p>
          )}
        </div>

        <footer className="modal-foot">
          <Button variant="secondary" onClick={onClose}>
            {last ? 'Terminar' : 'Cancelar'}
          </Button>
        </footer>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------ */

const FIELD_LABEL = { size: 'Medida', service: 'Carga/vel.', brand: 'Marca', dot: 'DOT' } as const;
type FieldKey = keyof typeof FIELD_LABEL;

async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('NO_CAMERA');
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
  });
}

function useTorch(stream: MediaStream | null) {
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const track = stream?.getVideoTracks()[0];
    const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
    setAvailable(Boolean(caps.torch));
  }, [stream]);
  const toggle = () => {
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    const next = !on;
    track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).then(() => setOn(next)).catch(() => {});
  };
  return { available, on, toggle };
}

function grab(video: HTMLVideoElement, max: number, ratio?: number): Promise<Blob | null> {
  const W = video.videoWidth;
  const H = video.videoHeight;
  if (!W || !H) return Promise.resolve(null);
  // con `ratio` (ancho/alto) se recorta el centro, como hace la guía del arco (3:4)
  let sw = W;
  let sh = H;
  if (ratio) {
    sw = Math.min(W, H * ratio);
    sh = sw / ratio;
  }
  const s = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s);
  c.height = Math.round(sh * s);
  c.getContext('2d')!.drawImage(video, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
}

/** Imagen de galería con la orientación EXIF aplicada (y recortada al centro si hay `ratio`). */
async function fileToBlob(file: File, max: number, ratio?: number): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let sw = bmp.width;
  let sh = bmp.height;
  if (ratio) {
    sw = Math.min(bmp.width, bmp.height * ratio);
    sh = sw / ratio;
  }
  const s = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s);
  c.height = Math.round(sh * s);
  c.getContext('2d')!.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b ?? file), 'image/jpeg', 0.9));
}

function BurstCamera({
  tire,
  handlers,
  onDone,
}: {
  tire: TirePosition;
  handlers: TireReviewHandlers;
  onDone: (msg: string | null) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [sent, setSent] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [failed, setFailed] = useState(0);
  const [last, setLast] = useState<api.BurstResult | null>(null);
  const [finishing, setFinishing] = useState(false);
  const torch = useTorch(stream);
  const queue = useRef<Blob[]>([]);
  const busy = useRef(0);
  const session = useRef<Promise<string> | null>(null);
  const best = useRef<api.BurstResult | null>(null);

  // abre la cámara y empieza una ráfaga nueva para esta rueda
  useEffect(() => {
    let s: MediaStream | null = null;
    let cancelled = false;
    session.current = handlers.getSession().then(async (sid) => {
      await api.burstStart(sid, tire);
      return sid;
    });
    session.current.catch(() => setCamError('No hay conexión con la API de IA de Rodi.'));
    openCamera()
      .then((st) => {
        if (cancelled) return st.getTracks().forEach((t) => t.stop());
        s = st;
        setStream(st);
        if (video.current) {
          video.current.srcObject = st;
          video.current.play().catch(() => {});
        }
      })
      .catch((e) =>
        setCamError(
          e instanceof Error && e.message === 'NO_CAMERA'
            ? 'La cámara en directo necesita HTTPS o localhost. Puedes elegir fotos de la galería.'
            : 'No se ha podido abrir la cámara. Puedes elegir fotos de la galería.',
        ),
      );
    return () => {
      cancelled = true;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, [handlers, tire]);

  const pump = useCallback(() => {
    while (busy.current < 2 && queue.current.length) {
      const blob = queue.current.shift()!;
      busy.current++;
      (session.current ?? Promise.reject(new Error('sin sesión')))
        .then((sid) => api.burstPhoto(sid, tire, blob))
        .then((r) => {
          // las respuestas pueden llegar desordenadas: vale la que más fotos ha votado
          if (!best.current || r.burst.photos >= best.current.burst.photos) {
            best.current = r;
            setLast(r);
          }
        })
        .catch(() => setFailed((n) => n + 1))
        .finally(() => {
          busy.current--;
          setAnswered((n) => n + 1);
          pump();
        });
    }
  }, [tire]);

  const send = useCallback(
    (blob: Blob) => {
      setSent((n) => n + 1);
      queue.current.push(blob);
      pump();
    },
    [pump],
  );

  const shoot = async () => {
    if (!video.current) return;
    const blob = await grab(video.current, 3200);
    if (!blob) return;
    setFlash(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setFlash(false)));
    navigator.vibrate?.(30);
    send(blob);
  };

  const fromGallery = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      if (f.type.startsWith('image/')) send(await fileToBlob(f, 3200));
    }
  };

  // «Hecho»: espera a las últimas respuestas y guarda la lectura votada
  const finish = async () => {
    setFinishing(true);
    stream?.getTracks().forEach((t) => t.stop());
  };
  useEffect(() => {
    if (!finishing || answered < sent) return;
    const r = best.current;
    if (r) {
      handlers.onSidewall(tire, r, r.copied_to ?? []);
      const f = r.burst.fields;
      const read = (Object.keys(FIELD_LABEL) as FieldKey[]).filter((k) => f[k].done).map((k) => `${FIELD_LABEL[k]} ${f[k].value}`);
      const missing = (Object.keys(FIELD_LABEL) as FieldKey[]).filter((k) => !f[k].done).map((k) => FIELD_LABEL[k]);
      onDone(
        `${r.burst.photos} fotos · ` +
          (read.length ? read.join(' · ') : 'nada leído con seguridad') +
          (missing.length ? ` · falta: ${missing.join(', ')}` : ''),
      );
    } else onDone(sent ? 'No se ha podido leer ninguna foto.' : null);
  }, [finishing, answered, sent, handlers, tire, onDone]);

  const fields = last?.burst.fields;
  const pending = sent - answered;

  return (
    <div className="camera" role="dialog" aria-modal="true" aria-label="Fotos del flanco">
      <video ref={video} playsInline muted autoPlay />
      <div className={cx('camera-flash', flash && 'on')} aria-hidden />
      <div className="camera-top">
        <p className="camera-hint" aria-live="polite">
          {camError ?? 'Fotos de cerca (20–30 cm) alrededor de la rueda, luz de lado. La medida, la marca y el DOT (una sola cara) salen de todas.'}
        </p>
      </div>
      <div className="camera-bottom">
        <div className="camera-chips">
          {(Object.keys(FIELD_LABEL) as FieldKey[]).map((k) => {
            const f = fields?.[k];
            const doubt = k === 'dot' && !f?.done && f?.candidates?.length ? `${f.candidates[0][0]} ?` : null;
            return (
              <span key={k} className={cx('camera-chip', f?.done && 'done', doubt && 'half')}>
                {FIELD_LABEL[k]}
                {f?.done ? ` ✓ ${f.value}` : doubt ? ` ${doubt}` : ''}
              </span>
            );
          })}
        </div>
        <p className="camera-count num">
          {finishing ? `Guardando… ${answered}/${sent}` : `${sent} fotos${pending ? ` · leyendo ${pending}` : ''}${failed ? ` · ${failed} con error` : ''}`}
        </p>
        <div className="camera-row">
          <button type="button" className="btn btn-secondary" onClick={finish} disabled={finishing}>
            Hecho
          </button>
          <button
            type="button"
            className="camera-shutter"
            aria-label="Hacer foto"
            onClick={shoot}
            disabled={!stream || finishing}
          />
          {torch.available ? (
            <button type="button" className="btn btn-secondary" aria-pressed={torch.on} onClick={torch.toggle}>
              <Zap aria-hidden /> Luz
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => gallery.current?.click()} disabled={finishing}>
              <Images aria-hidden /> Galería
            </button>
          )}
        </div>
      </div>
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => fromGallery(e.target.files)} />
    </div>
  );
}

/* ------------------------------------------------------------------------------------ */

const GROOVE_RATIO = 3 / 4; // el comparador de surcos solo acepta fotos verticales 3:4

function GrooveCamera({
  tire,
  handlers,
  onDone,
}: {
  tire: TirePosition;
  handlers: TireReviewHandlers;
  onDone: (msg: string | null) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const torch = useTorch(stream);

  useEffect(() => {
    let s: MediaStream | null = null;
    let cancelled = false;
    openCamera()
      .then((st) => {
        if (cancelled) return st.getTracks().forEach((t) => t.stop());
        s = st;
        setStream(st);
        if (video.current) {
          video.current.srcObject = st;
          video.current.play().catch(() => {});
        }
      })
      .catch((e) =>
        setCamError(
          e instanceof Error && e.message === 'NO_CAMERA'
            ? 'La cámara en directo necesita HTTPS o localhost. Puedes elegir una foto de la galería.'
            : 'No se ha podido abrir la cámara. Puedes elegir una foto de la galería.',
        ),
      );
    return () => {
      cancelled = true;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const measure = async (blob: Blob | null) => {
    if (!blob) return;
    setBusy(true);
    setError(null);
    try {
      const sid = await handlers.getSession();
      const r = await api.measureGrooves(sid, tire, blob);
      const e = r.experimental_mm;
      if (e.left == null && e.middle == null && e.right == null) {
        setError('No hay suficientes neumáticos de referencia para estimar estos surcos. Mídelo con el profundímetro.');
        return;
      }
      const tread: TreadDepthResult = {
        outer_mm: e.left,
        center_mm: e.middle,
        inner_mm: e.right,
        method: 'groove_reference',
        notes: ['Estimación experimental: revisar con profundímetro.'],
      };
      handlers.onTread(tire, tread);
      stream?.getTracks().forEach((t) => t.stop());
      const f = (v: number | null) => (v == null ? '—' : `${formatDepth(v)} mm`);
      onDone(`Profundidad estimada · exterior ${f(e.left)} · centro ${f(e.middle)} · interior ${f(e.right)} (experimental)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido medir.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="camera camera-grooves" role="dialog" aria-modal="true" aria-label="Profundidad con el arco">
      <div className="groove-frame">
        <video ref={video} playsInline muted autoPlay />
        {/* Arco de guía: el contorno derecho de la goma tiene que caer encima */}
        <svg className="groove-arc" viewBox="0 0 300 400" aria-hidden>
          <path d="M 105 19 C 181 38 222 131 224 205 C 228 286 190 348 121 382" />
        </svg>
      </div>
      <div className="camera-top">
        <p className="camera-hint" aria-live="polite">
          {camError ?? 'Móvil vertical, un poco de lado y a media altura de la rueda. Flanco a la izquierda y el borde derecho de la goma sobre el arco amarillo.'}
        </p>
      </div>
      <div className="camera-bottom">
        {error && (
          <p className="camera-error" role="alert">
            {error}
          </p>
        )}
        <div className="camera-row">
          <button type="button" className="btn btn-secondary" onClick={() => onDone(null)} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            className="camera-shutter"
            aria-label="Capturar la banda"
            disabled={!stream || busy}
            onClick={async () => video.current && measure(await grab(video.current, 1600, GROOVE_RATIO))}
          >
            {busy && <Camera className="spin" aria-hidden />}
          </button>
          {torch.available ? (
            <button type="button" className="btn btn-secondary" aria-pressed={torch.on} onClick={torch.toggle}>
              <Zap aria-hidden /> Luz
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => gallery.current?.click()} disabled={busy}>
              <Images aria-hidden /> Galería
            </button>
          )}
        </div>
      </div>
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) measure(await fileToBlob(f, 1600, GROOVE_RATIO));
        }}
      />
    </div>
  );
}
