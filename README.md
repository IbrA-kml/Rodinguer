<p align="center"><img src="docs/media/rodinguer-thumbnail.png" alt="Rödinguer" width="720"></p>

# Rödinguer — Rodi Vision (HackEPS 2026)

**Rödinguer** és un sistema d'inspecció digital assistida per IA per al repte **Rodi Motor Services — Rodi Vision (HackEPS 2026)**: lectura de pneumàtics (codi, OCR de flanc, experiment calibrat de dibuix), detecció de danys en vídeo 360°, Digital Twin 3D interactiu (**Timamfaya**), checklist de taller, informe PDF i script autònom de correcció JSON.

> **Privacitat obligatòria:** les dades privades facilitades per Rodi (fotos, vídeos 360°, informes de mostra i matrícules) **NO es poden pujar a Git ni enviar a serveis externs**. Comproveu sempre `.gitignore`.

## Captures

<table>
<tr><td width="50%"><img src="docs/media/app-vehicle.png" alt="Vehicle i pneumàtics"><br><sub>Panell del mecànic: estat dels pneumàtics i vehicle</sub></td>
<td width="50%"><img src="docs/media/app-vehicle-list.png" alt="Llista de vehicles"><br><sub>Llista de vehicles i ordres</sub></td></tr>
<tr><td><img src="docs/media/el-teu-cotxe-cupra.png" alt="Reconstrucció 3D"><br><sub>"El teu cotxe": reconstrucció 3D (Gaussian Splatting) des del vídeo 360°</sub></td>
<td><img src="docs/media/el-teu-cotxe-modes.png" alt="Modes del visor 3D"><br><sub>Modes Combinat / Només real / Només model</sub></td></tr>
</table>

## Equip

- [IbrA-kml](https://github.com/IbrA-kml)
- [mtorregrosadev](https://github.com/mtorregrosadev)
- [jportabellag](https://github.com/jportabellag)

## Rodi Vision unificat (branca `rodi-vision-unificat`)

Tot junt en una sola branca: la web del taller i del client, la IA de pneumàtics i de danys 360°, el visor 3D, Auth0, Tiger Data i Solana.

| Peça | Carpeta | Port | Què fa |
|---|---|---|---|
| IA (FastAPI) | `backend/` | 8000 | Nivells 1–3 i 5: flanc, profunditat, danys 360°, PDF, demo del mòbil (`/demo`), visor 3D (`/demo/3d/`) |
| API (Express) | `server/` | 4000 | Auth0 (rols), inspeccions des de Tiger Data, certificats a Solana |
| Web (React + Vite) | `frontend/` | 5173 | Panell del mecànic i portal del client. Envia `/rodi-api` i `/demo` a la IA, i `/api` a l'API |
| Base de dades | `database/` | núvol | Migracions de Tiger Data (001–008) |
| Visor 3D (font) | `timamfaya/` | — | Codi del visor; el compilat és a `backend/app/demo/3d/` |
| App mòbil | `mobile/` | — | Expo / React Native (opcional) |

### Com s'executa

```bash
# 1) IA
cd backend && python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000

# 2) API i web (en dues terminals)
npm install --prefix server && npm --prefix server run dev
npm install --prefix frontend && npm --prefix frontend run dev   # http://localhost:5173
```

Calen `server/.env`, `database/.env`, `frontend/.env` i `backend/.env` (exemples a cada `.env.example`; els valors reals es passen per privat). Sense `TIGERDATA_DATABASE_URL` la IA funciona igual, però no desa res al núvol.

### Script de correcció (nivells 1–3, sense la demo)

```bash
cd backend
.venv/bin/python scripts/grade_cli.py parse "205/55 R16 91V DOT 4B2X 3423"   # nivell 1
.venv/bin/python scripts/grade_cli.py sidewall foto_flanc.jpg                  # nivell 2
.venv/bin/python scripts/grade_cli.py tread --image banda_guiada.jpg           # nivell 3 (experimental)
.venv/bin/python scripts/grade_cli.py report rodes.json --out informe.pdf   # nivell 4
```

### Serveis i models que fem servir

| Servei / model | Per a què |
|---|---|
| RapidOCR · PP-OCRv6 small + medium (ONNX, local) | Lectura del flanc; el medium rellegeix les línies amb xifres |
| PaddleOCR (local) | Camí antic del flanc (`RODI_READER=paddle`) |
| YOLO11 (Ultralytics, local) | Danys del vídeo 360° (`ia360/`) i detector de regions del flanc |
| Auth0 | Login (email o Google) i rols client / mecànic / admin |
| Tiger Data (TimescaleDB al núvol) | Cada resultat de la IA i la inspecció sencera en JSON (`rodi.inspection/v1`) |
| Solana devnet (programa Memo) | Certificat de cada inspecció: el hash del seu JSON a la cadena |
| ElevenLabs | Veu i agent conversacional de l'Assistent Rodi |
| Entire | Repositori, checkpoints de les sessions d'IA i memòria compartida |

## Memòria compartida i context mestre (lectura obligatòria)

Tots els desenvolupadors i agents IA (Claude Code, Codex, Antigravity, Cursor, Copilot) parteixen dels mateixos fitxers de memòria compartida:

- [`RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`](./RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md) — Context mestre de producte, puntuació (5 nivells, 1.200 pts) i decisions tècniques.
- [`docs/SHARED_MEMORY.md`](./docs/SHARED_MEMORY.md) — Estat real verificat del repositori, branques, entrenaments i conciliació arquitectònica.
- [`docs/CONTRACTS.md`](./docs/CONTRACTS.md) — Esquemes JSON congelats (`TireAnalysis`, `Damage`, 22 `VehiclePart`, convenció `left/right` del conductor i endpoints).
- [`docs/MODULAR_PLAN_4_DEVS.md`](./docs/MODULAR_PLAN_4_DEVS.md) — Pla de treball paral·lel per a les 4 persones i fites P0/P1/P2.
- [`AGENTS.md`](./AGENTS.md) / [`CLAUDE.md`](./CLAUDE.md) / [`.github/copilot-instructions.md`](./.github/copilot-instructions.md) — Regles automàtiques per a agents.

## Com començar (GitHub + Entire)

```bash
git clone https://github.com/IbrA-kml/rodi-view-eps.git
cd rodi-view-eps
```

Treballem a GitHub: cada `git push` a GitHub se sincronitza automàticament amb el mirror d'**Entire** (`/gh/IbrA-kml/rodi-view-eps`).

### Activar Entire i Entire Memories (Brain) en un nou clon

El repositori ja inclou la configuració compartida d'Entire (`.entire/settings.json`, `.entire/agent-guide.md`) i hooks/skills per a **Claude Code, Codex, Antigravity, Cursor i Copilot CLI**. En fer un clon nou, executa:

```bash
entire configure --force
entire plugin install brain
entire plugin install graph --yes
entire brain setup
entire brain connect
entire brain memories sync
```

*(Assegura't d'estar autenticat amb `entire login` perquè `entire brain connect` i `entire brain memories sync` comparteixin les memòries amb tot l'equip a Entire Memories.)*

## Branques i política de `main` net

> **`main` es manté sempre net:** MAI conté carpetes ni configuracions d'agents (`.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, `.entire/agent-guide.md`, `AGENTS.md`, `CLAUDE.md`). Totes aquestes configuracions viuen a la branca dedicada **`agents`**, i cada branca de feina s'organitza amb la seva configuració d'agents sense embrutar `main`.

- **`main`**: branca principal neta (README, `.gitignore`, `.entire/settings.json`, context mestre i `docs/`).
- **`agents`**: configuracions, hooks i skills multi-agent d'Entire (Claude Code, Codex, Antigravity, Cursor, Copilot CLI) + `AGENTS.md` / `CLAUDE.md`.
- **`rodi-neumatics`**: `backend/` Python + FastAPI + Tire AI (M1–M3, 57 tests `pytest`, Models A/C/D avaluats i CRNN Size/DOT).
- **`feat/frontend-ui`**: `frontend/` React 18 + TS + Vite (wizard 6 passos, Timamfaya placeholder, informes PDF, dades demo).
- **`feat/auth0-tigerdata`**: `auth0/` (RBAC + AI Agents CIBA), `database/` (TigerData / TimescaleDB + RLS), `server/` (Express TS), `web/` (Vite React + Three.js), `mobile/` (Expo RN).

Consulteu [`docs/SHARED_MEMORY.md`](./docs/SHARED_MEMORY.md) per veure exactament què està implementat, què està en entrenament i què falta integrar.
