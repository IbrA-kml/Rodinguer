# Live reconstruction contract (backend ⇄ upload/live page)

## Upload
1. `POST /demo/session` → `{ "session": "20261128-235619-cd14a9", ... }`
2. `POST /demo/video` multipart: `session`, `video` (file), `recon` = `fresh` | `auto` (default `auto`).
   - `fresh`: always run the reconstruction live, even for an example video with a precomputed model.
   - Response: `{ "id": "video360_1795906579", "width", "height", "fps", "duration_s", "damage": {...} }`.
   Use XHR to get upload progress events.

## Status — `GET /demo/recon/{session}/{video_id}` (poll every 1.5–2 s while queued/running)
```jsonc
{
  "status": "queued" | "running" | "done" | "error" | "unavailable" | "none",
  "stage": "starting" | "frames" | "sfm" | "splat" | "export" | "done",
  "progress": 0.0-1.0,            // whole pipeline
  "elapsed_s": 312.4,
  "step": 1500, "iters": 3000,    // during "splat"
  "frames": { "video_frames": 797, "frames": 150, "width": 720, "height": 1280 },
  "sfm": { "registered": 137, "total": 150, "models": 1, "points3d": 7440, "reproj_px": 0.73, "pose_flips": 0 },
  "quality": "bona" | "parcial" | "dubtosa", "notes": ["…"],
  "model": { "gaussians": 27212, "ring_radius": 3.4, ... },   // when done
  "source": "precalculada",       // only when served from the example cache
  "error": "…",
  "preview": {
    "frames": ["frames/f0000.jpg", …],        // grows during "frames" (192 px thumbnails, chronological)
    "sfm": "sfm.json",                        // present once SfM is done
    "checkpoints": [ { "step": 300, "file": "splat_00300.splat", "gaussians": 9120 }, … ]  // grows during "splat"
  }
}
```

## Preview files — `GET /demo/recon/{session}/{video_id}/preview/{rel}`
- `frames/fNNNN.jpg` — thumbnails of the frames picked for SfM.
- `sfm.json`:
```jsonc
{
  "frame": "car, z up, x = long axis of the camera loop (sign ambiguous), origin = loop centre, arbitrary scale",
  "ring_radius": 3.4,
  "cameras": [ { "p": [x, y, z], "q": [w, x, y, z], "img": "frames/f0012.jpg" }, … ],  // chronological; q = camera→car rotation (OpenCV camera: +z forward, +y down)
  "points": { "xyz": [x0, y0, z0, x1, …], "rgb": [r0, g0, b0, …] },                  // ≤ 6000 points, 0-255
  "registered": 137, "total": 150
}
```
- `splat_NNNNN.splat` — antimatter15 .splat (32 B/gaussian) of the training checkpoint at that step, same car frame (z up), cropped to the car. Load with `@mkkellogg/gaussian-splats-3d` like `SplatView.tsx` (rotation −90° about X to make it y-up).

Final model: `GET /demo/recon/{s}/{v}/model.splat` (cropped) / `full.splat`.

## Alignment of the clean generic car to the reconstruction (`status.align`, when done)
Present only when the reconstruction is done and the car box could be measured. Viewer frame (same
as `src/viewer`): +X = driver's LEFT, +Y = up, +Z = FRONT, metres, ground at y = 0, car centred on x = z = 0.
```jsonc
"align": {
  "ok": true,                      // false → don't overlay; show the raw splat view as before
  "sign": 1,                       // which end of the camera loop's long axis is the FRONT
  "sign_confidence": 0.8,          // 0..1 from the view classifier votes (front/back/left/right frames)
  "sign_votes": { "used": 31, "for": 28, "against": 3 },
  "scale": 1.27,                   // SfM units → metres, assuming the measured car length = 4.5 m
  "box_m": { "length": 4.5, "width": 1.83, "height": 1.47 },   // measured car box in metres
  "splat_transform": {             // recon .splat (z-up car frame) → viewer frame; pass straight to
    "position": [0, 0, 0],         //   DropInViewer.addSplatScene(url, { position, rotation: quaternion, scale: [s,s,s] })
    "quaternion": [0, 0, 0, 1],    //   (x, y, z, w) — REPLACES the −90° X rotation used by SplatView
    "scale": 1.27
  }
}
```
The generic GLB is normalised by the viewer to 4.5 m long on the ground; scale it per axis so its box
matches `box_m` (width/height relative to the GLB's own normalised box; length stays 4.5).

## Texture frames for the clean car (`sfm.json`, new runs)
- `cameras[i].tex` (only on ~16 cameras spread around the walk): `"tex/fNNNN.jpg"` — frame at 480 px long side,
  served at `/demo/recon/{s}/{v}/preview/tex/fNNNN.jpg`. `p`/`q` as before (recon car frame, z up, q = camera→car, OpenCV camera: +z forward, +y down, +x right).
- `intrinsics` (for the tex images): `{ "model": "SIMPLE_RADIAL", "width", "height", "f", "cx", "cy", "k" }` —
  pixel = (f·x'·(1+k r²) + cx, f·y'·(1+k r²) + cy) with x' = X/Z, y' = Y/Z, r² = x'² + y'² (camera coords).
- Recon → viewer: the same `align.splat_transform` (position, quaternion xyzw, uniform scale) maps camera centres and
  directions: centre_v = T(p); rotation_v = R_transform · R(q).
- `align.car_splat` > 0 → `car.splat` (car only: box + camera consensus, no ground/leaves).

## Upload
`POST /demo/video` also takes `car_model` (template id from `public/models/templates/index.json`), stored as
`car_model` in the video metadata returned by `GET /demo/video/{s}/{v}`.
