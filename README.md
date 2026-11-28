# Rodi Vision — `rodi-view-eps` (HackEPS 2026)

Sistema d'inspecció digital assistida per IA per al repte **Rodi Motor Services — Rodi Vision (HackEPS 2026)**: lectura de pneumàtics (codi, OCR de flanc, experiment calibrat de dibuix), detecció de danys en vídeo 360°, Digital Twin 3D interactiu (**Timamfaya**), checklist de taller, informe PDF i script autònom de correcció JSON.

> **Privacitat obligatòria:** les dades privades facilitades per Rodi (fotos, vídeos 360°, informes de mostra i matrícules) **NO es poden pujar a Git ni enviar a serveis externs**. Comproveu sempre `.gitignore`.

## Equip

- [IbrA-kml](https://github.com/IbrA-kml)
- [mtorregrosadev](https://github.com/mtorregrosadev)
- [jportabellag](https://github.com/jportabellag)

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
