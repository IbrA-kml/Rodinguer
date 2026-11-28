import type {
  DamageReviewStatus,
  DamageType,
  InspectionStatus,
  InspectionType,
  PhotoAngle,
  Severity,
  TirePosition,
  TireStatus,
  VehiclePart,
} from './types';

export const INSPECTION_TYPE_LABEL: Record<InspectionType, string> = {
  recepcion: 'Recepción en taller',
  pre_entrega: 'Pre-entrega',
  mantenimiento: 'Mantenimiento',
  peritaje: 'Peritaje de daños',
};

export const INSPECTION_STATUS_LABEL: Record<InspectionStatus, string> = {
  borrador: 'Borrador',
  en_curso: 'En curso',
  pendiente_validacion: 'Pendiente de validación',
  completada: 'Completada',
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  leve: 'Leve',
  moderada: 'Moderada',
  grave: 'Grave',
};

export const DAMAGE_TYPE_LABEL: Record<DamageType, string> = {
  aranazo: 'Arañazo',
  abolladura: 'Abolladura',
  grieta: 'Grieta',
  pintura: 'Daño de pintura',
  rotura: 'Pieza rota',
  desgaste: 'Desgaste',
  corrosion: 'Corrosión',
  otro: 'Otro desperfecto',
};

export const REVIEW_STATUS_LABEL: Record<DamageReviewStatus, string> = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmada',
  descartada: 'Descartada',
};

export const TIRE_POSITION_LABEL: Record<TirePosition, string> = {
  del_izq: 'Delantero izquierdo',
  del_der: 'Delantero derecho',
  tras_izq: 'Trasero izquierdo',
  tras_der: 'Trasero derecho',
};

export const TIRE_POSITION_SHORT: Record<TirePosition, string> = {
  del_izq: 'DI',
  del_der: 'DD',
  tras_izq: 'TI',
  tras_der: 'TD',
};

export const TIRE_POSITIONS: TirePosition[] = ['del_izq', 'del_der', 'tras_izq', 'tras_der'];

export const TIRE_STATUS_LABEL: Record<TireStatus, string> = {
  correcto: 'Correcto',
  atencion: 'Atención',
  sustituir: 'Sustituir',
};

export const PHOTO_ANGLE_LABEL: Record<PhotoAngle, string> = {
  frontal: 'Frontal',
  trasera: 'Trasera',
  lateral_izquierdo: 'Lateral izquierdo',
  lateral_derecho: 'Lateral derecho',
  tres_cuartos_delantero: '3/4 delantero',
  tres_cuartos_trasero: '3/4 trasero',
  detalle: 'Detalle',
  neumatico: 'Neumático',
};

/** Fotografías exteriores obligatorias en el paso «Captura exterior». */
export const REQUIRED_EXTERIOR_ANGLES: PhotoAngle[] = [
  'frontal',
  'tres_cuartos_delantero',
  'lateral_izquierdo',
  'lateral_derecho',
  'tres_cuartos_trasero',
  'trasera',
];

export const VEHICLE_PART_LABEL: Record<VehiclePart, string> = {
  parachoques_delantero: 'Parachoques delantero',
  capo: 'Capó',
  faro_izquierdo: 'Faro izquierdo',
  faro_derecho: 'Faro derecho',
  parabrisas: 'Parabrisas',
  techo: 'Techo',
  aleta_delantera_izquierda: 'Aleta delantera izquierda',
  aleta_delantera_derecha: 'Aleta delantera derecha',
  puerta_delantera_izquierda: 'Puerta delantera izquierda',
  puerta_delantera_derecha: 'Puerta delantera derecha',
  puerta_trasera_izquierda: 'Puerta trasera izquierda',
  puerta_trasera_derecha: 'Puerta trasera derecha',
  retrovisor_izquierdo: 'Retrovisor izquierdo',
  retrovisor_derecho: 'Retrovisor derecho',
  aleta_trasera_izquierda: 'Aleta trasera izquierda',
  aleta_trasera_derecha: 'Aleta trasera derecha',
  maletero: 'Maletero',
  parachoques_trasero: 'Parachoques trasero',
  piloto_izquierdo: 'Piloto izquierdo',
  piloto_derecho: 'Piloto derecho',
  llanta_delantera_izquierda: 'Llanta delantera izquierda',
  llanta_delantera_derecha: 'Llanta delantera derecha',
  llanta_trasera_izquierda: 'Llanta trasera izquierda',
  llanta_trasera_derecha: 'Llanta trasera derecha',
};

export const VEHICLE_PARTS = Object.keys(VEHICLE_PART_LABEL) as VehiclePart[];
