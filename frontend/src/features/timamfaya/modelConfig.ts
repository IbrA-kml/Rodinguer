import type { VehiclePart } from '@/data/types';

/**
 * Configuración del modelo 3D del vehículo.
 *
 * Sin `url` el visor usa el coche gris provisional generado en `carModel.ts`.
 * Para usar un modelo GLB (provisional o definitivo):
 *   1. Copia el archivo a `public/models/vehicle.glb`.
 *   2. Pon `url: '/models/vehicle.glb'`.
 *   3. Rellena `partNodes` con los nombres de los nodos/mallas del GLB que
 *      corresponden a cada pieza (se ven en https://gltf-viewer.donmccurdy.com).
 *
 * Orientación esperada: frontal hacia +Z, lado izquierdo en +X, Y arriba.
 * La pantalla Timamfaya no cambia: solo este archivo y el GLB.
 */
export const VEHICLE_MODEL: {
  url: string | undefined;
  partNodes: Partial<Record<VehiclePart, string[]>>;
} = {
  url: undefined,
  partNodes: {
    // Ejemplo: capo: ['Hood', 'Hood_Mesh'],
  },
};
