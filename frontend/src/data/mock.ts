/**
 * Datos de demo con la misma forma que devuelven los backends (ver types.ts).
 * - 6494 MGP: los dos daños son salida real de la IA 360° de Jordi
 *   (rama ia-360, `ejemplo_salida/elisenda/ficha.json`) con sus imágenes.
 * - El resto de valores son de ejemplo.
 */
import type { TireAnalysis, TirePosition, TreadDepthResult, VehicleRecord } from './types';

function tire(
  id: TirePosition,
  sidewall: TireAnalysis['sidewall'],
  depth: [number | null, number | null, number | null],
  reasons: string[] = [],
): TireAnalysis {
  const [inner_mm, center_mm, outer_mm] = depth;
  const tread: TreadDepthResult = {
    inner_mm,
    center_mm,
    outer_mm,
    method: depth.some((v) => v != null) ? 'coin_reference' : 'not_measured',
  };
  return { tire_id: id, sidewall, tread_depth: tread, requires_review: reasons.length > 0, review_reasons: reasons };
}

const michelin = (dot: string, week: number) => ({
  size_text: '245/40 R19 98Y',
  width_mm: 245,
  aspect_ratio: 40,
  rim_inches: 19,
  load_index: 98,
  speed_rating: 'Y',
  brand: 'MICHELIN',
  model: 'PILOT SPORT 5',
  dot: { raw: dot, week, year: 2023 },
  confidence: 0.86,
  source: 'ai' as const,
});

const bridgestone = {
  size_text: '225/40 R18 92Y',
  width_mm: 225,
  aspect_ratio: 40,
  rim_inches: 18,
  load_index: 92,
  speed_rating: 'Y',
  brand: 'BRIDGESTONE',
  model: 'TURANZA 6',
  dot: { raw: 'DOT 3524', week: 35, year: 2024 },
  confidence: 0.81,
  source: 'ai' as const,
};

export const MOCK_VEHICLES: VehicleRecord[] = [
  {
    vehicle: { plate: '4821 MTR', make: 'CUPRA', model: 'Formentor VZ', year: 2024, odometer_km: 38450 },
    history: [
      { id: 'h1', date: '2026-09-14', title: 'Oli i filtres', odometer_km: 36120, workshop: 'Rodi Lleida' },
      { id: 'h2', date: '2026-04-02', title: 'Alineació', odometer_km: 29800, workshop: 'Rodi Lleida' },
      { id: 'h3', date: '2025-11-20', title: 'Pastilles de fre davanteres', odometer_km: 21450, workshop: 'Rodi Balaguer' },
    ],
    session: null,
    sample: true,
    tires: {
      front_left: tire('front_left', michelin('DOT 1823', 18), [1.4, 2.6, 2.9], ['inner zone below legal minimum']),
      front_right: tire('front_right', michelin('DOT 1823', 18), [2.4, 2.7, 2.6]),
      rear_left: tire('rear_left', michelin('DOT 2023', 20), [5.6, 5.8, 5.7]),
      rear_right: tire('rear_right', { ...michelin('DOT 2023', 20), source: 'manual' }, [5.4, 5.6, 5.5]),
    },
    job: { mechanic: 'Pau Serra', bay: 2, status: 'en_box', queued_at: '2026-11-28T08:40:00' },
    ficha: { fuente: 'demo', matricula: '4821 MTR', carroceria: 'suv', zonas_sin_ver: [], danos: [] },
    evidenceBase: null,
  },
  {
    vehicle: { plate: '6494 MGP', make: 'Toyota', model: 'Corolla Touring Sports', year: null, odometer_km: null },
    history: [
      { id: 'h4', date: '2026-06-10', title: 'Revisió dels 60.000 km', odometer_km: 60210, workshop: 'Rodi Lleida' },
      { id: 'h5', date: '2025-12-03', title: 'Pneumàtics d’hivern', odometer_km: 51800, workshop: 'Rodi Lleida' },
    ],
    session: null,
    sample: true,
    tires: {
      front_left: tire('front_left', bridgestone, [6.1, 6.3, 6.2]),
      front_right: tire('front_right', bridgestone, [6.0, 6.2, 6.2]),
      rear_left: tire('rear_left', null, [6.6, 6.7, null], ['sidewall not read']),
      rear_right: tire('rear_right', null, [null, null, null], ['sidewall not read', 'tread depth not measured']),
    },
    job: { mechanic: 'Núria Vidal', bay: 4, status: 'en_cola', queued_at: '2026-11-28T09:15:00' },
    ficha: {
      fuente: 'elisenda',
      matricula: '6494 MGP',
      carroceria: 'familiar',
      zonas_sin_ver: [],
      meta: { keyframes: 121, segundos: 29.2 },
      danos: [
        {
          id: 3,
          zona: 'capo',
          u: 0.05,
          v: 0.47,
          tipo: 'abolladura',
          descripcion: 'Abonyegament',
          severidad: 'alta',
          confianza: 0.56,
          estado: 'pendiente_verificar',
          t_video: [2.0, 36.4],
          frame: 'evidencias/03_capo_frame.jpg',
          recorte: 'evidencias/03_capo_recorte.jpg',
          bbox: [0.714, 0.289, 0.286, 0.354],
          grupo: 'siniestro_A',
          vista: 'frontal_izq',
          metodo_zona: 'pieza',
        },
        {
          id: 12,
          zona: 'porton',
          u: 0.05,
          v: 0.75,
          tipo: 'rayada',
          descripcion: 'Ratllada',
          severidad: 'media',
          confianza: 0.37,
          estado: 'pendiente_verificar',
          t_video: [24.4, 32.8],
          frame: 'evidencias/12_porton_frame.jpg',
          recorte: 'evidencias/12_porton_recorte.jpg',
          bbox: [0.004, 0.28, 0.096, 0.018],
          grupo: null,
          vista: 'trasera_dch',
          metodo_zona: 'pieza',
        },
      ],
    },
    evidenceBase: '/rodi-assets/',
  },
  {
    vehicle: { plate: '7395 KZD', make: 'SEAT', model: 'León 1.5 TSI', year: 2021, odometer_km: 71230 },
    history: [
      { id: 'h6', date: '2026-10-21', title: 'Canvi de bateria', odometer_km: 70900, workshop: 'Rodi Mollerussa' },
      { id: 'h7', date: '2026-03-15', title: 'Pneumàtics posteriors', odometer_km: 63300, workshop: 'Rodi Lleida' },
      { id: 'h8', date: '2025-09-08', title: 'Revisió dels frens', odometer_km: 55120, workshop: 'Rodi Lleida' },
    ],
    session: null,
    sample: true,
    tires: {
      front_left: tire('front_left', null, [null, null, null]),
      front_right: tire('front_right', null, [null, null, null]),
      rear_left: tire('rear_left', null, [null, null, null]),
      rear_right: tire('rear_right', null, [null, null, null]),
    },
    job: null,
    ficha: null,
    evidenceBase: null,
  },
];
