# PLA DE DESENVOLUPAMENT MODULAR PER A LES 4 PERSONES — RODI VISION (HackEPS 2026)

> **Alineat amb [`RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`](../RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md), [`docs/SHARED_MEMORY.md`](./SHARED_MEMORY.md) i [`docs/CONTRACTS.md`](./CONTRACTS.md).**  
> **Regla de l'equip:** *Timamfaya comença amb 1 persona (A) i acaba amb 2 (A + D en fase d'integració).*  
> **Prioritat de guanyar:** Demo real integrada + Script de correcció JSON + Nivells 1/2/4 sòlids + Nivell 5 demostrable + experiment honest del Nivell 3.

---

## 1. Mapa de responsabilitats, carpetes i branques (zero col·lisions)

| Persona | Rol i mòduls | Branca Git | Carpetes de propietat principal | Dependència de contracte |
|---|---|---|---|---|
| **Persona A** | **Timamfaya 3D** (M5) | `feature/timamfaya` | `web/src/components/Timamfaya/`, `web/public/models/car.glb` | `TimamfayaProps`, `VehiclePart` (22 peces), `Damage[]` (`docs/CONTRACTS.md`) |
| **Persona B** | **360° Damage AI** (M4) | `feature/damage-ai` | `backend/ai/damages/`, `backend/scripts/predict_damage.py`, `backend/tests/test_damages.py` | `Damage`, `VehiclePart`, `review_status` (`docs/CONTRACTS.md`) |
| **Persona C** (`mtorregrosadev` / Marc) | **Tire AI** (M1 + M2 + M3) | `rodi-neumatics` | `backend/ai/tires/`, `backend/app/api/tires.py`, `backend/app/schemas/tire.py`, `backend/scripts/train_*.py`, `predict_tire.py`, `evaluate.py` | `TireAnalysis` (`backend/app/schemas/tire.py` — **ja congelat**) |
| **Persona D** (`jportabellag` + integració) | **App PWA + Backend/DB/Auth0 + PDF + CLI** (M0 + M6 + M7 + M8, i s'uneix a A a Fase 3) | `feat/auth0-tigerdata` → `feature/inspection-app` | `web/` (excepte `Timamfaya/`), `server/`, `database/`, `auth0/`, `backend/app/api/inspections.py`, `backend/app/services/pdf_report.py`, `backend/scripts/grade_cli.py`, `tools/correction/` | `Inspection`, endpoints `/api/inspections/*` (`docs/CONTRACTS.md`) |

> **Regla d'or de Git:** abans de picar codi nou, cada desenvolupador fa `git fetch origin && git merge origin/main` a la seva branca per tenir Entire, `AGENTS.md`, `CLAUDE.md` i els contractes actualitzats. PRs petites i freqüents cap a `main`.

---

## 2. Pla detallat per persona (P0 → P1 → P2)

### Persona A — Timamfaya 3D (M5 · TypeScript + React Three Fiber)

**Punt de partida real:** a `feat/auth0-tigerdata` només existeix `web/src/components/TireScene3D.tsx` (una roda 3D procedural). Encara falta el Digital Twin del vehicle complet.

- **P0 (ara — entregable independent amb mocks marcats `isSimulated: true`):**
  1. Preparar/obtenir model 3D genèric de cotxe optimitzat per a mòbil (`car.glb`, pes lleuger) amb les **22 peces semàntiques** nomenades exactament segons `docs/CONTRACTS.md` (o mapatge explícit documentat).
  2. Crear el component `<Timamfaya />` amb **React Three Fiber + Three.js** (`OrbitControls` tàctil fluid en mòbil).
  3. Rebre `damages: Damage[]`, `tires` i `missingCoveragePanels` via props (MAI marcadors hardcoded fingint IA).
  4. Ressaltar peces amb danys, posar pins per severitat/estat (`confirmed` vs `needs_review` vs `rejected`), i verificar **convenció `left/right` del conductor**.
- **P1 (abans d'integració):**
  5. Panell lateral/drawer d'evidència en clicar un pin o peça: mostra el fotograma original (`image_url`), `video_time_s`, tipus de dany i botons `Confirma` / `Descarta` / `Nota del mecànic`.
  6. Indicador visual de zones no cobertes (`missingCoveragePanels`, p. ex. "Falta gravar l'aleta esquerra").
- **Fase 3 (A + D junts en Timamfaya):**
  7. Connectar `<Timamfaya />` amb les respostes reals de `GET /api/inspections/{id}/results` i mutacions `PATCH /api/inspections/{id}/damages/{damage_id}` + vista de les 4 rodes clicables (enllaçant amb `TireScene3D` o detall del pneumàtic).
- **P2 (només si sobra temps):** toggle comparatiu `Entrada vs Sortida` amb diferències confirmades.

**Definició de fet (A):** `car.glb` carrega sense errors en mòbil, els pins canvien dinàmicament en canviar el JSON d'entrada, clicar un dany obre l'evidència real i `left/right` està validat visualment.

---

### Persona B — 360° Damage AI (M4 · Python)

**Punt de partida real:** mòdul `[NO IMPLEMENTAT]` (`backend/ai/damages/` encara no existeix). Els 5 vídeos de Rodi (`angel`, `bea`, `elisenda`, `jordi`, `sergi`) s'han de col·locar **localment** a `backend/data/private/videos-360/` (MAI commitejar!).

- **P0 (ara — pipeline vertical mínim sobre `elisenda.mp4`):**
  1. Auditar visualment els 5 vídeos i crear una taula local d'**anotació adjudicada** (documentant la resolució de les discrepàncies `.txt` vs `.pdf` a `bea` i `sergi`, sense pujar dades privades).
  2. Crear `backend/ai/damages/preprocessing/` (extracció/mostreig intel·ligent de fotogrames amb OpenCV/FFmpeg, descartant frames borrosos).
  3. Crear `backend/ai/damages/detection/` amb una baseline local preentrenada de detecció de danys (comprovar llicència abans!) que generi `Damage[]` conforme a `docs/CONTRACTS.md` + guardi fotogrames d'evidència.
  4. Validar que a `elisenda.mp4` detecta el cop evident al `rear_bumper` (~0:21–0:27) amb captura i timestamp reals.
- **P1 (qualitat, consolidació i control de falsos positius):**
  5. Crear `backend/ai/damages/tracking/` per **consolidar duplicats** (12 frames del mateix cop → 1 `Damage` amb `evidences[]`).
  6. Mapatge inicial a `VehiclePart` + `side` (retornant `unknown` + `needs_review` quan no hi hagi certesa d'orientació).
  7. Provar falsos positius amb `bea.mp4` (reflexos) i `angel.mp4` (cotxe mullat) i diversitat de classes amb `jordi.mp4` (tapacubos absent, pintura degradada) i `sergi.mp4`.
  8. Estimació bàsica de cobertura (quines parts/angles del cotxe no s'han observat).
  9. Exposar `backend/scripts/predict_damage.py` i connectar-lo al backend FastAPI + tests unitaris sintètics (`backend/tests/test_damages.py`).
- **P2 (si hi ha marge):** segmentació/refinament amb màscares o comparador d'evidències entrada/sortida.

**Definició de fet (B):** CLI i API reben un vídeo 360°, consoliden incidències sense duplicats massius, guarden evidències reals amb `video_time_s`, controlen falsos positius en `bea`/`angel` amb `needs_review` i documenten mètriques reals (mai sobreajustades a timestamps hardcoded).

---

### Persona C (`mtorregrosadev` / Marc) — Tire AI (M1 + M2 + M3 · Python)

**Punt de partida real:** `[IMPLEMENTAT/PROVAT]` M1 parser + pipeline M2 + prototip sintètic M3 (57 tests passen). Model A (`sidewall_detector.pt`, 60 èpoques MPS) acabat; Model C (`train_segmentation.py`) entrenant-se ara i Model D (`train_depth.py`) en cua automàtica (`backend/logs/queue.sh`).

- **P0 (ara — validar models entrenats i tancar Nivell 2 real):**
  1. Deixar acabar la cua `logs/queue.sh` (`train_segmentation.py` + `train_depth.py`).
  2. Executar avaluació real sobre splits `test` no vistos:
     ```bash
     cd backend
     .venv/bin/python scripts/evaluate.py detector
     .venv/bin/python scripts/evaluate.py segmentation
     .venv/bin/python scripts/evaluate.py interval
     ```
     Documentar les mètriques reals (mai inventades) a `docs/SHARED_MEMORY.md`.
  3. Validar `scripts/predict_tire.py` sobre **fotos reals de pneumàtics de Rodi** (`backend/data/rodi/`, gitignored) i mesurar exactitud de codi complet i taxa d'abstenció amb `evaluate.py sidewall`.
- **P1 (millora OCR + experiment honest Nivell 3):**
  4. Descarregar **Dataset B (`TireSidewall OCR v1`)** a `backend/data/external/sidewall_characters/`, executar `prepare_datasets.py` i comparar `train_ocr.py chars` + `char_assembler` contra PaddleOCR sobre les mateixes fotos no vistes.
  5. Si disposem de pneumàtics físics + profundímetre de Rodi, executar el protocol de `backend/docs/level3_data_plan.md` (captura calibrada + `evaluate.py depth --csv data/rodi/depth_eval.csv`) i reportar MAE real, `% ≤ 0,5 mm`, `% ≤ 1 mm` i taxa de rebuig. Si no arriba al llindar, deixar el resultat clarament marcat com a experimental + lectura manual `POST /tires/tread/manual`.
  6. Ajudar Persona D a exposar el wrapper net per a `grade_cli.py` (`predict_sidewall`, `predict_tread`).
- **P2 (si hi ha marge):** afinar preprocessament OCR sobre casos fallits reals de Rodi.

**Definició de fet (C):** foto nova de flanc → mida completa en JSON amb mètriques reals documentades; Nivell 3 o bé validat amb MAE real contra profundímetre o bé honestament abstingut/manual sense inventar mm.

---

### Persona D (`jportabellag` + integració) — App PWA + Orquestració + PDF + CLI (M0 + M6 + M7 + M8, i Fase 3 amb A)

**Punt de partida real:** a `feat/auth0-tigerdata` ja hi ha `auth0/`, `database/` (TigerData + RLS alineat amb `tire.py`), `server/` (Express TS), `web/` (Vite React + Auth0 + `RoleDashboard` + `TireScene3D`), `mobile/` (Expo). Falten els endpoints d'inspecció completa amb pujada de fitxers, la connexió real al `backend/` Python, la càmera/checklist mòbil, el generador de PDF i el `grade_cli.py`.

- **P0 (ara — unificar backend d'inspeccions + flux vertical):**
  1. Integrar `feat/auth0-tigerdata` amb `main` (resolent netament `.gitignore` i `README.md`).
  2. Crear al `backend/` Python els endpoints d'orquestració `/api/inspections/*` (SQLite + filesystem local `backend/data/derived/` per funcionar 100% offline/autònom) que cridin directament `SidewallPipeline` (M2) i el futur `DamagePipeline` (M4), i fer que `server/` Express hi faci proxy quan Auth0/TigerData estiguin actius.
  3. Crear l'esquelet de `backend/scripts/grade_cli.py` + `tools/correction/` (CLI net i autònom que rep imatges/vídeo i retorna 1 JSON per element, preparat per adaptar el format oficial de Rodi).
- **P1 (PWA de recepció mòbil + Informe PDF Nivell 4):**
  4. Evolucionar `web/` com a **PWA mòbil (HTTPS)** de recepció guiada: crear inspecció, pujar/capturar 4 flancs + 4 dibuixos (associats a `front_left/front_right/rear_left/rear_right`) + vídeo 360°, veure progrés real, checklist de què falta i edició/confirmació humana.
  5. Eliminar/marcar explícitament qualsevol mock (`DEMO_TIRES` → badge `SIMULAT` només en mode demo offline).
  6. Implementar **M7 Informe PDF** (`GET /api/inspections/{id}/report.pdf`): 4 pneumàtics amb mètode de mesura, recomanacions justificades (1,6 mm límit legal vs preventiu), incidències confirmades amb foto d'evidència, estat `entry`/`exit` i espai d'observacions (sense fingir signatura digital).
- **Fase 3 (D s'incorpora amb A a Timamfaya):**
  7. Integrar `<Timamfaya />` dins el flux real de `web/`, provar en mòbil real (iOS Safari + Chrome Android sobre HTTPS), mesurar temps actiu del mecànic (<3 min) vs temps de processament i assajar la demo completa de 7 minuts.

**Definició de fet (D):** flux complet en mòbil `captura → FastAPI IA → Timamfaya 3D → validació humana → PDF descarregable`, CLI de correcció arrencant en entorn net i README reproduïble des de zero.

---

## 3. Fites de sincronització de l'equip

| Fita | Criteri de verificació real |
|---|---|
| **F1 — Unificació i Contractes** *(FET parcialment)* | `main` té Entire + memòria compartida + contractes congelats. Totes 4 branques fan `merge origin/main`. |
| **F2 — Primer flux vertical** | Una foto real de flanc + un vídeo 360° entren per API, generen JSON vàlid (marcant honestament el que és parcial) i `<Timamfaya />` pinta els pins clicables sense hardcode. |
| **F3 — Integració completa (A + D junts)** | App mòbil real opera 4 rodes + 360° + Timamfaya + revisió humana + descàrrega de PDF; `grade_cli.py` funciona en entorn net. |
| **F4 — Congelació i Demo (últim 20%)** | Zero noves features; auditoria de privacitat (`git status` / `git ls-files` sense dades privades de Rodi); prova cronometrada (<3 min actius); assaig complet de 7 min + 3 min Q&A amb fallback transparent. |
