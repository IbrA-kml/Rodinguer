# Timamfaya — inspección 3D del vehículo

Visor 3D con **React Three Fiber + Drei** que muestra el vehículo (GLB), permite
seleccionar piezas y representa los daños detectados por la IA como marcadores
anclados a la superficie real de cada pieza. Sin WebGL, o si el GLB no carga, se
muestra el esquema 2D.

Navegación: arrastrar para girar (360°), rueda o pellizco para el zoom, vistas
predefinidas (frontal, trasera, laterales, superior), restablecer cámara, giro
automático y cambio de pintura (gris plata / grafito).

## Archivos

| Archivo | Qué hace |
|---|---|
| `types.ts` | Contrato `VehicleViewerProps` y `ViewerMarker`. |
| `VehicleViewer.tsx` | Punto de entrada: carga el visor 3D bajo demanda; esquema 2D de respaldo. |
| `VehicleViewer3D.tsx` | Escena: carga y normaliza el GLB, piezas, resaltado, cámara y marcadores. |
| `modelConfig.ts` | Ruta del GLB, nodos por pieza, materiales de pintura y atribución. |
| `parts.ts` | Dirección "hacia fuera" de cada pieza y vistas de cámara. |
| `markers.ts` | Convierte daños (`Damage`) en marcadores. |
| `partLayout.ts` | Zonas del esquema 2D de respaldo. |

## Coordenadas de los daños

Cada daño lleva `position` en coordenadas **normalizadas 0–1** sobre la caja del
vehículo (x: derecha → izquierda, y: suelo → techo, z: trasera → frontal). Así no
dependen del modelo 3D: el visor las convierte a la caja del GLB cargado y apoya
el marcador sobre la superficie de la pieza con un rayo. Sin `position`, el
marcador va al centro de la pieza.

## Modelo 3D

`public/models/vehicle.glb` se genera con `scripts/prepare-vehicle-glb.mjs`
(repinta en gris, divide la carrocería en piezas `part__<pieza>` y comprime con
meshopt). Modelo provisional: «Sedan» de Grab3D (CC0).

Para cambiarlo: prepara el GLB (frontal +Z, izquierda +X, Y arriba), nombra los
nodos `part__<pieza>` o rellena `partNodes` en `modelConfig.ts`, y cambia `url`.
En desarrollo, `?debugParts` en la URL colorea cada pieza para revisar el reparto.

## Integración con la API

`src/services/timamfayaApi.ts` define los DTO del backend FastAPI (inglés,
snake_case), las equivalencias con el dominio y `fetchVehicleDamages()`. Incluye
una respuesta de ejemplo con datos ficticios.
