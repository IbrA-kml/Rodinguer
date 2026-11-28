import type { VehiclePart } from '@/legacy/types';

/**
 * Dirección "hacia fuera" de cada pieza en coordenadas del vehículo
 * (+X izquierda, +Y arriba, +Z frontal). El visor la usa para apoyar cada
 * marcador sobre la superficie real de la pieza: lanza un rayo desde fuera
 * hacia el punto del daño siguiendo esta dirección.
 */
export const PART_NORMALS: Record<VehiclePart, [number, number, number]> = {
  parachoques_delantero: [0, 0, 1],
  faro_izquierdo: [0.3, 0.2, 1],
  faro_derecho: [-0.3, 0.2, 1],
  capo: [0, 1, 0.15],
  parabrisas: [0, 0.8, 0.6],
  techo: [0, 1, 0],
  maletero: [0, 1, -0.25],
  parachoques_trasero: [0, 0, -1],
  piloto_izquierdo: [0.2, 0.3, -1],
  piloto_derecho: [-0.2, 0.3, -1],
  aleta_delantera_izquierda: [1, 0, 0],
  puerta_delantera_izquierda: [1, 0, 0],
  puerta_trasera_izquierda: [1, 0, 0],
  aleta_trasera_izquierda: [1, 0, 0],
  retrovisor_izquierdo: [1, 0, 0],
  llanta_delantera_izquierda: [1, 0, 0],
  llanta_trasera_izquierda: [1, 0, 0],
  aleta_delantera_derecha: [-1, 0, 0],
  puerta_delantera_derecha: [-1, 0, 0],
  puerta_trasera_derecha: [-1, 0, 0],
  aleta_trasera_derecha: [-1, 0, 0],
  retrovisor_derecho: [-1, 0, 0],
  llanta_delantera_derecha: [-1, 0, 0],
  llanta_trasera_derecha: [-1, 0, 0],
};

/** Vistas predefinidas de cámara: dirección desde el centro del vehículo. */
export const CAMERA_VIEWS = {
  inicial: { label: 'Inicial', dir: [1.05, 0.55, 1.15] },
  frontal: { label: 'Frontal', dir: [0, 0.18, 1] },
  trasera: { label: 'Trasera', dir: [0, 0.18, -1] },
  izquierda: { label: 'Lateral izq.', dir: [1, 0.12, 0] },
  derecha: { label: 'Lateral der.', dir: [-1, 0.12, 0] },
  superior: { label: 'Superior', dir: [0, 1, 0.001] },
} as const satisfies Record<string, { label: string; dir: [number, number, number] }>;

export type CameraView = keyof typeof CAMERA_VIEWS;
