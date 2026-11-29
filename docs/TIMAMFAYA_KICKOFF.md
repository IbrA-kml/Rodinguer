# Arrencada — Timamfaya 3D (visor del cotxe amb els danys)

Document per començar un xat nou des de zero. **Primer llegeix-lo sencer, després proposa un pla
a l'usuari i espera'n el vist-i-plau abans de programar.** L'usuari vol parlar amb tu de què vol i
triar entre les opcions que li proposis.

## Objectiu

Una visualització 3D interactiva (Three.js) del vehicle que mostri sobre el model **tots els defectes**
detectats per la IA de danys del vídeo 360°: on són, la gravetat, si estan confirmats o pendents, i la
foto d'evidència en tocar-los. Ha de funcionar bé al mòbil (el mecànic a la recepció) i lluir a la demo.
Pregunta oberta de l'usuari: **es podria generar el cotxe a partir del vídeo?**

## Context del projecte (llegeix-ho al repo)

- Repte HackEPS 2026 de Rodi Motor Services. Es valora una **demo en directe**, la idea/originalitat i la
  **UX per al mecànic**. MVP, no perfecció.
- `RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`: context mestre; secció M5 "Timamfaya / Digital Twin 3D".
- `docs/CONTRACTS.md`: contractes JSON; `VehiclePart` (22 peces), contracte `Damage`, props de Timamfaya,
  convenció **esquerra/dreta = des del seient del conductor**.
- `docs/MODULAR_PLAN_4_DEVS.md`: Timamfaya és la Persona A.
- `docs/SHARED_MEMORY.md`: estat real de branques i mòduls (secció 7 = registre, secció 8 = on és tot al Mac).
- `CLAUDE.md` i `AGENTS.md`: regles de l'equip (sense invencions, privacitat, `main` net…).

## El que ja existeix (no comencis de zero)

1. **Visor Timamfaya a la branca `feat/frontend-ui`** (IbrA-kml), `frontend/src/features/timamfaya/`:
   `VehicleViewer.tsx` (entrada amb respatller 2D), `VehicleViewer3D.tsx` (escena R3F: GLB, peces,
   ressaltat, càmera, marcadors), `modelConfig.ts`, `parts.ts`, `markers.ts`, `partLayout.ts`, `types.ts`,
   `pages/Timamfaya.tsx`, `services/timamfayaApi.ts`, `scripts/prepare-vehicle-glb.mjs`, model
   `public/models/vehicle.glb` (sedan CC0 repintat i dividit en `part__<peça>`). Stack: React 18, Vite 6,
   three 0.181, @react-three/fiber 8, @react-three/drei 9. Llegeix-ne el README.
   Per portar-lo aquí sense barrejar historials: `git checkout origin/feat/frontend-ui -- frontend/...`
   (no facis merge de branques basades en `main` dins d'aquesta branca: esborrarien la config d'agents).
2. **IA de danys 360°** (branca `ia-360`, `jportabella`): `ia360/rodi_damage/` genera `ficha.json` +
   `evidencias/`. Contracte del visor a `ia360/CONTRATO.md`: cada dany té `zona` (una de les **31** de
   `ia360/zonas.json`), `u`, `v` (posició 0–1 dins la peça), `severidad` (alta/media/baja), `estado`
   (confirmado/pendiente_verificar), `grupo` (mateix sinistre), `descripcion`, `tipo`, `recorte`, `frame`,
   `t_video`, `confianza`, i a nivell de fitxa `zonas_sin_ver`. Inclou un exemple:
   `ia360/ejemplo_ficha_elisenda.json` i la fórmula `(zona, u, v) → punt 3D` amb 4 cantonades per zona.
3. **Demo de camp** (branca `demo`, ja en marxa al Mac Mini): `backend/app/api/demo.py` analitza vídeos
   360° i serveix el resultat:
   - `GET /demo/video/{session}/{video_id}` → metadades + `ficha` (danys; `filtrados` = juntes de capó/portó
     descartades; a la UI <50 % de confiança es mostra com a "possible").
   - `GET /demo/files/{session}/{video_id}/evidencias/{nom}.jpg` → retalls i fotogrames d'evidència.
   - URL dins Tailscale: `https://mac-mini-de-marc.tail29a4b0.ts.net:8444/demo` (pàgina en
     `backend/app/demo/index.html`, HTML + JS sense framework).
   - Captures reals de proves: al Mac, `~/rodi/rodi-view-eps/backend/data/rodi/captures/` (vegeu
     `docs/SHARED_MEMORY.md` secció 8). Bones per provar el visor amb dades reals.

## Discrepàncies a resoldre (proposa'n la solució)

- **22 peces (`VehiclePart`, CONTRACTS) vs 31 zones (`ia360/zonas.json`)**: cal un mapatge explícit
  (p. ex. `paragolpes_delantero_izq/centro/dch` → peça del para-xocs davanter amb posició).
- **Coordenades**: el visor existent espera `position` normalitzada sobre la caixa del vehicle; la IA
  dona `(zona, u, v)`. Cal decidir la conversió (calibrant 4 cantonades per zona al GLB, com proposa
  `CONTRATO.md`, o un altre mètode).
- On viu el visor per a la demo: dins la pàgina `/demo` (HTML pur, caldria three.js per CDN/ESM) o com a
  app React a part servida també pel backend. Pesa-ho amb l'usuari (rapidesa vs reaprofitar `feat/frontend-ui`).

## "Generar el cotxe a partir del vídeo" — punt de partida per a la proposta

Sigues honest sobre viabilitat i temps; presenta-ho com a opcions:
- **Model genèric + personalització** (segur): GLB d'un cotxe genèric amb peces semàntiques, color/tipus de
  carrosseria triats o detectats del vídeo, danys com a pins i la foto real en tocar. És el que ja apunta
  `feat/frontend-ui`.
- **Reconstrucció real des del vídeo** (recerca, risc alt): fotogrametria (COLMAP + OpenMVS) o
  *Gaussian Splatting* (p. ex. OpenSplat, que funciona amb Metal al Mac) a partir dels fotogrames del 360°.
  Problemes coneguts: pintura blanca/reflectant i vídeos de nit o de baixa resolució (464×832, 360×480)
  donen mals resultats; triga minuts o més; caldria alinear el núvol amb peces per posar-hi els danys.
- **Híbrid**: model genèric per a la interacció + miniatures/fotogrames reals del vídeo projectats o
  mostrats al costat de cada peça (sensació de "el teu cotxe" sense reconstrucció completa).
Valida amb una prova petita abans de prometre res.

## Màquines i normes

- Aquest portàtil (Linux, i7-4558U, 8 GB) **ha petat per càrrega de CPU avui**: res pesat aquí (ni
  reconstruccions ni builds grans repetits). `npm run dev` i edicions, sí.
- Càlcul: **Mac Mini M4** `ssh mtorregrosadev@100.110.184.126` (MPS, Metal). No tocar `~/.colima`, disc
  just (~18 GB), no reiniciar la demo (port 18800) ni els altres serveis sense avisar. El clon del Mac
  (`~/rodi/rodi-view-eps`) l'usa la demo i el Jordi: fes servir un worktree propi allà si cal.
- Treballa en aquesta carpeta (`/home/makidev/Projects/neumatics-Rodi-3d`, branca `feat/timamfaya-3d`).
  En paral·lel hi ha un altre agent a `/home/makidev/Projects/neumatics-Rodi` (branca `ia360-millores`,
  millorant la IA de danys) i el Jordi a `demo` (pneumàtics/profunditat). No toquis els seus fitxers.
- Git: commits petits, en anglès, **sense línies `Co-Authored-By` ni atribució d'IA**. Push des d'aquest
  portàtil (`git push origin feat/timamfaya-3d`, el remot passa per Entire); no facis
  `entire checkpoint push`. No pugis vídeos, captures ni fotos de cotxes reals.
- En acabar una fita, afegeix una entrada a la secció 7 de `docs/SHARED_MEMORY.md`.

## Primer missatge esperat de tu

Un resum curt del que has entès, 2–3 opcions de producte per al visor (amb esforç i risc de cadascuna,
inclosa la de generar el cotxe des del vídeo), la teva recomanació i les preguntes que necessites que
l'usuari respongui. Res de codi fins que l'usuari triï.
