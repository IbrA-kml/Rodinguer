import type { Severity, VehiclePart, VehiclePoint } from '@/legacy/types';

/**
 * Marcador de una incidencia sobre el vehículo.
 * El visor solo conoce marcadores, nunca el modelo de daños completo: así el
 * sistema de detección de IA puede cambiar sin tocar el visor.
 */
export interface ViewerMarker {
  id: string;
  part: VehiclePart;
  severity: Severity;
  label: string;
  /**
   * Punto del daño en coordenadas normalizadas del vehículo (0–1, ver
   * `VehiclePoint`). El visor 3D lo convierte a la caja del modelo cargado y lo
   * apoya sobre la superficie de la pieza; sin él usa el centro de la pieza.
   */
  position?: VehiclePoint;
  dimmed?: boolean;
}

/**
 * Contrato del visor de vehículo. Cualquier implementación (esquema 2D
 * provisional, visor Three.js con GLB, etc.) debe aceptar estas props.
 */
export interface VehicleViewerProps {
  /** Archivo GLB del vehículo. Sin él se muestra el espacio reservado. */
  modelUrl?: string;
  markers: ViewerMarker[];
  selectedMarkerId?: string | null;
  selectedPart?: VehiclePart | null;
  onMarkerSelect?: (markerId: string) => void;
  onPartSelect?: (part: VehiclePart | null) => void;
  className?: string;
}
