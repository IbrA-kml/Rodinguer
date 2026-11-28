/**
 * DATOS DE DEMOSTRACIÓN.
 *
 * Todo lo que hay en este archivo es ficticio: vehículos, clientes, técnicos,
 * daños y lecturas de neumáticos. Las detecciones con source: 'ia' NO las ha
 * generado ningún modelo; son ejemplos para diseñar la interfaz.
 *
 * Se sustituye entero cuando se conecte la API (ver services/repository.ts).
 */
import type {
  Activity,
  AppNotification,
  Damage,
  Inspection,
  InspectionMedia,
  Tire,
  TireDepth,
} from './types';
import { PHOTO_ANGLE_LABEL, REQUIRED_EXTERIOR_ANGLES } from './labels';

const HOUR = 3_600_000;
const now = Date.now();
const ago = (hours: number) => new Date(now - hours * HOUR).toISOString();

export const DEMO_TECHNICIAN = 'Laura Martín';

function tires(
  brandAndModel: string,
  size: string,
  loadIndex: number,
  speedCode: string,
  depths: [TireDepth, TireDepth, TireDepth, TireDepth],
): Tire[] {
  const positions = ['del_izq', 'del_der', 'tras_izq', 'tras_der'] as const;
  const [brand, ...modelParts] = brandAndModel.trim().split(/\s+/);
  const model = modelParts.length ? modelParts.join(' ') : null;
  return positions.map((position, i) => ({
    position,
    brand: brand ?? null,
    model,
    size,
    loadIndex,
    speedCode,
    dot: `${String(12 + i * 3).padStart(2, '0')}22`,
    depth: depths[i]!,
    analysis: {
      origin: 'demo',
      requiresReview: false,
      reviewReasons: [],
      warnings: [],
      flags: [],
    },
  }));
}

const d = (inner: number, center: number, outer: number): TireDepth => ({
  inner,
  center,
  outer,
  method: 'manual_gauge',
  notes: null,
  source: 'demo',
});

function exteriorMedia(prefix: string, captured: number, hoursAgo: number): InspectionMedia[] {
  return REQUIRED_EXTERIOR_ANGLES.slice(0, captured).map((angle, i) => ({
    id: `${prefix}-m${i + 1}`,
    kind: 'foto',
    angle,
    label: PHOTO_ANGLE_LABEL[angle],
    capturedAt: ago(hoursAgo),
  }));
}

function damage(
  id: string,
  partial: Omit<Damage, 'id' | 'detectedAt'> & { hoursAgo?: number },
): Damage {
  const { hoursAgo = 2, ...rest } = partial;
  return { id, detectedAt: ago(hoursAgo), ...rest };
}

export const DEMO_INSPECTIONS: Inspection[] = [
  {
    id: 'ins-0148',
    code: 'INS-2026-0148',
    vehicle: {
      id: 'veh-01',
      plate: '4821 LMK',
      brand: 'Seat',
      model: 'León 1.5 TSI',
      year: 2021,
      mileage: 48230,
      color: 'Blanco',
      client: { name: 'Jordi Puig Serra', phone: '600 000 001', email: 'jordi.puig@example.com' },
    },
    type: 'recepcion',
    status: 'en_curso',
    step: 3,
    technician: DEMO_TECHNICIAN,
    createdAt: ago(1.5),
    updatedAt: ago(0.3),
    media: [
      ...exteriorMedia('ins-0148', 6, 1.2),
      { id: 'ins-0148-v1', kind: 'video', angle: 'detalle', label: 'Vuelta completa (vídeo)', capturedAt: ago(1.1) },
    ],
    tires: tires('Michelin Primacy 4', '205/55 R16', 91, 'V', [
      d(5.8, 6.1, 5.9),
      d(5.6, 6.0, 5.7),
      d(4.1, 4.4, 2.6),
      d(4.3, 4.5, 4.2),
    ]),
    damages: [
      damage('dmg-0148-1', {
        part: 'puerta_delantera_izquierda',
        type: 'aranazo',
        severity: 'leve',
        source: 'ia',
        confidence: 0.91,
        status: 'pendiente',
        photoId: 'ins-0148-m3',
        bbox: { x: 0.38, y: 0.42, w: 0.18, h: 0.12 },
      }),
      damage('dmg-0148-2', {
        part: 'parachoques_trasero',
        type: 'abolladura',
        severity: 'moderada',
        source: 'ia',
        confidence: 0.84,
        status: 'pendiente',
        photoId: 'ins-0148-m6',
        bbox: { x: 0.55, y: 0.58, w: 0.22, h: 0.16 },
      }),
      damage('dmg-0148-3', {
        part: 'retrovisor_derecho',
        type: 'grieta',
        severity: 'leve',
        source: 'ia',
        confidence: 0.62,
        status: 'pendiente',
        photoId: 'ins-0148-m4',
        bbox: { x: 0.18, y: 0.3, w: 0.1, h: 0.09 },
      }),
    ],
  },
  {
    id: 'ins-0147',
    code: 'INS-2026-0147',
    vehicle: {
      id: 'veh-02',
      plate: '7310 KXR',
      brand: 'Volkswagen',
      model: 'Golf 2.0 TDI',
      year: 2019,
      mileage: 96410,
      color: 'Gris',
      client: { name: 'Marta Vidal Roca', phone: '600 000 002' },
    },
    type: 'peritaje',
    status: 'pendiente_validacion',
    step: 4,
    technician: 'Pau Ferrer',
    createdAt: ago(5),
    updatedAt: ago(2.5),
    media: exteriorMedia('ins-0147', 6, 4.5),
    tires: tires('Continental EcoContact 6', '225/45 R17', 94, 'W', [
      d(3.4, 3.8, 3.5),
      d(3.2, 3.6, 3.3),
      d(2.4, 2.8, 2.5),
      d(2.6, 2.9, 2.7),
    ]),
    damages: [
      damage('dmg-0147-1', {
        part: 'aleta_delantera_derecha',
        type: 'abolladura',
        severity: 'grave',
        source: 'ia',
        confidence: 0.95,
        status: 'confirmada',
        photoId: 'ins-0147-m4',
        bbox: { x: 0.22, y: 0.4, w: 0.24, h: 0.2 },
        hoursAgo: 4,
        notes: 'Golpe con deformación del pase de rueda.',
      }),
      damage('dmg-0147-2', {
        part: 'faro_derecho',
        type: 'rotura',
        severity: 'moderada',
        source: 'ia',
        confidence: 0.88,
        status: 'confirmada',
        photoId: 'ins-0147-m1',
        bbox: { x: 0.62, y: 0.38, w: 0.14, h: 0.1 },
        hoursAgo: 4,
      }),
      damage('dmg-0147-3', {
        part: 'capo',
        type: 'aranazo',
        severity: 'leve',
        source: 'ia',
        confidence: 0.54,
        status: 'descartada',
        photoId: 'ins-0147-m1',
        bbox: { x: 0.35, y: 0.25, w: 0.2, h: 0.08 },
        hoursAgo: 4,
        notes: 'Reflejo de la luz del taller, no es un daño.',
      }),
      damage('dmg-0147-4', {
        part: 'parachoques_delantero',
        type: 'grieta',
        severity: 'moderada',
        source: 'manual',
        status: 'pendiente',
        hoursAgo: 3,
        notes: 'Grieta en el soporte inferior, visible solo desde abajo.',
      }),
    ],
  },
  {
    id: 'ins-0146',
    code: 'INS-2026-0146',
    vehicle: {
      id: 'veh-03',
      plate: '2290 MBD',
      brand: 'Toyota',
      model: 'Corolla Hybrid',
      year: 2023,
      mileage: 18950,
      color: 'Blanco perla',
      client: { name: 'Anna Soler Mas', phone: '600 000 003' },
    },
    type: 'pre_entrega',
    status: 'completada',
    step: 5,
    technician: DEMO_TECHNICIAN,
    createdAt: ago(26),
    updatedAt: ago(24),
    validatedBy: DEMO_TECHNICIAN,
    media: exteriorMedia('ins-0146', 6, 25.5),
    tires: tires('Bridgestone Turanza T005', '225/45 R17', 91, 'W', [
      d(7.1, 7.3, 7.0),
      d(7.0, 7.2, 7.1),
      d(7.2, 7.4, 7.2),
      d(7.1, 7.3, 7.1),
    ]),
    damages: [
      damage('dmg-0146-1', {
        part: 'maletero',
        type: 'aranazo',
        severity: 'leve',
        source: 'manual',
        status: 'confirmada',
        hoursAgo: 25,
        notes: 'Arañazo superficial junto a la cerradura.',
      }),
    ],
  },
  {
    id: 'ins-0145',
    code: 'INS-2026-0145',
    vehicle: {
      id: 'veh-04',
      plate: '9054 JYT',
      brand: 'Renault',
      model: 'Clio TCe 90',
      year: 2017,
      mileage: 132870,
      color: 'Rojo',
      client: { name: 'Xavier Bosch Pla', phone: '600 000 004' },
    },
    type: 'mantenimiento',
    status: 'completada',
    step: 5,
    technician: 'Pau Ferrer',
    createdAt: ago(30),
    updatedAt: ago(28),
    validatedBy: 'Pau Ferrer',
    media: exteriorMedia('ins-0145', 6, 29.5),
    tires: tires('Hankook Kinergy Eco 2', '185/65 R15', 88, 'H', [
      d(1.9, 2.3, 1.4),
      d(2.1, 2.4, 1.8),
      d(3.6, 3.9, 3.7),
      d(3.5, 3.8, 3.6),
    ]),
    damages: [
      damage('dmg-0145-1', {
        part: 'aleta_trasera_izquierda',
        type: 'corrosion',
        severity: 'moderada',
        source: 'manual',
        status: 'confirmada',
        hoursAgo: 29,
      }),
    ],
  },
  {
    id: 'ins-0144',
    code: 'INS-2026-0144',
    vehicle: {
      id: 'veh-05',
      plate: '1187 LTS',
      brand: 'Peugeot',
      model: '3008 Hybrid',
      year: 2022,
      mileage: 41200,
      color: 'Negro',
      client: { name: 'Núria Camps Ribas', phone: '600 000 005' },
    },
    type: 'recepcion',
    status: 'completada',
    step: 5,
    technician: DEMO_TECHNICIAN,
    createdAt: ago(50),
    updatedAt: ago(48),
    validatedBy: DEMO_TECHNICIAN,
    media: exteriorMedia('ins-0144', 6, 49.5),
    tires: tires('Michelin CrossClimate 2', '225/55 R18', 98, 'V', [
      d(5.2, 5.5, 5.3),
      d(5.1, 5.4, 5.2),
      d(5.6, 5.9, 5.7),
      d(5.5, 5.8, 5.6),
    ]),
    damages: [],
  },
  {
    id: 'ins-0143',
    code: 'INS-2026-0143',
    vehicle: {
      id: 'veh-06',
      plate: '6632 HNW',
      brand: 'Kia',
      model: 'Sportage 1.6 CRDi',
      year: 2020,
      mileage: 78540,
      color: 'Azul',
      client: { name: 'Gerard Font Valls', phone: '600 000 006' },
    },
    type: 'peritaje',
    status: 'pendiente_validacion',
    step: 4,
    technician: 'Pau Ferrer',
    createdAt: ago(54),
    updatedAt: ago(52),
    media: exteriorMedia('ins-0143', 6, 53.5),
    tires: tires('Pirelli Scorpion Verde', '235/55 R18', 100, 'V', [
      d(4.4, 4.8, 4.5),
      d(4.3, 4.7, 4.4),
      d(4.9, 5.2, 5.0),
      d(4.8, 5.1, 4.9),
    ]),
    damages: [
      damage('dmg-0143-1', {
        part: 'puerta_trasera_derecha',
        type: 'abolladura',
        severity: 'moderada',
        source: 'ia',
        confidence: 0.79,
        status: 'pendiente',
        photoId: 'ins-0143-m4',
        bbox: { x: 0.48, y: 0.44, w: 0.2, h: 0.18 },
        hoursAgo: 53,
      }),
      damage('dmg-0143-2', {
        part: 'techo',
        type: 'aranazo',
        severity: 'leve',
        source: 'ia',
        confidence: 0.71,
        status: 'pendiente',
        photoId: 'ins-0143-m2',
        bbox: { x: 0.3, y: 0.12, w: 0.3, h: 0.08 },
        hoursAgo: 53,
      }),
    ],
  },
  {
    id: 'ins-0142',
    code: 'INS-2026-0142',
    vehicle: {
      id: 'veh-07',
      plate: '3478 MCF',
      brand: 'Hyundai',
      model: 'Tucson HEV',
      year: 2024,
      mileage: 9870,
      color: 'Blanco',
      client: { name: 'Clara Roig Pons', phone: '600 000 007' },
    },
    type: 'recepcion',
    status: 'borrador',
    step: 0,
    technician: DEMO_TECHNICIAN,
    createdAt: ago(0.6),
    updatedAt: ago(0.6),
    media: [],
    tires: [],
    damages: [],
  },
  {
    id: 'ins-0141',
    code: 'INS-2026-0141',
    vehicle: {
      id: 'veh-08',
      plate: '5521 KLP',
      brand: 'Ford',
      model: 'Focus 1.0 EcoBoost',
      year: 2018,
      mileage: 104300,
      color: 'Plata',
      client: { name: 'Oriol Mas Cortés', phone: '600 000 008' },
    },
    type: 'mantenimiento',
    status: 'completada',
    step: 5,
    technician: 'Pau Ferrer',
    createdAt: ago(74),
    updatedAt: ago(72),
    validatedBy: 'Pau Ferrer',
    media: exteriorMedia('ins-0141', 6, 73.5),
    tires: tires('Goodyear EfficientGrip', '205/60 R16', 92, 'H', [
      d(3.1, 3.4, 3.2),
      d(3.0, 3.3, 3.1),
      d(2.7, 2.9, 2.8),
      d(2.8, 3.0, 2.9),
    ]),
    damages: [
      damage('dmg-0141-1', {
        part: 'parachoques_delantero',
        type: 'aranazo',
        severity: 'leve',
        source: 'manual',
        status: 'confirmada',
        hoursAgo: 73,
      }),
      damage('dmg-0141-2', {
        part: 'parabrisas',
        type: 'grieta',
        severity: 'grave',
        source: 'manual',
        status: 'confirmada',
        hoursAgo: 73,
        notes: 'Impacto en el campo de visión del conductor: requiere sustitución.',
      }),
    ],
  },
];

export const DEMO_ACTIVITY: Activity[] = [
  { id: 'act-1', kind: 'inspeccion_creada', message: 'Nueva inspección creada para 3478 MCF', at: ago(0.6), inspectionId: 'ins-0142' },
  { id: 'act-2', kind: 'neumatico_alerta', message: 'Desgaste irregular en trasero izquierdo de 4821 LMK', at: ago(0.9), inspectionId: 'ins-0148' },
  { id: 'act-3', kind: 'inspeccion_creada', message: 'Nueva inspección creada para 4821 LMK', at: ago(1.5), inspectionId: 'ins-0148' },
  { id: 'act-4', kind: 'danio_confirmado', message: 'Pau Ferrer confirmó 2 daños en 7310 KXR', at: ago(2.5), inspectionId: 'ins-0147' },
  { id: 'act-5', kind: 'danio_descartado', message: 'Pau Ferrer descartó 1 detección en 7310 KXR', at: ago(2.6), inspectionId: 'ins-0147' },
  { id: 'act-6', kind: 'inspeccion_completada', message: 'Inspección de pre-entrega completada: 2290 MBD', at: ago(24), inspectionId: 'ins-0146' },
  { id: 'act-7', kind: 'informe_generado', message: 'Informe exportado para 9054 JYT', at: ago(27.5), inspectionId: 'ins-0145' },
];

export const DEMO_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'not-1',
    title: '3 detecciones por revisar',
    description: '4821 LMK tiene daños pendientes de confirmar.',
    at: ago(0.4),
    read: false,
    inspectionId: 'ins-0148',
  },
  {
    id: 'not-2',
    title: 'Validación pendiente',
    description: 'INS-2026-0147 está lista para validar.',
    at: ago(2.4),
    read: false,
    inspectionId: 'ins-0147',
  },
  {
    id: 'not-3',
    title: 'Neumáticos por debajo del mínimo',
    description: '9054 JYT: delantero izquierdo a 1,4 mm.',
    at: ago(28),
    read: true,
    inspectionId: 'ins-0145',
  },
];
