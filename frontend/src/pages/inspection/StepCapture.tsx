import { Camera, CheckCircle2, RefreshCw, Trash2, Video } from 'lucide-react';
import { useRef } from 'react';
import { Badge, Button, Card, Notice, Photo, ProgressBar } from '@/components/ui';
import { PHOTO_ANGLE_LABEL, REQUIRED_EXTERIOR_ANGLES } from '@/data/labels';
import type { InspectionMedia, PhotoAngle } from '@/data/types';
import { repository } from '@/services/repository';

function CaptureSlot({
  angle,
  media,
  onFile,
  onRemove,
}: {
  angle: PhotoAngle;
  media?: InspectionMedia;
  onFile: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const label = PHOTO_ANGLE_LABEL[angle];
  return (
    <div className="capture-slot">
      <Photo
        src={media?.url}
        alt={label}
        placeholder={media ? 'Registrada (sin imagen en demo)' : 'Pendiente'}
        tag={media ? <Badge tone="success" icon={<CheckCircle2 size={12} />}>Capturada</Badge> : undefined}
      />
      <div className="row-between capture-slot-foot">
        <strong>{label}</strong>
        <div className="row" style={{ gap: 4 }}>
          {media && (
            <Button variant="ghost" size="sm" iconOnly aria-label={`Eliminar foto ${label}`} onClick={onRemove}>
              <Trash2 />
            </Button>
          )}
          <Button
            variant={media ? 'secondary' : 'dark'}
            size="sm"
            icon={media ? <RefreshCw /> : <Camera />}
            onClick={() => inputRef.current?.click()}
          >
            {media ? 'Repetir' : 'Capturar'}
          </Button>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

export function StepCapture({
  media,
  onChange,
}: {
  media: InspectionMedia[];
  onChange: (media: InspectionMedia[]) => void;
}) {
  const videoRef = useRef<HTMLInputElement>(null);
  const byAngle = (a: PhotoAngle) => media.find((m) => m.kind === 'foto' && m.angle === a);
  const captured = REQUIRED_EXTERIOR_ANGLES.filter((a) => byAngle(a)).length;
  const videos = media.filter((m) => m.kind === 'video');

  const setPhoto = (angle: PhotoAngle, file: File) => {
    const next: InspectionMedia = {
      id: `local-${angle}-${Date.now()}`,
      kind: 'foto',
      angle,
      label: PHOTO_ANGLE_LABEL[angle],
      url: URL.createObjectURL(file),
      capturedAt: new Date().toISOString(),
    };
    onChange([...media.filter((m) => !(m.kind === 'foto' && m.angle === angle)), next]);
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <Card>
        <div className="row-between wrap" style={{ gap: 16 }}>
          <div className="grow" style={{ minWidth: 220 }}>
            <div className="row-between">
              <strong>Fotografías exteriores</strong>
              <span className="mono muted">
                {captured}/{REQUIRED_EXTERIOR_ANGLES.length}
              </span>
            </div>
            <div style={{ marginTop: 8 }}>
              <ProgressBar
                value={(captured / REQUIRED_EXTERIOR_ANGLES.length) * 100}
                tone={captured === REQUIRED_EXTERIOR_ANGLES.length ? 'success' : 'yellow'}
                label="Fotografías capturadas"
              />
            </div>
          </div>
          <Button variant="secondary" icon={<Video />} onClick={() => videoRef.current?.click()}>
            Añadir vídeo{videos.length ? ` (${videos.length})` : ''}
          </Button>
          <input
            ref={videoRef}
            type="file"
            accept="video/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                onChange([
                  ...media,
                  {
                    id: `local-video-${Date.now()}`,
                    kind: 'video',
                    angle: 'detalle',
                    label: f.name,
                    url: URL.createObjectURL(f),
                    capturedAt: new Date().toISOString(),
                  },
                ]);
              e.target.value = '';
            }}
          />
        </div>
      </Card>

      {!repository.aiConnected && (
        <Notice tone="info">
          Las fotografías se guardan solo en este navegador. Se enviarán a Rodi AI para la detección de daños cuando el
          servicio esté conectado; ahora mismo <strong>no se analizan</strong>.
        </Notice>
      )}

      <div className="capture-grid">
        {REQUIRED_EXTERIOR_ANGLES.map((a) => (
          <CaptureSlot
            key={a}
            angle={a}
            media={byAngle(a)}
            onFile={(f) => setPhoto(a, f)}
            onRemove={() => onChange(media.filter((m) => !(m.kind === 'foto' && m.angle === a)))}
          />
        ))}
      </div>
    </div>
  );
}
