# MEMÒRIA COMPARTIDA — RODI VISION (`IbrA-kml/rodi-view-eps`, HackEPS 2026)

> **Font de veritat viva sobre l'estat REAL del repositori, decisions preses, conflictes oberts i entregues entre agents.**  
> **Context mestre de producte i repte:** [`RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`](../RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md)  
> **Contractes congelats (JSON / peces / API):** [`docs/CONTRACTS.md`](./CONTRACTS.md)  
> **Pla modular per a les 4 persones:** [`docs/MODULAR_PLAN_4_DEVS.md`](./MODULAR_PLAN_4_DEVS.md)  
> **Última actualització verificada:** 2026-11-28 14:40 CET

---

## 1. Convenció d'etiquetes d'estat (obligatòria per a tots els agents)

Qualsevol afirmació en aquesta memòria o en respostes d'agents ha de distingir estrictament:

- `[REQUISIT DEL REPTE]` — exigit per Rodi Motor Services / HackEPS 2026.
- `[DECISIÓ DE L'EQUIP]` — acord tècnic o de producte pres per l'equip.
- `[IMPLEMENTAT/PROVAT]` — codi existent i verificat amb tests o execució real.
- `[EN ENTRENAMENT]` — procés d'entrenament en marxa ara mateix, pendent d'avaluació final en test no vist.
- `[IMPLEMENTAT EN BRANCA NO INTEGRADA]` — codi present en una branca remota però pendent de merge i validació end-to-end.
- `[CONFLICTE/DECISIÓ PENDENT]` — divergència real detectada entre branques o especificacions.
- `[NO IMPLEMENTAT]` — encara no existeix al repositori.

---

## 2. Mapa real del repositori i branques (inspecció verificada)

**Repositori GitHub (privat):** `https://github.com/IbrA-kml/rodi-view-eps`  
**Mirror d'Entire:** `/gh/IbrA-kml/rodi-view-eps` (cada push a GitHub se sincronitza automàticament amb Entire).  
**Equip col·laborador verificat a GitHub:** `IbrA-kml`, `mtorregrosadev` (Marc Lumbreras), `jportabellag` (+ 4a persona de l'equip).

> **NOTA IMPORTANT DE GITHUB:** A data 2026-11-28, la branca per defecte configurada a GitHub és `rodi-neumatics`. `IbrA-kml` (admin) pot canviar la `default_branch` a `main` quan convengui. Mentrestant, `main` i `rodi-neumatics` comparteixen historial unificat i tenen la mateixa configuració d'Entire i memòria compartida.

### Branques actives

> **REGRA DE BRANQUES (`[DECISIÓ DE L'EQUIP]`):** **`main` ha d'estar SEMPRE neta i MAI ha de contenir configuracions d'agents** (`.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, `.entire/agent-guide.md`, `AGENTS.md`, `CLAUDE.md`). Totes les configuracions i hooks d'agents viuen a la branca dedicada **`agents`** i cada branca de funcionalitat s'organitza amb la seva pròpia configuració sense embrutar `main`.

| Branca | Autor / Estat | Contingut real verificat |
|---|---|---|
| `main` | Branca principal **neta** | Codi de producció / docs del projecte (`README.md`, `.gitignore`, `.entire/settings.json`, `.entire/.gitignore`, `RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`, `docs/`). **MAI conté `.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, `AGENTS.md` ni `CLAUDE.md`.** |
| `agents` | Branca dedicada a configuració d'agents | Centralitza els hooks, skills i instruccions multi-agent d'Entire (`.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, `.entire/agent-guide.md`, `AGENTS.md`, `CLAUDE.md`). Qualsevol branca de feina pot importar-ho d'aquí i organitzar-se, però mai s'ha de pujar a `main`. |
| `rodi-neumatics` | `mtorregrosadev` (Marc) | `backend/` — Mòdul complet de Tire AI (M1–M3), FastAPI `/tires/*`, 57 tests `pytest` PASSING, auditoria/splits sense filtracions dels datasets A/C/D, Models A/C/D entrenats i avaluats en `test`, i reconeixedor CRNN propi (`crnn.py`/`synth.py`/`train_crnn.py`) entrenant-se en MPS per Mida/DOT. |
| `feat/frontend-ui` | `IbrA-kml` — `[IMPLEMENTAT EN BRANCA NO INTEGRADA]` (base `main@e62d60a`) | `frontend/` — App web completa React 18 + TS + Vite (71 fitxers): dashboard, `InspectionWizard` en 6 passos, `RodiAI`, `Tires`, `Timamfaya` (`features/timamfaya/VehicleViewer.tsx` preparat per al visor 3D), `Reports`/`ReportView` amb exportació PDF (`print.css`), responsive mòbil i capa `repository.ts` desacoblada (dades demo, sense backend/IA real encara). |
| `feat/auth0-tigerdata` | `jportabellag` — `[IMPLEMENTAT EN BRANCA NO INTEGRADA]` (base `main@e62d60a`) | `auth0/` (RBAC 3 rols + Auth0 for AI Agents CIBA), `database/` (TigerData PostgreSQL + TimescaleDB + Toolkit + RLS, ja alineat amb `backend/app/schemas/tire.py`), `server/` (Express TS API), `web/` (Vite React + Three.js `TireScene3D.tsx`), `mobile/` (Expo React Native). |

---

## 3. Auditoria mòdul per mòdul (M0–M8): què existeix i què falta

| Mòdul | Nivell / Punts | Estat real verificat | Què tenim implementat | Què falta |
|---|---:|---|---|---|
| **M0 — Core, contractes i Entire** | Base | `[IMPLEMENTAT/PROVAT]` parcial | Entire multi-agent + memòria compartida + `docs/CONTRACTS.md` + `backend/app/schemas/tire.py` + migracions TigerData `001–005` (`feat/auth0-tigerdata`). | Schemas Pydantic d'`Inspection` i `Damage` al `backend/`; integració `server/` ↔ `backend/` Python; adaptador al format oficial JSON de Rodi quan el facilitin. |
| **M1 — Tire Code Parser** | N1 (100 pts) | `[IMPLEMENTAT/PROVAT]` | `backend/ai/tires/parser/tire_code.py` + `tables.py` (mida mètrica/comercial/flotation/runflat, càrrega simple/dual, taules ISO velocitat/càrrega, DOT amb validació setmana/futur, marca fuzzy, flags XL/M+S/3PMSF). Endpoint `POST /tires/parse`. **57 tests passen (`0.63s`).** | Provar amb casos extrems o transcripcions reals que doni Rodi i connectar-lo al CLI de correcció oficial. |
| **M2 — Tire Sidewall AI / OCR** | N2 (200 pts) | `[IMPLEMENTAT/PROVAT]` | `backend/ai/tires/pipeline.py`, `sidewall_detector/detector.py`, `ocr_reader/paddle_reader.py`, `char_assembler.py`, `preprocessing/image_ops.py` (circle fit + polar unwrapping), `scripts/predict_tire.py`, endpoint `POST /tires/sidewall`. **Model A (`yolo11s.pt`, 60 èpoques MPS)** entrenat (`backend/models/sidewall_detector.pt`) i avaluat al split `test` (19 pneumàtics no vistos): `P=0.974`, `R=0.978`, `mAP50=0.991`, `mAP50-95=0.914` (`Size mAP50=1.000`, `mAP50-95=0.928`). | 1) Validar pipeline complet sobre **fotos reals de Rodi** (`evaluate.py sidewall` — Dataset A té biaix fort a Continental 512px!). 2) Descarregar Dataset B (`TireSidewall OCR`, pendent) i comparar `char_assembler` vs PaddleOCR. |
| **M3 — Tread Depth AI** | N3 (300 pts) | `[IMPLEMENTAT/PROVAT]` auxiliar/sintètic | `tread_segmentation/segmenter.py` (**Model C** entrenat i avaluat en `test` 10 pneumàtics: Box `mAP50=0.926`, Mask `P=0.832 / R=0.968 / mAP50=0.880 / mAP50-95=0.579`); `tread_depth/interval_classifier.py` (**Model D** entrenat i avaluat en `test` 23 instàncies: `top1=0.652`, `±1 interval=0.870`, només intervals experimentals, MAI mm); `tread_depth/laser_profile.py` (triangulació làser calibrada provada només en sintètics); `POST /tires/tread/manual`; `backend/docs/level3_data_plan.md`. | **Validació física real amb profundímetre i captura calibrada** (`data/rodi/depth_measurements.csv`, ≥10–30 pneumàtics físics no vistos). Sense això, `inner_mm`/`center_mm`/`outer_mm` retornen `null` + `requires_review: true` (o lectura manual). |
| **M4 — 360° Damage AI** | N5 (400 pts, IA) | `[NO IMPLEMENTAT]` | Res implementat encara al repo. Els 5 vídeos `videos-360/` (`angel`, `bea`, `elisenda`, `jordi`, `sergi`) NO estan al repo (ni s'han de commitejar mai!). | Crear `backend/ai/damages/`: extracció frames FFmpeg/OpenCV, detector de danys, consolidació temporal/espacial de duplicats, adjudicació manual de discrepàncies TXT vs PDF (`bea`, `sergi`), detecció de cobertura, evidències i endpoint `/api/inspections/{id}/vehicle/video360`. |
| **M5 — Timamfaya 3D** | N5 (400 pts, 3D) | `[IMPLEMENTAT EN BRANCA NO INTEGRADA]` parcial | A `feat/auth0-tigerdata`: `web/src/components/TireScene3D.tsx` renderitza **una roda 3D procedural** amb Three.js i color d'estat. | **Falta el Digital Twin del cotxe complet (Timamfaya)**: model `.glb` genèric amb les 22 peces semàntiques normalitzades (`docs/CONTRACTS.md`), React Three Fiber, selecció de peces, pins de `Damage[]` alimentats per JSON real, clic per veure evidència i confirmar/rebutjar, convenció `left/right` del conductor. |
| **M6 — Rodi Inspect (App mòbil / PWA)** | transversal | `[IMPLEMENTAT EN BRANCA NO INTEGRADA]` parcial | A `feat/auth0-tigerdata`: `web/` (Vite React + Auth0 multi-rol `cliente`/`mecanico`/`admin` + `RoleDashboard.tsx` amb `DEMO_TIRES` simulats i formulari manual de profunditat) i `mobile/` (Expo RN Auth0). | Flux complet de taller mòbil (PWA HTTPS): crear inspecció, captura/pujada 4 flancs + 4 dibuixos + vídeo 360°, progrés de processament, integració amb FastAPI Python + Timamfaya, checklist guiada, revisió humana (`confirmed`/`rejected`) i estat de sessió resilient offline/xarxa. |
| **M7 — Informe client / PDF** | N4 (200 pts) | `[NO IMPLEMENTAT]` | Cap generador d'informes PDF ni vista d'informe client dels 4 pneumàtics + carrosseria implementat. | Servei PDF al backend Python (`GET /api/inspections/{id}/report.pdf`) + vista imprimible/descarregable: 4 rodes, mètode de mesura, recomanacions justificades (distingint 1,6 mm legal vs preventiu), danys confirmats amb evidència i entrada/sortida opcional. |
| **M8 — Script de correcció oficial + QA** | Lliurament obligatori | `[IMPLEMENTAT/PROVAT]` parcial | `backend/scripts/predict_tire.py` (CLI per fotos de flanc → JSON) i `backend/scripts/evaluate.py`. | `backend/scripts/grade_cli.py` unificat (`predict_sidewall`, `predict_tread`, `predict_damage`) + adaptador `tools/correction/` al format JSON oficial de Rodi quan el facilitin + benchmarking real de temps actiu (<3 min) vs temps de processament. |

---

## 4. Conciliació arquitectònica (`[CONFLICTE/DECISIÓ PENDENT]` resolt operativament)

Durant l'auditoria s'ha detectat que coexisteixen dues peces complementàries al repositori:
1. **`RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md` + `rodi-neumatics` (`backend/`):** Python 3.11 + FastAPI + Pydantic (IA de pneumàtics i danys, PDF, CLI de correcció) + PWA React/TS + Timamfaya 3D.
2. **`feat/auth0-tigerdata` (`auth0/`, `database/`, `server/`, `web/`, `mobile/`):** Auth0 multi-rol + Auth0 for AI Agents (CIBA) + TigerData (PostgreSQL/TimescaleDB/Toolkit amb RLS, **ja compatible amb `backend/app/schemas/tire.py`**) + Express TypeScript `server/` + `web/` React/Vite/Three.js + `mobile/` Expo.

### Acord d'integració sense destruir feina de ningú (`[DECISIÓ DE L'EQUIP]` proposada per defecte)

```text
[PWA Mòbil/Web: web/ (React + TS + Vite + Timamfaya R3F + Auth0)]
        │
        ├──► [server/ (Express TS · port 3001)] ──► [database/ (TigerData / TimescaleDB + RLS)]
        │          │ (proxy autenticat o crida directa en mode taller/offline)
        │          ▼
        └──► [backend/ (Python FastAPI · port 8000)]
                   ├── ai/tires/    (M1 Parser, M2 Sidewall OCR, M3 Tread)
                   ├── ai/damages/  (M4 360° Damage AI)
                   ├── reports/     (M7 PDF Generator)
                   └── scripts/grade_cli.py (M8 CLI autònom offline per al jurat)
```

**Principis clau d'aquesta conciliació:**
- **Cap duplicació de frontend:** evolucionem `web/` com la PWA principal (`Rodi Inspect` + `Timamfaya`). NO crear una carpeta `frontend/` paral·lela si s'integra `feat/auth0-tigerdata`; si algú treballa abans del merge de `feat/auth0-tigerdata`, mantenir el component Timamfaya desacoblat (`src/components/Timamfaya/`) perquè encaixi directament dins `web/`.
- **Resiliència de demo:** `backend/` Python (FastAPI + emmagatzematge local SQLite/JSON per a inspeccions i fitxers) i `grade_cli.py` han de funcionar **100% autònomament sense dependre d'Auth0 ni de Tiger Cloud** (per al jurat i per si falla internet a la demo). Quan `server/` + TigerData + Auth0 estiguin aixecats, aporten login multi-rol, RLS, analítica TimescaleDB i flux CIBA.
- **`mobile/` (Expo):** es conserva a la branca com a complement opcional, però **la prioritat P0/P1 de mòbil és la PWA a `web/`** (per integrar càmera + Timamfaya 3D a iOS/Android sense compilar apps natives).
- **Sense mocks encoberts:** les dades `DEMO_TIRES` de `web/src/types/auth.ts` s'han de marcar explícitament a la UI com a `[DADES SIMULADES]` mentre no vinguin de `backend/` o TigerData real.

---

## 5. Estat verificat de datasets i entrenaments (2026-11-28)

### Datasets públics de pneumàtics (CC BY 4.0, Roboflow — gitignored)

| Dataset | Carpeta local (`backend/data/external/`) | Estat real verificat | Notes crítiques |
|---|---|---|---|
| **A — Sidewall Detection v3** | `sidewall_detection/` | `[IMPLEMENTAT/PROVAT]` preparat | 494 grups originals / 1.224 imatges 512×512; 4 classes (`Brand`, `DOT`, `Model`, `Size`), 5.824 polígons; 104 clústers quasi-duplicats pHash detectats → split net `train: 888 (148g) / val: 29 (29g) / test: 19 (19g)` amb 0 filtracions. |
| **B — TireSidewall OCR v1** | `sidewall_characters/` | `[NO IMPLEMENTAT]` **FALTA DESCARREGAR** | Encara no present a `backend/data/external/` ni als ZIP locals. |
| **C — Tread Depth Intervals v1** | `tread_depth_classes/` | `[IMPLEMENTAT/PROVAT]` preparat | 175 grups / 389 imatges 640×640; 7 classes (`0-2 mm` … `7-8 mm`), mix polygon+bbox (459+242), 55 duplicats exactes → split net `train: 291 (132g) / val: 28 (28g) / test: 15 (15g)`. **Només intervals experimentals, MAI mm.** |
| **D — Tire Grooves / Treads v5** | `tread_segmentation/` | `[IMPLEMENTAT/PROVAT]` preparat | 103 originals, 1 classe (`tread`), **399 polígons reals** (confirmat: apte per Instance Segmentation!) → split net `train: 78 / val: 15 / test: 10`. |

### Cua d'entrenament en curs (`Mac-mini-de-Marc`, Apple Silicon MPS)

1. **Model A (`scripts/train_sidewall.py`, `yolo11s.pt`, 60 èpoques, `imgsz=512`, `batch=16`, `seed=42`):**
   - Estat: **ACABAT** (`backend/models/sidewall_detector.pt` generat).
   - Mètriques de validació època 60 (split `val` de 29 imatges Dataset A): `P=0.9831`, `R=0.9947`, `mAP50=0.9986`, `mAP50-95=0.9132`.
   - **Test no vist (19 pneumàtics) `[IMPLEMENTAT/PROVAT]`:** P=0.974, R=0.978, mAP50=0.991, mAP50-95=0.914 (`backend/data/reports/eval/sidewall_detector.json`).
   - **Pipeline complet amb PaddleOCR preentrenat:** mida llegida en **1/19** (i errònia). Les tires desenrotllades es llegeixen a ull; el coll d'ampolla és el reconeixement (~10 px de text). Cap configuració de PaddleOCR (mobile/server, 32–96 px, CLAHE) passa d'1/19 (`backend/data/reports/eval/sidewall_e2e_baseline.md`).
2. **Model C (`scripts/train_segmentation.py --device mps --batch 8`, 80 èpoques):**
   - **Test no vist (10 pneumàtics) `[IMPLEMENTAT/PROVAT]`:** Box `P=0.853 / R=0.990 / mAP50=0.926 / mAP50-95=0.653`; Mask `P=0.832 / R=0.968 / mAP50=0.880 / mAP50-95=0.579` (`backend/data/reports/eval/tread_segmentation.json`). Identifica solcs 2D; NO mesura mm.
3. **Model D (`scripts/train_depth.py --device mps`):**
   - **Test no vist (15 pneumàtics / 23 instàncies) `[IMPLEMENTAT/PROVAT]`:** `top1_accuracy=0.652`, `within_one_interval=0.870` (`backend/data/reports/eval/tread_depth_interval.json`). Només intervals experimentals, MAI mm.
4. **CRNN Size/DOT (`scripts/train_crnn.py --device mps --steps 6000`):**
   - Estat: **`[EN ENTRENAMENT]`** en MPS sobre tires sintètiques en relleu + tires reals transcrites.

### Dades privades de carrosseria (`videos-360/`)
- **No presents al repositori (i prohibits a Git!).** Quan Persona B treballi amb `angel`, `bea`, `elisenda`, `jordi`, `sergi`, posar-los exclusivament a `backend/data/private/videos-360/` (cobert per `.gitignore`).
- Recordar les **discrepàncies verificades entre `.txt` i `.pdf`** a `bea` i `sergi` (esquerra/dreta invertits entre fitxers): cal adjudicar visualment mirant el vídeo i respectar la convenció del conductor (`docs/CONTRACTS.md`).

---

## 6. Regles innegociables per a tots els desenvolupadors i agents

1. **Privacitat de Rodi:** MAI pujar imatges, vídeos, PDFs de mostra, matrícules ni pesos entrenats amb dades privades de Rodi al repo ni a APIs externes sense autorització expressa.
2. **Honestedat científica:** si un camp no s'ha llegit o mesurat, retorna `null` + `requires_review: true` + `review_reasons`. **MAI** convertir un interval (`3-4 mm`) en un valor en mm (`3.5`), ni inventar confidences/MAE.
3. **Contracte oficial de Rodi:** els nostres JSON interns NO són el format oficial de correcció fins que Rodi el faciliti; mantenir sempre un adaptador separat (`tools/correction/`).
4. **Orientació `left/right`:** SEMPRE des del punt de vista del conductor assegut mirant cap endavant. En cas de dubte: `side: "unknown"` i `requires_review: true`.
5. **Funcionament correcte abans que perfecció (`[DECISIÓ DE L'EQUIP]`):** prioritzar sempre un flux end-to-end que funcioni, s'integri i es pugui demostrar abans que polir detalls, sobre-enginyerar o buscar la perfecció en una sola peça mentre la resta queda bloquejada.
6. **Entire i memòria viva:** en acabar qualsevol fita o decisió rellevant, afegir una entrada concisa al **Registre de Sessions / Handoff Log** (Secció 7) i fer commits petits amb missatges clars perquè Entire capturi bé cada checkpoint.

---

## 8. On és tot al Mac Mini (demo i proves de camp) — per depurar

Accés (cal ser a la xarxa Tailscale del Marc i tenir la clau SSH autoritzada al Mac):

```bash
ssh mtorregrosadev@100.110.184.126          # o mtorregrosadev@mac-mini-de-marc amb MagicDNS
cd ~/rodi/rodi-view-eps                     # clon del repo, branca `demo`
```

| Què | On (al Mac) |
|---|---|
| Codi de la demo | `backend/app/api/demo.py` (API) i `backend/app/demo/index.html` (pàgina) |
| Captures de les proves | `backend/data/rodi/captures/<sessió>/` (gitignored, MAI a git). El codi de sessió és el que surt a dalt a la dreta de la demo (els 6 últims caràcters) |
| Per roda | `<sessió>/<front_left…rear_right>/`: `sidewall_*.jpg` + `analysis.json` (resultat IA del flanc), `coin_<zona>_*.jpg` + `coin_<zona>.json` (moneda), `truth.json` (mida real + profundímetre escrits per l'operari) |
| Escaneig de flanc en vídeo (Jordi) | dins la mateixa sessió; vegeu `demo.py` (`/demo/scan/*`) |
| Vídeos 360° | `<sessió>/video360_*.mp4|mov` + `video360_*.json` (metadades i estat de l'anàlisi) |
| Resultat IA de danys | `<sessió>/video360_*_ai/ficha.json` (filtrada), `ficha_raw.json` (sortida original del model), `evidencias/*.jpg`, `hoja_contactos.jpg` |
| Resum ràpid de totes les sessions | `cd backend && .venv/bin/python scripts/demo_captures.py --last 3` (o amb un codi de sessió) |
| Log del servidor | `backend/logs/demo_server.log` |
| Models | `backend/models/*.pt` (pneumàtics, també a git) · `~/rodi/wt-ia360/ia360/modelos/` (danys, worktree de `ia-360`) |
| Reiniciar la demo | Hi ha **dues demos separades**: (1) **principal**, branca `demo` del clon `~/rodi/rodi-view-eps`, port 18800 → `https://mac-mini-de-marc.tail29a4b0.ts.net:8444/demo`, reinici `bash ~/rodi/restart.sh`; (2) **IA 360° millorada + mode de referència**, worktree `~/rodi/wt-ia360-ref` (branca `ia360-referencia`, PRs #3/#4), port 18801 → `https://mac-mini-de-marc.tail29a4b0.ts.net:8445/demo`, reinici `bash ~/rodi/deploy_ref.sh`. Comparteixen les captures. Quan es fusionin les PR #3 i #4, la principal ja ho tindrà tot |
| URL pública dins Tailscale | `:8444/demo` (principal, 18800) i `:8445/demo` (IA millorada + referència, 18801) |

Atenció:
- No tocar `~/.colima` ni els altres serveis de Tailscale (ports 5001, 8081, 8443 i 9443 són d'altres coses; 8444 i 8445 són les dues demos).
- El disc del Mac va just: no copiar-hi datasets grans ni deixar-hi vídeos de prova duplicats.
- No entrenar res mentre la demo s'està fent servir (comparteixen la GPU).
- Les captures poden contenir matrícules i fotos de cotxes reals: no pujar-les a git ni enviar-les a serveis externs.

---

## 7. Registre de Sessions / Handoff Log (afegir noves entrades a dalt)

- **2026-11-29 · Secció «Model 3D» a la web + danys Informe Rodi / IA 360° (branca `rodi-vision-3d`, Claude Code, Jordi):** `[IMPLEMENTAT/PROVAT]` Fusionat `render-WOW` (animació d'aparició, HoleOverlay, models precalculats angel i Cupra). Nova ruta `/model-3d?m=<matrícula>` (taller) o `?v=<id vehicle>` (client): la web de Timamfaya sencera en iframe (`/demo/3d/?…&mode=recon&inapp=1`) amb pantalla completa (Fullscreen API i, si no hi és o no respon en 400 ms, mode CSS) i la llista de danys al costat. Dos orígens separats però junts: «Informe Rodi» (`ficha`, modo referencia) i «IA 360°» (`ficha_ia`, ids +1000 al visor); commutador Tot/Rodi/IA a la web i dins el visor (`rodi:source`), clic a la llista ↔ pin al 3D (`rodi:focus`/`rodi:dano`). Al panell: blocs per origen, pins IA blaus discontinus a l'esquema 2D, només la ficha principal es revisa/aprova; `ViewerFrame` té «Vista completa» i «Pantalla completa». Backend: l'informe de Tiger Data porta `ficha_ia`, matrícula presa del nom del vehicle si sembla una matrícula, i el 3D precalculat funciona encara que la màquina no tingui pycolmap. Login demo per persona (`x-demo-user: jordi|angel`): Àngel Martí (Renault Clio, vídeo angel: 2 Rodi + 4 IA) i Jordi Portabella (Cupra León, vídeo de prova: 8 IA), amb rodes, servei passat i revisió oberta a Tiger Data (dades inventades excepte els vídeos; script de càrrega fora de git). Verificat al navegador a 1440 i 390 px. La demo del Mac mini no s'ha tocat.

- **2026-11-29 · Revisió enviada pel client, llista de vehicles i pissarra (Claude Code):** `[IMPLEMENTAT/PROVAT]` El client envia el vehicle a revisió des de la seva fitxa («Envia a revisió»: `POST /api/client/vehicles/:id/review` crea una ordre `work_orders` oberta i sense mecànic). El taller només veu vehicles amb ordre oberta, i amaga també les inspeccions d'IA de vehicles registrats que no s'han enviat (les fotos del client). `/matricules` és la «Llista de vehicles»: «Sense assignar» amb «Accepta» (`POST /api/client/orders/:id/accept`, passa a `in_inspection`), «Assignats a tu» (la decideix l'API amb l'usuari de la BD, `mine`) i «Assignats a altres mecànics». Sense vehicle triat, cada bloc del panell porta un ratllat de guix (`ChalkStrike`); l'últim vehicle és un adhesiu com el de l'últim servei. Esquema 2D en estil pissarra (contorn de guix, peces discontínues, danys ratllats, «davant» i % a mà). Provat al navegador amb `4821-MTR` (enviat i acceptat; queda assignat al mecànic demo). Fitxers pendents d'una altra sessió sense tocar: `ClientReportCard.tsx`, `ApproveSheet.tsx`, `TireReviewSheet.tsx`.

- **2026-11-29 · Panell en espera i dades netes:** `[IMPLEMENTAT/PROVAT]` `/` mostra tot el panell del taller en traç de llapis fins que s'escull un vehicle, amb l'últim vehicle visitat dins la mateixa capçalera. `/matricules` és la llista completa. Els mocks locals ja no apareixen al selector. A Tiger Data queden `1234-NMB` i `4821-MTR`; eliminades 82 inspeccions i totes les fotos, mesures, ordres, esdeveniments i certificats de prova. Conservats 3 usuaris i 2 tallers per a l'autenticació. Verificat el build, la UI a 390 i 1440 px, la llista de 2 matrícules i el registre de client per API i formulari; els vehicles temporals de prova s'han eliminat.

- **2026-11-29 · Selecció de vehicle:** eliminats de Tiger Data el vehicle sintètic `DEMO-BOX`, les dues ordres associades, els comptes i el taller sintètics creats per a aquella prova. El taller obre a «Escull vehicle» amb una targeta de l’últim vehicle visitat, desada en aquest navegador. La llista completa mostra plaques europees i segueix el traç de tiza del panell. Verificat al navegador a 390 i 1440 px, amb un enllaç antic i amb compilació del frontend.

- **2026-11-29 · Interfície del taller:** el login s’ajusta a pantalles amples i estretes, el selector mostra quatre matrícules i enllaça amb una llista completa. La interfície del box s’ha retirat. L’adhesiu de l’últim servei només surt en entrar si hi ha una ordre completada. Verificat en navegador amb l’API local a 390, 1440 i 2880 px.

- **2026-11-29 · Dades sintètiques a Tiger Data:** el vehicle `DEMO-BOX` té l’ordre activa `DEMO-BOX-ACTIU` i el servei completat `DEMO-BOX-SERVEI`. El panell en mode demo el selecciona quan no hi ha cap matrícula a l’URL. Verificat al navegador a 390 i 1440 px amb l’API real i després de recarregar.

- **2026-11-29 · Dades del taller:** l’API de vehicles del mecànic llegeix l’ordre activa i l’última ordre completada de Tiger Data. Consulta real verificada amb una ordre activa i cap de completada. L’adhesiu amb servei registrat s’ha comprovat amb una resposta simulada.

- **2026-11-29 · Panell amb vehicles reals:** la targeta del box i l’adhesiu de servei es mostren encara que la resposta de l’API no inclogui l’estat del box o l’historial. En aquest cas indiquen que el registre falta.

- **2026-11-29 · Panell del taller:** restaurats la targeta d’estat del box i l’adhesiu de l’últim servei, amb els textos en català. La llista de treballs continua retirada.

- **2026-11-29 · Panell i portal web en català:** el panell espera les dades inicials abans de mostrar un vehicle, obre primer l’esquema 2D i carrega el 3D quan es tria. Retirats la llista de treballs, la targeta de box i l’adhesiu de l’últim servei. Historial disponible al menú. El pneumàtic decoratiu es mou al passar-hi el cursor quan el sistema permet animacions. Accions de vídeo, pneumàtics i aprovació verificades en navegador a 320 i 1440 px amb respostes d’API simulades.

- **2026-11-29 · Llista de treballs del taller:** la capçalera mostra l’estat de la revisió i enllaça a `/treballs`, amb els vehicles registrats agrupats per assignació. Cada fila mostra matrícula, vehicle, client, danys i mecànic. Compilació del frontend i comprovació de tipus del servidor superades.

- **2026-11-29 · Llista de treballs del taller:** mostra els vehicles registrats per matrícula, recompte de danys i mecànic de l’ordre oberta més recent. Els pendents d’assignació apareixen a dalt. Compilacions del frontend i del servidor verificades i consulta local a l’API provada.

- **2026-11-29 · Accions del panell i informe:** els controls de Solana apareixen amb l’informe aprovat, el panell deixa de mostrar les etiquetes de Tiger Data i les tres accions principals són més compactes. Compilació del frontend verificada.

- **2026-11-29 · Pneumàtic decoratiu fix a la web:** el PNG ja no gira ni es desplaça en passar-hi el cursor al panell del taller i al garatge buit. Compilació del frontend verificada.

- **2026-11-29 · Branca `rodi-vision-unificat`: tot junt (Claude Code, Jordi)**
  - `[IMPLEMENTAT/PROVAT]` Branca nova des de `demo` amb `lector-rapido`, `ia360-referencia`, `captura-rapida`, `feat/frontend-ui` (web + Auth0 + Tiger Data + Solana + ElevenLabs + portal de client), `render-wow` (visor 3D, reconstrucció, danys 360°) i `mobile/`. Cap altra branca tocada. No hi entra `lector-flanco` (el seu photo_reader v0 només detecta monedes i empitjoraria la captura ràpida).
  - `[IMPLEMENTAT/PROVAT]` Web: «Revisar neumático» = ràfaga del flanc (cada foto s'analitza al moment) i profunditat per solcs amb l'arc; semàfor del repte (<1,6 / 1,6–3 / 3–4 / ≥4 mm) i % de vida útil fins al límit legal (1,6 mm). El visor 3D (`/demo/3d/`) dins del panell. Prova extrem a extrem local: web → IA → Tiger Data (T125/70D17, DOT 2822).
  - `[IMPLEMENTAT/PROVAT]` `/demo/grooves` desa l'estimació a la roda (`grooves.json`, mètode `groove_reference`, solc esquerre = exterior). `grade_cli parse` (nivell 1) i `grade_cli tread --image` (nivell 3 des de foto). 119 proves de backend superades.
  - `[PENDENT]` Precisió del nivell 3 contra profundímetre en pneumàtics no vistos; posar `TIGERDATA_DATABASE_URL` al Mac Mini; esborrar de Tiger Data les inspeccions «PRUEBA … (borrar)».
- **2026-11-29 · Demo de profunditat per solc**
  - Prova d’ús reportada per l’usuari: l’estimació automàtica de la demo funciona bé. Pendent de quantificar l’error amb profundímetre en pneumàtics nous.
  - `[IMPLEMENTAT/PROVAT]` En capturar, la demo mostra automàticament tres estimacions en mm, una per retall. Amb dos pneumàtics de referència i lectures diferents, pondera per semblança. Desplegat al Mac Mini (`0d22da5`), amb 20 proves de demo superades. L'API en servei torna 5/5/5 i 6,5/6,5/6,5 per a les dues fotos del dataset. Precisió en pneumàtics nous pendent de validar.
  - `[IMPLEMENTAT/PROVAT]` Segon pneumàtic privat importat al Mac Mini amb 6,5 mm als tres solcs. Foto reflectida i reenquadrada per alinear els tres retalls amb el protocol. S'han verificat les dues referències.
  - `[IMPLEMENTAT/PROVAT]` El visor mostra un arc seguint el contorn dret de la goma i la guia prèvia n’il·lustra l’encaix. La captura continua en format 3:4.
  - `[IMPLEMENTAT/PROVAT]` `/demo` incorpora una guia de posa obliqua abans d'obrir la càmera i tres marques sobre la previsualització 3:4. `POST /demo/grooves` desa exemples etiquetats o compara tres retalls separats (esquerra, centre i dreta de la imatge) per veïns més propers. Exclou el pneumàtic consultat i necessita almenys tres altres pneumàtics i dues profunditats diferents per a cada solc. Resultat experimental amb revisió obligatòria.
  - `[IMPLEMENTAT/PROVAT]` Primer exemple privat `roda-001` importat localment amb tres lectures corregides a 5 mm segons la indicació de l'usuari. Dataset ignorat per Git. Les proves de l'API cobreixen l'abstenció i les etiquetes independents. El flux de càmera queda pendent de prova en un mòbil físic. Suite de backend: 109 proves superades. La prova del CLI de flanc amb pesos absents també falla a la base `96e2e80`.
  - `[HIPÒTESI]` Un suport de mòbil i una llum fixa poden millorar la repetibilitat. Cal ampliar el dataset amb profunditats variades i comparar amb profundímetre en pneumàtics físics reservats abans d'usar les estimacions com a mesures.
  - `[IMPLEMENTAT/PROVAT]` Desplegat al Mac Mini al servei principal (18800, HTTPS :8444) sobre la branca local `lector-rapido`, commit `4863a98`. Conserva la integració amb Tiger Data i la ràfega del flanc. Les 20 proves de la demo passen en aquesta base. Verificats l'HTML via HTTPS, `/health` i la ruta `/demo/grooves`. Primer exemple importat al dataset privat del servidor.
- **2026-11-28 — Captura ràpida de pneumàtics a `/demo/rapid` (branca `captura-rapida`, Claude Code):** `[IMPLEMENTAT/PROVAT amb lector simulat]` pàgina `backend/app/demo/rapid.html` + router `backend/app/api/rapid.py`. Càmera sempre oberta, fotos seguides sense esperar; el servidor classifica cada foto (mida/DOT/marca del flanc, moneda) i la col·loca sola (moneda: zona següent int→cen→ext de la roda activa, i si és plena, la següent de la volta DE→DD→RD→RE). Escriu els mateixos fitxers que la demo guiada (`analysis.json`, `coin_<zona>.json`), així `/demo/session` i `/demo/report.pdf` funcionen igual. Fotos a `captures/<sessió>/rapid/` + `index.json`. `[PENDENT]` fa servir `ai.tires.photo_reader.analyze_photo` quan existeixi (el carrega sense reiniciar); mentrestant, lector provisional: mesurador de moneda + PaddleOCR. Tests: `backend/tests/test_rapid_api.py`.
- **2026-11-29 05:40 CET — "El teu cotxe" v2: reconstrucció + model 3D concret com a corrector (branques `timamfaya-demo` i `render-WOW`, Marc + Claude Code):**
  - `[DECISIÓ DE L'EQUIP]` La reconstrucció del vídeo (Gaussian Splatting) és SEMPRE la textura principal. El model 3D del cotxe només és un corrector: es veu fluix (35 %) i NOMÉS on la reconstrucció no té dades (forats: sostre, parts mal gravades). Modes: "Combinat" (per defecte) · "Només real" · "Només model". Rebutjat: snap fort + aplanar gaussianes en discos (queda "de plàstic" amb taques) i model opac al damunt.
  - `[IMPLEMENTAT/PROVAT]` (vist al navegador amb el Verso, el Cupra i angel reals a :8445) Pipeline al Mac (`backend/recon/reconstruct.py`): 240 fotogrames → SfM GLOBAL (pycolmap 4, GLOMAP) amb incremental de reserva si hi ha salts de càmera → OpenSplat CPU 1/3 de resolució × 4000 iteracions (~3 min/vídeo) → vertical = normal del pla del recorregut de la càmera → retall del cotxe per consens de càmeres + rectangle mínim (gir) → `car.splat` sense terra/fulles → 16 fotogrames de textura + intrínsecs a `sfm.json`. Davant/darrere per vots del classificador de vistes de la IA de danys.
  - `[IMPLEMENTAT/PROVAT]` Visor (`timamfaya/src/viewer/scene/`): `cleanSplat.ts` (ICP de translació splat→model, treu el que és a > 22 cm del model o > 8 cm a menys de 30 cm del terra, apropa un 30 %, només doma punxes), `HoleOverlay.tsx` (màscara de forats per vèrtex segons cobertura de gaussianes), `bakeFrames.ts` (color per vèrtex des dels fotogrames, oclusió amb BVH, pes (3 m/d)²).
  - `[IMPLEMENTAT/PROVAT]` Biblioteca de models (`timamfaya/public/models/templates/`, script `timamfaya/scripts/prepare_templates.py`: trimesh + Open3D, només closca exterior per visibilitat des de 96 punts, delmat a 60k cares, colors per vèrtex): Grab3D (CC0), Quaternius ×5 i Kenney ×7 (CC0), **Toyota Verso** (CC-BY-4.0, iori308408) i **Cupra Leon 2025** (CC-BY-NC-SA-4.0, MattDoesBlender — repo privat, ús no comercial, autorització de l'usuari). Assignats: sessió `20261129-032951-c50d05` = Verso, `20261129-024254-7fbf85` = Cupra. angel: cache preservada a `~/rodi/recon-cache/angel_keep`, fora de recàlculs.
  - `[NO IMPLEMENTAT]` bea, elisenda, jordi i sergi (exemples): reconstrucció OK però sense encaix fiable (proporcions impossibles) → es mostren en cru. Boira blanca residual al sostre del Verso.

- **2026-11-29 00:20 CET — "El teu cotxe": reconstrucció 3D real des del vídeo, integrada a la demo (branca `timamfaya-demo`, Marc + Claude Code):**
  - `[IMPLEMENTAT/PROVAT]` (servidor real del Mac, port 18801 / :8445) Cada vídeo pujat es reconstrueix en segon pla, un alhora: `backend/recon/reconstruct.py` (fotogrames més nítids → pycolmap seqüencial → OpenSplat CPU → `.splat` en marc aproximat del cotxe) llançat amb `nice -n 15` per `backend/app/api/recon.py`. Estat a `<sessió>/<video>_recon/status.json` amb qualitat honesta (`bona`/`parcial`/`dubtosa`: fotogrames situats, trossos, salts de càmera). Rutes `GET/POST /demo/recon/{s}/{v}`, `/model.splat`, `/full.splat`, `/preview/{rel}`. `POST /demo/video` accepta `recon=auto|fresh|off`. Prova de cap a cap amb un vídeo real no d'exemple: 13 min, `bona`, 137/150.
  - `[IMPLEMENTAT/PROVAT]` Vídeos d'exemple precalculats a `~/rodi/recon-cache/<nom>/` (fora de git, `precompute.sh`): angel bona 150/150, bea parcial 66/150, jordi parcial 80/150, elisenda parcial 34/150 (vídeo 464×832), sergi en curs. Es reconeixen per empremta (`ia360/referencia.py`) i surten a l'instant (provat pujant `angel.mp4`).
  - `[IMPLEMENTAT/PROVAT]` (mock sintètic al navegador; amb dades reals no s'ha mirat per privacitat) Visor: selector "Danys | El teu cotxe" (`@mkkellogg/gaussian-splats-3d` 0.4.7), estats en cua/en curs/error. Pàgina de pujada `/demo/3d/?nou=1` i pàgina en directe `?s&v&live=1` que anima els artefactes reals: mosaic de fotogrames, núvol de punts + càmeres de l'SfM, models intermedis cada 300 passos, revelació final.
  - Límits: OpenSplat per MPS fa OOM al Mac → CPU (~10–15 min/vídeo a 3000 iteracions); escala i sentit davant/darrere aproximats → els pins de danys es queden al model genèric; vídeos foscos o de baixa resolució surten parcials.

- **2026-11-28 23:00 CET — Timamfaya 3D: visor dels danys 360° (branca `feat/timamfaya-3d`, Marc + Claude Code):**
  - `[IMPLEMENTAT/PROVAT]` (dades simulades + render real al navegador) App `timamfaya/` (Vite + React + R3F; visor portat de `feat/frontend-ui` sense merge). Es construeix a `backend/app/demo/3d` i el backend la serveix a **`/demo/3d/?s=<sessió>&v=<video_id>`** (`?sample=1` = fitxa sintètica amb distintiu "DADES SIMULADES"). Botó "Veure en 3D" a `/demo` i ruta nova `GET /demo/media/{session}/{video_id}` (vídeo original per a "Veure al vídeo"). 53 tests vitest.
  - `[DECISIÓ DE L'EQUIP]` Font de veritat = les **31 zones** de `ia360/zonas.json`; taula explícita zona → peça del GLB + subrang (para-xocs en terços, estreps = franja baixa de les portes, lluna posterior = tall del vidre) + `VehiclePart` de CONTRACTS (`timamfaya/src/ficha/zones.ts`). `(zona, u, v)` → 3D amb cantonades calculades de la caixa de cada peça + raig a la carrosseria (`placement.ts`), sense calibratge manual; `?calib` dibuixa les 31 zones per revisar-les.
  - `[IMPLEMENTAT/PROVAT]` Danys amb **zona incoherent amb la vista** de la IA es marquen "Ubicació dubtosa" (no es recol·loquen). Dades reals: 2/40 deteccions `porton` vistes des d'un lateral (el model de peces confon capó i portó) → per a l'agent de `ia360-millores`.
  - `[NO IMPLEMENTAT]` Desplegament al Mac: la demo de :18800 encara no té `/demo/3d` ni `/demo/media` (cal pull + reinici, amb permís). Prova temporal: `vite preview` al portàtil per Tailscale amb proxy a la API del Mac (`DEMO_API`, `DEMO_API_IP`).
  - `[EN PROVA / RECERCA]` Reconstrucció real des del vídeo (Mac, `~/rodi/splat-spike/`, fora del repo): pycolmap seqüencial registra 137/150 fotogrames d'un vídeo 720p de dia (l'exhaustiu i el de tancament de bucle fan girs de 180° per la simetria del cotxe; un vídeo fosc 576p queda fragmentat, 53-59 %). OpenSplat per **CPU** (MPS: fuites de memòria de Metal fins a OOM): 5000 iteracions en 21 min, PSNR de validació 24,8 dB, 6,7 MB `.ply`; `.splat` alineats/retallats de la versió de 3000 iteracions (84-276 KB). Veredicte: **no viable en directe** (15-25 min/vídeo i fràgil); viable com a vista "wow" precalculada d'una captura triada. Qualitat visual no revisada (privacitat). Per mostrar-ho: Spark (`@sparkjsdev/spark`) o GaussianSplats3D; escala arbitrària i sentit davant/darrere ambigu → alineació manual.

- **2026-11-28 20:40 CET — Demo desplegada amb la IA 360° millorada + mode de referència:** el servidor (port 18800, URL `:8444/demo`) ara corre des de `~/rodi/wt-ia360-ref` (branca `ia360-referencia`, PR #4 sobre la #3). Els 5 vídeos d'exemple es reconeixen per empremta i mostren l'informe de Rodi etiquetat com a referència, amb el resultat de la IA al costat; la resta de vídeos, només IA. Reiniciar amb `bash ~/rodi/deploy_ref.sh` (vegeu secció 8).

- **2026-11-28 20:10 CET — IA 360° de danys mesurada contra els PDFs i millorada (branca `ia360-millores`, Claude Code):**
  - `[IMPLEMENTAT/PROVAT]` El paquet `ia360/` (de `ia-360`) ara viu a la línia `demo` i la demo el troba a `<repo>/ia360`. `pipeline.py` separat en `detectar()` (cara, cacheable) + `postprocesar(Ajustes)`; `evaluar.py` amb regla fixa (zona acceptada + solapament de temps ±2 s, aparellament 1 a 1 màxim); `experimentos.py` (escombrat de 116.640 configuracions + deixar-un-vídeo-fora); `gt/*.json` amb `clase`, `tipos` i trams `t` (zones sense canvis; costats de bea i sergi comprovats contra el vídeo).
  - Línia de base = demo provada per l'usuari (512, 0,5 s): **P 0,21 · R 0,30 · F1 0,25** (8/30/19), abolladures 3/5, 6 FP/vídeo. Final desplegat a `backend/app/api/demo.py` (`DAMAGE_SETTINGS`: imgsz 768, fotograma cada 0,25 s, zona coherent amb la vista, òptica/cristall ≥ 0,9): **P 0,30 · R 0,48 · F1 0,37** (13/30/14), abolladures 4/5, 6 FP/vídeo. Deixant un vídeo fora la família "només inferència" tria la mateixa config als 5 plecs (F1 0,371). Vídeos nets per al detector (bea+elisenda): F1 0,20 → 0,30. bea empitjora 1 encert.
  - Pujar llindars, exigir ≥ 2 fotogrames, filtre de reflexos i juntes ampliades **empitjoren o no fan res** (els danys reals surten amb confiança baixa).
  - `[PROVAT, NO ADOPTAT]` Afinament del detector (`reentrenar.py`, plecs nets bea/elisenda, públics CC BY/MIT + negatius de la demo en directe): empitjora els dos plecs (elisenda F1 0,29 → 0,09). La demo segueix amb `danos.pt`.
  - Detall i taules: `ia360/comparativa/millores/RESULTATS.md`. Caché de deteccions i pesos v2 al Mac: `~/rodi/ia360eval/` (fora de git). Temps per vídeo: 11-31 s a MPS.

- **2026-11-28 19:00 CET — On mirar les proves de la demo al Mac (per al Jordi):** afegida la Secció 8 (accés SSH, carpetes de captures, resultats de cada IA, logs, reinici) i `backend/scripts/demo_captures.py` per resumir les sessions.

- **2026-11-28 17:40 CET — Integració sessions Antigravity + paquet per al Jordi:**
  - `[IMPLEMENTAT/PROVAT]` `feat/tires-correction-report` integrada (correcció manual `POST /tires/sidewall/correct`, `grade_cli.py` sidewall/tread/report, informe PDF d'una pàgina) + CORS per a Vite. 87 tests passen. Pujat a `profunditat-rodi` (`0fdfc1b`).
  - `feat/frontend-tires-api` pujada (client tipat de `/tires/*`, flux de captura amb moneda d'1 €, mode simulat etiquetat). Build TS correcte; sense prova E2E al navegador contra el backend viu.
  - Models + datasets + tires d'OCR en un ZIP al Mac Mini servit només dins Tailscale: vegeu [`docs/HANDOFF_PROFUNDITAT.md`](./HANDOFF_PROFUNDITAT.md) (secció "Com obtenir-ho tot").

- **2026-11-28 17:20 CET — Relleu: profunditat del dibuix (Nivell 3) passa al Jordi:**
  - `[DECISIÓ DE L'EQUIP]` El Nivell 3 el porta el **Jordi** a la branca **`profunditat-rodi`**. La resta de l'equip no hi treballa.
  - Punt de partida, objectius i, sobretot, què NO s'ha de fer: [`docs/HANDOFF_PROFUNDITAT.md`](./HANDOFF_PROFUNDITAT.md).

- **2026-11-28 17:00 CET — Tire AI: CRNN propi llegeix la mida (`mtorregrosadev` + Claude Code):**
  - `[IMPLEMENTAT/PROVAT]` Pipeline complet amb CRNN (sintètic + 39 tires reals): mida correcta en **5/7** pneumàtics de test transcrits (abans 0/7 amb PaddleOCR), 0,9 s/foto. Mostra petita i esbiaixada; la confiança encara no filtra errors. Detall: `backend/data/reports/eval/sidewall_e2e_baseline.md`.
  - Pesos al Mac: `backend/models/sidewall_crnn.pt` (= `sidewall_crnn_ft2.pt`; `_synth` i `_ft1` com a referència). No a git.

- **2026-11-28 16:45 CET — Tire AI: Nivell 3 amb moneda d'1 € (`mtorregrosadev` + Claude Code):**
  - `[REQUISIT DEL REPTE]` Rodi confirma: no hi haurà imatges de test; es valora una demo en directe amb els pneumàtics de l'estand, la idea/originalitat i la UX per al mecànic a la recepció. MVP.
  - `[IMPLEMENTAT/PROVAT]` (sintètic) `POST /tires/tread/coin` (imatge + `zone` + `tread_line_y` opcional): moneda d'1 € (23,25 mm) dreta dins del solc → profunditat = D·(1 − alçada visible/diàmetre). Línia de la goma automàtica o marcada pel mecànic tocant la foto. Retorna `null` + avís si la moneda no és dins del solc, es veu de biaix o és massa petita. `scripts/predict_tread_coin.py` per provar fotos amb superposició.
  - Pendent: validar amb fotos reals de l'estand contra el profundímetre (`evaluate.py depth`).

- **2026-11-28 15:42 CET — `main` net + branca dedicada `agents` (`mtorregrosadev` + Antigravity):**
  - `[DECISIÓ DE L'EQUIP]` Creada la branca dedicada `agents` per a tota la configuració d'agents (`.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, `.entire/agent-guide.md`, `AGENTS.md`, `CLAUDE.md`) i netejat `main` perquè no contingui mai carpetes ni fitxers d'agents. Cada branca de feina organitza els seus propis fitxers d'agents i els exclou abans de fer merge a `main`.
  - Actualitzades i sincronitzades les memòries durables d'Entire (`constraints.git.cleanmain`, `workflow.git.agentsbranch`, `project.status.branches`).

- **2026-11-28 15:30 CET — Entire Brain + Entire Memories (núvol) + avaluació Models C/D + inventari `feat/frontend-ui` (`mtorregrosadev` + Antigravity):**
  - Instal·lats plugins oficials `entire-brain` (v0.5.1) i `entire-graph` (v0.6.0), configurat `entire brain setup` + `entire brain connect` contra `gh/ibra-kml/rodi-view-eps` i sincronitzades memòries durables curades a **Entire Memories** (visibles per a tot l'equip a la web d'Entire).
  - Afegit `.entire/agent-guide.md`, hook `pre-edit` de Brain a `.claude/settings.json` i `@.entire/agent-guide.md` a `AGENTS.md` / `CLAUDE.md`.
  - Avaluats al split `test` Model C (`tread_segmentation.json`) i Model D (`tread_depth_interval.json`), i registrada la nova branca `feat/frontend-ui` (`IbrA-kml`, `frontend/` React 18 + TS + Vite amb 6-step wizard, Timamfaya placeholder i PDF print) que cal conciliar amb `web/` de `feat/auth0-tigerdata`.

- **2026-11-28 16:00 CET — Tire AI: avaluació Model A + decisió OCR (`mtorregrosadev` + Claude Code):**
  - Model A avaluat a `test` (vegeu Secció 5). Model C i D acabats a `queue.sh`.
  - `[DECISIÓ DE L'EQUIP]` PaddleOCR preentrenat no llegeix les tires → reconeixedor propi CRNN (PyTorch, MPS) per a Mida i DOT, entrenat amb tires sintètiques + tires reals transcrites. Marca/Model continuen amb PaddleOCR + coincidència aproximada.
  - Cap dataset públic amb transcripcions de flanc (cercat: Roboflow, YOLOT, esolnguyen/tire-sidewall-text-extraction amb dades privades). Per avaluar amb fotos reals: Kaggle `inushathathsara/tire-sidewall-benchmark-dataset` (51 fotos, mida verificada; cal login).
  - `train_ocr.py export-crops`: una foto per pneumàtic físic, regions anotades, conserva el split (els 19 de test mai s'usen per entrenar). Les transcripcions van a `backend/data/ocr_labels/labels_todo.tsv` (gitignored).

- **2026-11-28 14:40 CET — Unificació Entire + Memòria Compartida (`mtorregrosadev` + Antigravity):**
  - Canviat `origin` local a `https://github.com/IbrA-kml/rodi-view-eps.git` (sync automàtic amb Entire mirror).
  - Instal·lats hooks i skills d'Entire per als 5 agents (`claude-code`, `codex`, `antigravity`, `cursor`, `copilot-cli`) sobre `main` i fusionat `main` dins `rodi-neumatics` (sense interrompre l'entrenament MPS en curs).
  - Consolidat `RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`, `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `docs/SHARED_MEMORY.md`, `docs/CONTRACTS.md`, `docs/MODULAR_PLAN_4_DEVS.md` i `.gitignore` blindat.
  - Verificats `57 passed` a `backend/tests/` (`0.63s`). Model A (`sidewall_detector.pt`) ha finalitzat 60/60 èpoques; `train_segmentation.py` en curs via `queue.sh`.
  - **Següent pas immediat:**
    - `IbrA-kml`: canviar `default_branch` de GitHub a `main` quan convengui i revisar merge ordenat de `rodi-neumatics` + `feat/auth0-tigerdata`.
    - `mtorregrosadev` (C): esperar `queue.sh` (`train_segmentation` + `train_depth`), executar `evaluate.py` en `test`, i baixar Dataset B.
    - `jportabellag` (D) + equip (A, B): fer `git fetch origin && git merge origin/main` a les seves branques per rebre Entire i la memòria compartida.
