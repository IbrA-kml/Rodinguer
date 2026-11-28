# Timamfaya — visor del vehículo

El visor es **3D (Three.js)**. Mientras no exista el modelo definitivo usa
una berlina aerodinámica gris, sin detalles, generada por código (`carModel.ts`), con cada pieza como
malla seleccionable. Si el navegador no tiene WebGL se muestra el esquema 2D.

Controles: arrastrar para girar, rueda o pellizco para el zoom, clic en una pieza
para filtrar sus incidencias, botones de giro automático, acercar, alejar y centrar.
Los marcadores de daños son botones HTML proyectados sobre la pieza; se atenúan
cuando la carrocería los tapa.

## Piezas

| Archivo | Qué hace |
|---|---|
| `types.ts` | Contrato `VehicleViewerProps` y `ViewerMarker`. Cualquier visor lo cumple. |
| `VehicleViewer.tsx` | Punto de entrada. Carga el visor 3D bajo demanda; sin WebGL, esquema 2D. |
| `VehicleViewer3D.tsx` | Escena Three.js: cámara orbital, selección por raycast, marcadores, carga de GLB. |
| `carModel.ts` | Berlina gris provisional (superficie suave repartida en piezas) y dirección "hacia fuera" de cada pieza (`PART_NORMALS`). |
| `modelConfig.ts` | Ruta del GLB y nombres de nodos del modelo para cada pieza. |
| `markers.ts` | Convierte daños (`Damage`) en marcadores. Único punto que une datos e interfaz. |
| `partLayout.ts` | Zonas del esquema 2D de respaldo. |

## Sustituir el coche provisional por un GLB

1. Copiar el GLB a `frontend/public/models/vehicle.glb` y poner `url: '/models/vehicle.glb'` en `modelConfig.ts`.
2. Rellenar `partNodes` con los nombres de los nodos/mallas del GLB por pieza.
3. El modelo debe mirar hacia **+Z** (frontal), con el lado izquierdo en **+X** y el eje **Y** hacia arriba.
   El visor lo escala a ~4,4 m de largo, lo centra y lo apoya en el suelo.

Si el GLB no carga, el visor vuelve al coche provisional.

## Integrar la IA

La IA devuelve daños (`Damage`, ver `src/data/types.ts`). Si incluye coordenadas 3D,
`markers.ts` las pasa como `position`; si no, el visor coloca el marcador en el centro de la pieza.
