import React, { useEffect, useState } from 'react';
import { Camera, Upload, CheckCircle2, RefreshCw, Image as ImageIcon } from 'lucide-react';
import { useRodiAuth } from '../auth/AuthContext';

export type TirePositionKey = 'front_left' | 'front_right' | 'rear_left' | 'rear_right' | 'spare';
type PhotoKind = 'sidewall' | 'tread_coin' | 'tread_general';
type TreadZone = '' | 'inner' | 'center' | 'outer';

interface TirePhotoJob {
  photo_id: string;
  created_at: string;
  uploader_role: string;
  license_plate: string | null;
  tire_position: TirePositionKey;
  photo_kind: PhotoKind;
  tread_zone: string | null;
  original_filename: string;
  status: string;
  imageUrl: string;
}

interface TirePhotoUploaderProps {
  defaultPosition?: TirePositionKey;
}

const POSITION_LABELS: Record<TirePositionKey, string> = {
  front_left: 'Delantero Izq.',
  front_right: 'Delantero Der.',
  rear_left: 'Trasero Izq.',
  rear_right: 'Trasero Der.',
  spare: 'Repuesto',
};

const KIND_LABELS: Record<PhotoKind, string> = {
  sidewall: 'Flanco (OCR medida / DOT)',
  tread_coin: 'Dibujo con moneda 1 €',
  tread_general: 'Dibujo general',
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export const TirePhotoUploader: React.FC<TirePhotoUploaderProps> = ({
  defaultPosition = 'front_left',
}) => {
  const { user, apiFetch } = useRodiAuth();
  const [licensePlate, setLicensePlate] = useState('4821-MTR');
  const [tirePosition, setTirePosition] = useState<TirePositionKey>(defaultPosition);
  const [photoKind, setPhotoKind] = useState<PhotoKind>('sidewall');
  const [treadZone, setTreadZone] = useState<TreadZone>('center');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<'camera_capture' | 'upload_file'>('upload_file');
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [photos, setPhotos] = useState<TirePhotoJob[]>([]);

  useEffect(() => {
    setTirePosition(defaultPosition);
  }, [defaultPosition]);

  const loadPhotos = async () => {
    try {
      const res = await apiFetch('/api/tire-photos');
      if (res.ok) {
        const data = await res.json();
        setPhotos(Array.isArray(data.photos) ? data.photos : []);
      }
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    loadPhotos();
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  const handleSelectPhoto = (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'camera_capture' | 'upload_file'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setCaptureMode(mode);
    setFeedback(null);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setFeedback(null);

    try {
      const form = new FormData();
      form.append('photo', selectedFile);
      form.append('licensePlate', licensePlate.trim() || '4821-MTR');
      form.append('tirePosition', tirePosition);
      form.append('photoKind', photoKind);
      if (photoKind !== 'sidewall' && treadZone) {
        form.append('treadZone', treadZone);
      }
      form.append('captureMode', captureMode);
      form.append('platform', 'web');

      const res = await apiFetch('/api/tire-photos', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (res.ok) {
        setFeedback(
          `Foto de rueda (${POSITION_LABELS[tirePosition]} • ${KIND_LABELS[photoKind]}) subida y encolada en TigerData (rol: ${user?.role}).`
        );
        setSelectedFile(null);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        await loadPhotos();
      } else {
        setFeedback(data.message || 'No se pudo subir la foto de la rueda.');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error de red subiendo foto.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="panel panel-tire-photo">
      <div className="panel-title">
        <h2>
          <Camera size={18} /> Foto de la Rueda (Flanco OCR / Dibujo 1 €) — Rol: {user?.role}
        </h2>
        <small>
          Disponible para Cliente, Mecánico y Admin. Se guarda en TigerData (`tire_photo_jobs`)
          lista para las IAs `/tires/sidewall` y `/tires/tread/coin`.
        </small>
      </div>

      <div className="tire-photo-controls-grid">
        <label className="field-col">
          <span>Matrícula</span>
          <input
            type="text"
            value={licensePlate}
            onChange={(e) => setLicensePlate(e.target.value.toUpperCase())}
            maxLength={14}
          />
        </label>

        <label className="field-col">
          <span>Posición de la rueda</span>
          <select
            value={tirePosition}
            onChange={(e) => setTirePosition(e.target.value as TirePositionKey)}
          >
            {Object.entries(POSITION_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="field-col">
          <span>Tipo de captura</span>
          <select
            value={photoKind}
            onChange={(e) => setPhotoKind(e.target.value as PhotoKind)}
          >
            {Object.entries(KIND_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>

        {photoKind !== 'sidewall' && (
          <label className="field-col">
            <span>Zona del surco</span>
            <select
              value={treadZone}
              onChange={(e) => setTreadZone(e.target.value as TreadZone)}
            >
              <option value="inner">Interior</option>
              <option value="center">Central</option>
              <option value="outer">Exterior</option>
            </select>
          </label>
        )}
      </div>

      <div className="recorder-controls">
        <label className="btn-primary file-label-btn">
          <Camera size={16} />
          <span>Hacer foto de la rueda (Cámara)</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => handleSelectPhoto(e, 'camera_capture')}
          />
        </label>

        <label className="btn-secondary file-label-btn">
          <Upload size={16} />
          <span>Subir foto desde galería / archivo</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            hidden
            onChange={(e) => handleSelectPhoto(e, 'upload_file')}
          />
        </label>
      </div>

      {selectedFile && previewUrl && (
        <div className="selected-video-card">
          <img src={previewUrl} alt="Vista previa de rueda" className="tire-photo-preview" />
          <div className="selected-video-meta">
            <div>
              <strong>{selectedFile.name}</strong>
              <small>
                {POSITION_LABELS[tirePosition]} • {KIND_LABELS[photoKind]}
              </small>
            </div>
            <button
              type="button"
              className="btn-primary"
              disabled={uploading}
              onClick={handleUpload}
            >
              <Upload size={16} />
              <span>{uploading ? 'Subiendo foto...' : 'Subir foto a TigerData'}</span>
            </button>
          </div>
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
            <ImageIcon size={15} /> Fotos de Ruedas Subidas ({photos.length})
          </h3>
          <button type="button" className="btn-icon-small" onClick={loadPhotos}>
            <RefreshCw size={14} /> Actualizar
          </button>
        </div>

        {photos.length === 0 ? (
          <p className="empty-jobs">
            Todavía no hay fotos de ruedas subidas. Haz o sube una foto arriba para encolarla.
          </p>
        ) : (
          <div className="photo-thumbs-grid">
            {photos.map((p) => (
              <div key={p.photo_id} className="photo-thumb-card">
                <img
                  src={`${API_BASE_URL}${p.imageUrl}`}
                  alt={`${p.license_plate} ${p.tire_position}`}
                  className="photo-thumb-img"
                />
                <div className="photo-thumb-info">
                  <div className="job-item-top">
                    <strong>{POSITION_LABELS[p.tire_position] || p.tire_position}</strong>
                    <span className={`job-status job-${p.status}`}>
                      {p.status === 'queued' ? 'En cola IA' : p.status}
                    </span>
                  </div>
                  <small>
                    {p.license_plate} • {KIND_LABELS[p.photo_kind] || p.photo_kind} • rol:{' '}
                    {p.uploader_role}
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
