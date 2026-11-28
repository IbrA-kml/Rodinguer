import type { Severity, VehiclePart } from '@/data/types';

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
   * Posición exacta en coordenadas del modelo 3D (opcional). Cuando la IA
   * devuelva coordenadas, el visor 3D las usará; si no, colocará el marcador
   * en el centro de la pieza.
   */
  position?: [number, number, number];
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
