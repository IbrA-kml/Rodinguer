# Timamfaya 3D — viewer module (`src/viewer`)

React Three Fiber viewer that shows every damage of the 360° AI ficha on a 3D car.
Entry point: `Viewer3D.tsx` (default export, props `Viewer3DProps` from `contract.ts`).

Vehicle frame (world space, car root at the origin): **+X = driver's LEFT, +Y up, +Z front**.

| File | Role |
|---|---|
| `contract.ts` | Props + `DamageMarker` (owned by the orchestrator, read-only here). |
| `Viewer3D.tsx` | Shell: Canvas, toolbar (views, auto-rotate, zoom, reset), legend, loading, WebGL fallback. |
| `scene/useCar.ts` | Loads + normalises the GLB (4.5 m, centred, on the ground), indexes meshes by zone host, clones materials. |
| `scene/materials.ts` | Per-mesh material clone with a "not reviewed" hatch uniform; paint colour. |
| `scene/CarModel.tsx` | Car primitive under `<Bvh>`: paint, unseen tint, tap → zone. |
| `scene/Scene.tsx`, `Controls.tsx`, `StudioLights.tsx` | Scene graph, camera-controls (touch), Lightformer studio lighting. |
| `scene/RealSplat.tsx` | `realCar`: the customer's reconstruction (DropInViewer) in the same scene, moved by `align.splat_transform`, on layer 1 (no contact shadow, no raycast). |
| `scene/bakeColors.ts`, `scene/useSplatBake.ts` | One-shot, time-sliced bake of the splat colours onto the body-paint vertices (grid search, alpha/distance weights, median body colour for empty vertices). |
| `useZoneBoxes.ts` | Body scale (preset, `bodyScale`, or fitted from `fitBox`) + host/zone boxes (zCrop zones from vertices). |
| `usePlacements.ts` | `zoneAnchor` → raycast onto the host meshes → surface point + normal (memoised). |
| `zonePick.ts` | Tapped mesh + point → AI zone (bumper thirds, sills, rear window). |
| `markers/` | Marker meshes (billboard discs, solid/dashed ring, stalk, pulse, card) + group link. |
| `useCameraFocus.ts`, `camera.ts` | View presets, fit distance, fly-to marker / zone. |
| `CalibOverlay.tsx` | `?calib` in the URL: outline + corners of all 31 zones for visual verification. |
| `modelConfig.ts` | GLB url, extra part nodes (wheels), paint material. |

Calibration colours: red = (u0,v0), green = (u1,v0), blue = (u0,v1), white = (u1,v1);
the diamond is where (0.5, 0.5) lands on the bodywork after the raycast.
