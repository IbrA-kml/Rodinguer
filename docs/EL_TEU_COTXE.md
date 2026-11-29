# "El teu cotxe" — reconstrucció 3D del cotxe des del vídeo 360° (com funciona i com integrar-ho)

Guia per entendre el sistema i reproduir-lo en una altra web amb les mateixes animacions.
Branques: `render-WOW` / `timamfaya-demo`. Demo viva (Tailscale): `https://mac-mini-de-marc.tail29a4b0.ts.net:8445/demo/3d/?nou=1`.

---

## 1. Visió general

```
vídeo 360° ─► backend/recon/reconstruct.py (Mac, CPU)                 ─► carpeta de resultat
              1 fotogrames nítids  2 SfM (pycolmap)  3 Gaussian Splatting      model.splat · car.splat
              (OpenSplat)  4 marc del cotxe + caixa + davant/darrere            status.json · preview/
                                   │
                                   ▼
backend/app/api/recon.py  ─ cua (1 alhora), estat, fitxers, precalculats (repo / Mac)
                                   │  HTTP
                                   ▼
timamfaya/ (React + three.js + @mkkellogg/gaussian-splats-3d)
   pàgina de pujada (?nou=1) · pàgina "en directe" (?live=1) · visor "El teu cotxe" (?mode=recon)
```

- **Splat** = la reconstrucció real (milers de gaussianes de colors). És SEMPRE la imatge principal.
- **Model 3D** (plantilla: Cupra Leon, Toyota Verso, berlina…) = només corrector: omple els forats on el
  vídeo no té dades i, amb el lliscador, es pot posar per sobre.

## 2. Models precalculats (per a la demo)

Penjats al repo a `backend/recon/models/<clau>/`:

| Carpeta | Què és |
|---|---|
| `angel/` | vídeo d'exemple de Rodi `angel.mp4` (reconegut per empremta, `ia360/referencia.py`) |
| `jordi/` | vídeo d'exemple de Rodi `jordi.mp4` (Renault Mégane; reconegut per empremta). Reconstrucció parcial: `align.ok = false`, es mostra en cru |
| `sha256-f2f72581…ca87/` | vídeo de prova del Cupra Leon (reconegut pel sha256 exacte del fitxer); `status.json` porta `"car_model": "cupra-leon"` |

Contingut de cada carpeta (el **vídeo original mai** hi és):

| Fitxer | Format |
|---|---|
| `car.splat` | gaussianes NOMÉS del cotxe (sense terra ni fulles). **El que es mostra.** |
| `model.splat` | retall més ample (reserva) |
| `status.json` | metadades + `align` (com posar el splat dins del món del visor) |
| `preview/sfm.json` | càmeres (posició/rotació), núvol de punts i intrínsecs |
| `preview/tex/fNNNN.jpg` | 16 fotogrames de 480 px per pintar el model 3D amb els colors reals |

Si la màquina no té el worker de reconstrucció (pycolmap/OpenSplat), els precalculats es fan servir igualment.
En penjar un vídeo, `recon.py` busca, per ordre: `models/<exemple>`, cache del Mac `<exemple>`,
`models/sha256-<hash>`, cache del Mac `hash/<hash>`. Si en troba un, el resultat surt **a l'instant**
(`"source": "precalculada"`). Per afegir-ne un de nou: generar-lo (secció 7) i copiar-ne la carpeta aquí.

### 2.1 Format `.splat` (antimatter15, 32 bytes per gaussiana, little-endian)

```
offset 0  float32 x, y, z        posició (marc "recon": z amunt, escala arbitrària)
offset 12 float32 sx, sy, sz     escala (desviació) per eix
offset 24 uint8   r, g, b, a     color sRGB + opacitat
offset 28 uint8   qw, qx, qy, qz rotació, codificada com (q·128 + 128)
```

### 2.2 `status.json → align` (el que cal per pintar-ho bé)

```jsonc
"align": {
  "ok": true,
  "sign": 1, "sign_confidence": 0.81,            // davant/darrere decidit pel classificador de vistes
  "box_m": { "length": 4.5, "width": 2.36, "height": 1.47 },  // caixa mesurada del cotxe (m)
  "splat_transform": {                            // recon -> món del visor
    "position": [x, y, z], "quaternion": [x, y, z, w], "scale": s
  }
}
```

Món del visor: **+X = esquerra del conductor, +Y amunt, +Z davant**, metres, terra a y = 0, cotxe centrat.
Per carregar el splat en three.js:

```js
import { DropInViewer, SceneFormat } from '@mkkellogg/gaussian-splats-3d';
const t = status.align.splat_transform;
const splat = new DropInViewer({ sharedMemoryForWorkers: false, gpuAcceleratedSort: false, sphericalHarmonicsDegree: 0 });
await splat.addSplatScene('car.splat', {
  format: SceneFormat.Splat, showLoadingUI: false, progressiveLoad: false,
  position: t.position, rotation: t.quaternion, scale: [t.scale, t.scale, t.scale],
});
scene.add(splat);
```

## 3. API del backend (FastAPI)

| Ruta | Què fa |
|---|---|
| `POST /demo/session` | crea sessió → `{ session }` |
| `POST /demo/video` (multipart: `session`, `video`, `recon=auto\|fresh\|off`, `car_model?`) | puja el vídeo; llança danys + reconstrucció. `auto` = fa servir el precalculat si n'hi ha |
| `GET /demo/recon/{s}/{v}` | estat: `queued/running/done/error` + `stage`, `progress`, `preview`, `align`, `car_model` |
| `POST /demo/recon/{s}/{v}?force=true` | torna a reconstruir (`?realign=true`: només re-encaixa) |
| `GET /demo/recon/{s}/{v}/car.splat` (`model.splat`, `full.splat`) | splats |
| `GET /demo/recon/{s}/{v}/preview/{frames/…,tex/…,sfm.json,splat_NNNNN.splat}` | artefactes de la pàgina en directe |

Contracte complet: `timamfaya/src/recon/LIVE_CONTRACT.md`.

## 4. Visor i animacions (on és el codi)

Tot a `timamfaya/src/viewer/scene/`:

| Fitxer | Què fa |
|---|---|
| `AppearFx.tsx` | **animació d'aparició (~5 s)**: les gaussianes del cotxe com a guspires blanques que entren en espiral des d'una tempesta de pols, es refreden a ambre i al color real, de baix a dalt; 3 anells d'escaneig + ona al terra; al final apareix el splat |
| `cleanSplat.ts` | prepara el splat per al món del visor: ICP (ajust fi de posició sobre el model), treu soroll lluny del cotxe i fulles prop del terra, doma punxes. Splats grans (>80k): es deixen intactes |
| `HoleOverlay.tsx` | model 3D només als forats (màscara per vèrtex segons cobertura de gaussianes) + **lliscador**: 0–50 % omple forats, 50–100 % cobreix el cotxe |
| `bakeFrames.ts` | pinta el model 3D amb els colors dels 16 fotogrames (projecció amb càmeres SfM + oclusió per BVH) |
| `RealSplat.tsx` | càrrega del splat (DropInViewer dins la mateixa escena R3F) |
| `useTemplateCar.ts`, `templates.ts` | biblioteca de models (`public/models/templates/index.json`) |

Pàgines (`timamfaya/src/live/`): `UploadPage.tsx` (pujada amb progrés), `LivePage.tsx` + `scene/*`
(reconstrucció en directe: mosaic de fotogrames, núvol de punts i càmeres, checkpoints del splat).

### 4.1 Reproduir l'animació d'aparició en una altra web

1. Llegir `car.splat` (secció 2.1) i transformar posicions amb `splat_transform` (o fer servir `cleanSplat`).
2. Agafar una mostra (≤ 90k) de centres + colors i passar-la a `AppearFx` (component R3F; si no feu servir
   React, el shader de punts i el temporitzador són ~150 línies portables a three.js pur):
   - atributs per punt: `position`, `color` (lineal), `delay` (alçada normalitzada × durada + soroll),
     `scatter` (desplaçament inicial aleatori), `spin` (gir de l'espiral);
   - shader: `t = clamp((uTime − delay)/uArrive)`, `e = 1 − (1 − t)^4`, posició = rotació Y d'`uSwirl·spin·(1−e)`
     sobre `position + scatter·(1−e)`; color blanc → ambre → real; punts additius amb nucli suau;
   - temps: `gather 3.4 s`, `settle 0.35 s`, `fade 1.2 s`; en `gather + settle` es fa visible el splat i
     els punts s'esvaeixen.
3. Opcional: model 3D amb `HoleOverlay` i el lliscador.

Integració ràpida sense portar codi: un `<iframe>` a
`/demo/3d/?s=<sessió>&v=<vídeo>&mode=recon` (vista "El teu cotxe" amb tot).

## 5. Biblioteca de models 3D

`timamfaya/public/models/templates/` + `index.json`. Preparats amb
`timamfaya/scripts/prepare_templates.py` (trimesh + Open3D): fusió, colors per vèrtex, orientació
(+Z davant), 4.5 m de llarg, **només la closca exterior** (visibilitat des de 96 punts de vista), delmat a 60k
cares. Llicències: Grab3D/Quaternius/Kenney CC0; Toyota Verso CC-BY-4.0 (iori308408); Cupra Leon 2025
CC-BY-NC-SA-4.0 (MattDoesBlender, ús no comercial). L'atribució surt al panell del model.

## 6. Pipeline de reconstrucció (`backend/recon/reconstruct.py`)

1. **Fotogrames**: el més nítid de cada tram (240 per defecte).
2. **SfM**: pycolmap 4, mapejador **global** (GLOMAP); si deixa salts de càmera >120°, també l'incremental i
   es queda el millor.
3. **Gaussian Splatting**: OpenSplat per **CPU** (per MPS fa OOM al Mac), 1/3 de resolució × 4000 iteracions
   (~3–5 min/vídeo).
4. **Marc del cotxe**: vertical = normal del pla del recorregut de la càmera; cotxe = punts on apunta la
   majoria de càmeres; gir = rectangle mínim; caixa per densitat; `car.splat` sense terra.
5. **Davant/darrere** (`recon.py`): classificador de 8 vistes de la IA de danys sobre les miniatures.

## 7. Generar models nous (precalculats)

```bash
# al Mac (venv de l'spike), qualitat de la demo:
~/rodi/splat-spike/.venv/bin/python backend/recon/reconstruct.py VIDEO.mp4 SORTIDA/ \
    --opensplat ~/rodi/splat-spike/src/OpenSplat/build/opensplat
# alta qualitat (lent, ~1 h): --frames 300 --iters 12000 --downscale 1
```

Després: decidir davant/darrere (`recon._orient`, o pujar el vídeo un cop amb `recon=fresh`) i copiar
`car.splat model.splat status.json preview/sfm.json preview/tex/` a `backend/recon/models/sha256-<hash>/`
(o `<nom-exemple>/`). Opcional a `status.json`: `"car_model": "<id plantilla>"`.

## 8. Límits coneguts

- Vídeos foscos, de baixa resolució o amb voltes parcials surten "parcials"; els exemples bea, elisenda,
  jordi i sergi no encaixen de manera fiable i es mostren en cru.
- El color del model des dels fotogrames pot sortir massa fosc (ombres i terra pesen massa).
- Les reconstruccions contenen matrícules: dades privades (penjades al repo privat amb autorització de l'equip).
