import type { VehiclePart } from '@/data/types';

/**
 * Configuración del modelo 3D del vehículo.
 *
 * Para integrar el coche Low Poly blanco provisional (o el definitivo):
 *   1. Copia el archivo a `public/models/vehicle.glb`.
 *   2. Pon `url: '/models/vehicle.glb'`.
 *   3. Rellena `partNodes` con los nombres de los nodos/mallas del GLB que
 *      corresponden a cada pieza (se ven en https://gltf-viewer.donmccurdy.com).
 *
 * La pantalla Timamfaya no cambia: solo este archivo y la implementación 3D
 * de VehicleViewer.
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
