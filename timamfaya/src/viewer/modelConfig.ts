import type { VehiclePart } from '@/legacy/types';

/**
 * Modelo 3D del vehículo que usa TIMAMFAYA.
 *
 * El GLB se genera con `scripts/prepare-vehicle-glb.mjs`, que repinta la carrocería
 * en gris plata, divide las mallas en piezas (nodos `part__<pieza>`) y lo comprime.
 *
 * Para cambiar de modelo:
 *   1. Pasar el nuevo GLB por el script (o prepararlo en Blender) y dejarlo en `public/models/`.
 *   2. Cambiar `url` y, si los nodos no siguen la convención `part__<pieza>`, rellenar `partNodes`.
 *   3. Orientación: frontal hacia +Z, lado izquierdo en +X, Y arriba (el visor lo
 *      escala a ~4,5 m, lo centra y lo apoya en el suelo).
 *
 * La pantalla Timamfaya no cambia: solo este archivo y el GLB.
 */
export interface VehicleModelConfig {
  url: string;
  /** Nodos del GLB por pieza, además de los que se llaman `part__<pieza>`. */
  partNodes: Partial<Record<VehiclePart, string[]>>;
  /** Materiales de pintura de carrocería (para cambiar el color). */
  paintMaterials: string[];
  /** Texto de atribución exigido por la licencia del modelo. */
  attribution: { text: string; url: string };
}

export const VEHICLE_MODEL: VehicleModelConfig = {
  url: `${import.meta.env.BASE_URL}models/vehicle.glb`,
  partNodes: {
    llanta_delantera_izquierda: ['sedan_wheel_fl'],
    llanta_delantera_derecha: ['sedan_wheel_fr'],
    llanta_trasera_izquierda: ['sedan_wheel_rl'],
    llanta_trasera_derecha: ['sedan_wheel_rr'],
  },
  paintMaterials: ['sedan_body_pbr'],
  attribution: {
    text: 'Modelo «Sedan» de Grab3D (CC0), adaptado.',
    url: 'https://grab3d.com/models/vehicles/sedan/',
  },
};
