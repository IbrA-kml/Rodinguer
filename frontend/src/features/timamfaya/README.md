# Timamfaya — visor del vehículo

En esta fase **no hay modelo 3D**. La pantalla `/timamfaya` reserva el espacio
del visor y muestra un esquema cenital 2D provisional que ya permite seleccionar
piezas y marcadores de daños.

## Piezas

| Archivo | Qué hace |
|---|---|
| `types.ts` | Contrato `VehicleViewerProps` y `ViewerMarker`. Cualquier visor lo cumple. |
| `VehicleViewer.tsx` | Punto de entrada. Hoy devuelve el esquema 2D. |
| `modelConfig.ts` | Ruta del GLB y nombres de nodos del modelo para cada pieza. |
| `markers.ts` | Convierte daños (`Damage`) en marcadores. Único punto que une datos e interfaz. |
| `partLayout.ts` | Zonas del esquema 2D. Desaparece cuando exista el visor 3D. |

## Integrar el coche Low Poly blanco (siguiente fase)

1. Copiar el GLB a `frontend/public/models/vehicle.glb` y poner su ruta en `modelConfig.ts`.
2. Rellenar `partNodes` con los nombres de las mallas del GLB por pieza.
3. Crear `VehicleViewer3D.tsx` con Three.js (`GLTFLoader`, `OrbitControls` para rotar y hacer zoom,
   raycaster para seleccionar piezas) que implemente `VehicleViewerProps`.
4. En `VehicleViewer.tsx`, devolver `VehicleViewer3D` cuando haya `modelUrl`.

Cambiar el modelo provisional por el definitivo es solo cambiar el archivo GLB y `partNodes`.

## Integrar la IA

La IA devuelve daños (`Damage`, ver `src/data/types.ts`). Si incluye coordenadas 3D,
`markers.ts` las pasa como `position`; si no, el visor coloca el marcador en el centro de la pieza.
