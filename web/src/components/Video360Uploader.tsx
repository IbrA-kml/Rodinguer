import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  Upload,
  Circle,
  Square,
  CheckCircle2,
  Clock,
  Camera,
  RefreshCw,
} from 'lucide-react';
import { useRodiAuth } from '../auth/AuthContext';

interface Video360Job {
  job_id: string;
  created_at: string;
  license_plate: string | null;
  capture_mode: 'record_360' | 'upload_file';
  original_filename: string;
  file_size_bytes: number;
  duration_seconds: number | null;
  status: 'uploaded' | 'queued' | 'processing' | 'completed' | 'failed';
  streamUrl: string;
}

const WALKAROUND_STEPS = [
  '1. Frontal',
  '2. Lateral Izq.',
  '3. Trasera',
  '4. Lateral Der.',
];

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const Video360Uploader: React.FC = () => {
  const { apiFetch, getAuthHeaders } = useRodiAuth();

  const [mode, setMode] = useState<'record' | 'upload'>('record');
  const [licensePlate, setLicensePlate] = useState('4821-MTR');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [captureSource, setCaptureSource] = useState<'record_360' | 'upload_file'>('upload_file');
  const [videoDuration, setVideoDuration] = useState<number | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Video360Job[]>([]);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const canUseLiveCamera =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const loadJobs = async () => {
    try {
      const res = await apiFetch('/api/videos-360');
      if (res.ok) {
        const data = await res.json();
        setJobs(Array.isArray(data.jobs) ? data.jobs : []);
      }
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    loadJobs();
    return () => {
      stopStream();
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const setPreparedVideo = (file: File, source: 'record_360' | 'upload_file', duration?: number) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(url);
    setCaptureSource(source);
    setVideoDuration(duration ?? null);
    setFeedback(null);
  };

  const startLiveRecording = async () => {
    setCameraError(null);
    setFeedback(null);
    if (!canUseLiveCamera) {
      setCameraError(
        'La cámara en navegador requiere HTTPS o localhost. Usa el botón "Grabar con cámara del móvil" de abajo.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setCameraActive(true);
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        await liveVideoRef.current.play().catch(() => {});
      }

      const preferredTypes = [
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      const startTime = Date.now();
      recorder.onstop = () => {
        const elapsed = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        const finalMime = recorder.mimeType || 'video/webm';
        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const file = new File([blob], `rodi-360-${licensePlate || 'vehiculo'}-${Date.now()}.${ext}`, {
          type: finalMime,
        });
        setPreparedVideo(file, 'record_360', elapsed);
        stopStream();
      };

      recorderRef.current = recorder;
      recorder.start(500);
      setElapsedSec(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch {
      setCameraError(
        'No se pudo abrir la cámara en directo (permiso denegado o sin HTTPS). Puedes usar la cámara nativa del móvil o subir un vídeo.'
      );
    }
  };

  const stopLiveRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleFileInput = (
    e: React.ChangeEvent<HTMLInputElement>,
    source: 'record_360' | 'upload_file'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreparedVideo(file, source);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setUploadProgress(0);
    setFeedback(null);

    try {
      const authHeaders = await getAuthHeaders();
      const form = new FormData();
      form.append('video', selectedFile);
      form.append('licensePlate', licensePlate.trim() || '4821-MTR');
      form.append('captureMode', captureSource);
      form.append('platform', 'web');
      if (videoDuration) {
        form.append('durationSeconds', String(videoDuration));
      }

      const result = await new Promise<{ status: number; body: Record<string, unknown> }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', `${API_BASE_URL}/api/videos-360`);
          for (const [k, v] of Object.entries(authHeaders)) {
            xhr.setRequestHeader(k, v);
          }
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) {
              setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
            }
          };
          xhr.onload = () => {
            try {
              resolve({ status: xhr.status, body: JSON.parse(xhr.responseText || '{}') });
            } catch {
              resolve({ status: xhr.status, body: {} });
            }
          };
          xhr.onerror = () => reject(new Error('Error de red al subir el vídeo 360°'));
          xhr.send(form);
        }
      );

      if (result.status >= 200 && result.status < 300) {
        setFeedback(
          'Vídeo 360° subido y encolado en TigerData (status: queued). Listo para ser procesado por la IA 360° (rodi_damage → ficha.json).'
        );
        setSelectedFile(null);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        setUploadProgress(100);
        await loadJobs();
      } else {
        setFeedback(
          String(result.body.message || 'El servidor rechazó la subida del vídeo 360°.')
        );
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Error subiendo el vídeo 360° al servidor.'
      );
    } finally {
      setUploading(false);
    }
  };

  const activeSector = Math.min(3, Math.floor(elapsedSec / 6));

  return (
    <section className="panel panel-video360">
      <div className="panel-title">
        <h2>
          <Video size={18} /> Captura y Subida de Vídeo 360° (Listo para IA `rodi_damage`)
        </h2>
        <small>
          Graba una vuelta 360° alrededor del vehículo o sube un archivo MP4/MOV/WebM. Se guarda y
          encola en TigerData (`video_360_jobs`) para que la IA extraiga `ficha.json`.
        </small>
      </div>

      <div className="video360-toolbar">
        <div className="mode-tabs">
          <button
            type="button"
            className={`mode-tab ${mode === 'record' ? 'active' : ''}`}
            onClick={() => setMode('record')}
          >
            <Camera size={15} /> Grabar 360°
          </button>
          <button
            type="button"
            className={`mode-tab ${mode === 'upload' ? 'active' : ''}`}
            onClick={() => setMode('upload')}
          >
            <Upload size={15} /> Subir archivo
          </button>
        </div>

        <label className="plate-input-group">
          <span>Matrícula:</span>
          <input
            type="text"
            value={licensePlate}
            onChange={(e) => setLicensePlate(e.target.value.toUpperCase())}
            placeholder="4821-MTR"
            maxLength={14}
          />
        </label>
      </div>

      {mode === 'record' && (
        <div className="recorder-box">
          <div className="walkaround-steps">
            {WALKAROUND_STEPS.map((label, idx) => (
              <span
                key={label}
                className={`step-chip ${isRecording && activeSector === idx ? 'current' : ''}`}
              >
                {label}
              </span>
            ))}
          </div>

          {cameraActive && (
            <div className="live-camera-container">
              <video ref={liveVideoRef} playsInline muted className="video-preview" />
              {isRecording && (
                <div className="rec-badge">
                  <Circle size={10} fill="#ef4444" color="#ef4444" /> REC {elapsedSec}s • Camina en
                  círculo alrededor del coche
                </div>
              )}
            </div>
          )}

          <div className="recorder-controls">
            {!isRecording ? (
              <button type="button" className="btn-primary" onClick={startLiveRecording}>
                <Circle size={15} /> Iniciar grabación 360° en vivo
              </button>
            ) : (
              <button type="button" className="btn-logout" onClick={stopLiveRecording}>
                <Square size={15} /> Detener grabación ({elapsedSec}s)
              </button>
            )}

            <label className="btn-secondary file-label-btn">
              <Camera size={15} />
              <span>Grabar con cámara nativa del móvil</span>
              <input
                type="file"
                accept="video/*"
                capture="environment"
                hidden
                onChange={(e) => handleFileInput(e, 'record_360')}
              />
            </label>
          </div>

          {cameraError && <p className="notice-box">{cameraError}</p>}
        </div>
      )}

      {mode === 'upload' && (
        <label className="upload-dropzone">
          <Upload size={26} />
          <strong>Selecciona un vídeo 360° del vehículo</strong>
          <small>MP4, MOV o WebM (máx. 250 MB) — compatible con `ia360/CONTRATO.md`</small>
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/webm,video/*"
            hidden
            onChange={(e) => handleFileInput(e, 'upload_file')}
          />
        </label>
      )}

      {selectedFile && previewUrl && (
        <div className="selected-video-card">
          <video
            src={previewUrl}
            controls
            playsInline
            className="video-preview"
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) setVideoDuration(Math.round(dur));
            }}
          />
          <div className="selected-video-meta">
            <div>
              <strong>{selectedFile.name}</strong>
              <small>
                {formatBytes(selectedFile.size)}
                {videoDuration ? ` • ${videoDuration}s` : ''} •{' '}
                {captureSource === 'record_360' ? 'Grabación 360°' : 'Archivo subido'}
              </small>
            </div>
            <button
              type="button"
              className="btn-primary"
              disabled={uploading}
              onClick={handleUpload}
            >
              <Upload size={16} />
              <span>{uploading ? `Subiendo ${uploadProgress}%...` : 'Subir y encolar para IA 360°'}</span>
            </button>
          </div>

          {uploading && (
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${uploadProgress}%` }} />
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div className="ai-response-box">
          <CheckCircle2 size={16} />
          <span>{feedback}</span>
        </div>
      )}

      <div className="jobs-list-section">
        <div className="jobs-list-header">
          <h3>
            <Clock size={15} /> Cola de Vídeos 360° ({jobs.length})
          </h3>
          <button type="button" className="btn-icon-small" onClick={loadJobs}>
            <RefreshCw size={14} /> Actualizar
          </button>
        </div>

        {jobs.length === 0 ? (
          <p className="empty-jobs">
            Todavía no hay vídeos 360° subidos. Graba o selecciona uno arriba para encolarlo en
            TigerData.
          </p>
        ) : (
          <div className="jobs-grid">
            {jobs.map((job) => (
              <div key={job.job_id} className="job-item">
                <div className="job-item-top">
                  <strong>{job.license_plate || 'Sin matrícula'}</strong>
                  <span className={`job-status job-${job.status}`}>
                    {job.status === 'queued'
                      ? 'En cola IA 360°'
                      : job.status === 'completed'
                      ? 'Analizado (ficha.json)'
                      : job.status}
                  </span>
                </div>
                <small>
                  {job.original_filename} • {formatBytes(Number(job.file_size_bytes || 0))}
                  {job.duration_seconds ? ` • ${Math.round(job.duration_seconds)}s` : ''}
                </small>
                <a
                  href={`${API_BASE_URL}${job.streamUrl}`}
                  target="_blank"
                  rel="noreferrer"
                  className="job-stream-link"
                >
                  Ver vídeo subido
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
