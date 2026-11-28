# CLAUDE.md — Guia de memòria compartida per a Claude Code (Rodi Vision · HackEPS 2026)

Abans d'editar cap fitxer o proposar arquitectura, llegeix en aquest ordre:

1. [`RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`](./RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md) — Context mestre del repte i decisions de producte.
2. [`docs/SHARED_MEMORY.md`](./docs/SHARED_MEMORY.md) — Estat REAL verificat de totes les branques (`main`, `rodi-neumatics`, `feat/auth0-tigerdata`), models en entrenament i conciliació arquitectònica.
3. [`docs/CONTRACTS.md`](./docs/CONTRACTS.md) — Contractes JSON congelats (`TireAnalysis`, `Damage`, 22 `VehiclePart`, `left/right` des del conductor, endpoints).
4. [`docs/MODULAR_PLAN_4_DEVS.md`](./docs/MODULAR_PLAN_4_DEVS.md) — Repartiment modular per a les 4 persones (Persona A Timamfaya, B Damage AI, C Tire AI, D App/Integració/PDF/CLI).

## Regles crítiques (resum de `AGENTS.md`)

- **Funcionament correcte abans que perfecció:** prioritza sempre un flux end-to-end funcional, estable i demostrable abans que polir detalls o sobre-enginyerar.
- **No assumeixis res implementat ni entrenat:** inspecciona el repo real i distingeix sempre `[IMPLEMENTAT/PROVAT]`, `[EN ENTRENAMENT]`, `[IMPLEMENTAT EN BRANCA NO INTEGRADA]` i `[NO IMPLEMENTAT]`.
- **Zero invencions:** si falta evidència, retorna `null` + `requires_review: true`. MAI converteixis intervals de profunditat (`3-4 mm`) en `inner_mm`/`center_mm`/`outer_mm`.
- **Privacitat de Rodi:** MAI pugis dades privades de Rodi (`backend/data/private/`, `backend/data/rodi/`, `videos-360/`, matrícules, PDFs de mostra) a Git ni a APIs externes sense autorització.
- **Regla de `main` net + branca `agents`:** **`main` MAI ha de contenir `.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, `.entire/agent-guide.md`, `AGENTS.md` ni `CLAUDE.md`.** Tot el setup d'agents viu a la branca **`agents`** i a cada branca de feina (mai pujar-lo a `main`).
- **Entire:** aquest repo té Entire habilitat (`.entire/settings.json` + `.claude/settings.json` + skills `.claude/skills/entire/`). Consulta `entire agent-help` per inspeccionar checkpoints/sessions; cada push a GitHub se sincronitza amb `/gh/IbrA-kml/rodi-view-eps`.
- **Protecció d'entrenaments actius:** comprova `pgrep -fl "train_|queue.sh"` abans de fer `git checkout` o modificar fitxers a `backend/`.
- **Handoff obligatori:** en acabar una fita o mesurar mètriques reals, actualitza la Secció 7 de [`docs/SHARED_MEMORY.md`](./docs/SHARED_MEMORY.md).

<!-- entire-agent:begin -->
Read .entire/agent-guide.md for this repository's workflow, source inspection, and verification guidance.
@.entire/agent-guide.md
<!-- entire-agent:end -->
