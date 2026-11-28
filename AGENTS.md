# AGENTS.md — Memòria compartida i instruccions per a agents (Rodi Vision · HackEPS 2026)

> Fitxer llegit automàticament per **Codex, Antigravity, Cursor, OpenCode** i altres agents. (Per a Claude Code, vegeu també [`CLAUDE.md`](./CLAUDE.md); per a Copilot, [`.github/copilot-instructions.md`](./.github/copilot-instructions.md).)

## 1. Lectura obligatòria abans de programar

Llegeix aquests fitxers en aquest ordre exacte i **inspecciona el repositori real** abans de crear carpetes o assumir que res està implementat:

1. [`RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md`](./RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md) — Context mestre de producte, repte, puntuació i prioritats.
2. [`docs/SHARED_MEMORY.md`](./docs/SHARED_MEMORY.md) — Estat REAL verificat de totes les branques (`main`, `rodi-neumatics`, `feat/auth0-tigerdata`), entrenaments en curs i conciliació arquitectònica.
3. [`docs/CONTRACTS.md`](./docs/CONTRACTS.md) — Contractes JSON congelats (`TireAnalysis`, `Damage`, 22 peces `VehiclePart`, convenció `left/right`, endpoints i adaptador oficial).
4. [`docs/MODULAR_PLAN_4_DEVS.md`](./docs/MODULAR_PLAN_4_DEVS.md) — Divisió de feina de les 4 persones, propietat de carpetes i fites P0/P1/P2.

## 2. Regles innegociables (Zero tolerància)

- **Etiquetatge rigorós:** distingeix sempre entre `[REQUISIT DEL REPTE]`, `[DECISIÓ DE L'EQUIP]`, `[IMPLEMENTAT/PROVAT]`, `[EN ENTRENAMENT]`, `[IMPLEMENTAT EN BRANCA NO INTEGRADA]`, `[HIPÒTESI]` i `[NO IMPLEMENTAT]`.
- **Zero invencions:** MAI inventis mètriques, precisions OCR, MAE en mm, danys, confidences ni acords amb Rodi. Si no hi ha evidència, retorna `null` + `requires_review: true` + `review_reasons`.
- **Nivell 3 (profunditat del dibuix):** un classificador d'intervals (`3-4 mm`) **MAI** s'ha de convertir en `inner_mm`/`center_mm`/`outer_mm`. Només omple `interval_estimate`.
- **Privacitat de Rodi:** MAI commitegis ni enviïs a APIs externes imatges, vídeos (`videos-360/`), PDFs de mostra, matrícules ni pesos entrenats sobre dades privades de Rodi. Les dades locals privades van exclusivament dins carpetes ignorades per Git (`backend/data/private/`, `backend/data/rodi/`).
- **Contracte oficial de Rodi:** els nostres JSON interns NO són el format oficial de correcció fins que Rodi el faciliti; usa sempre un adaptador configurable (`tools/correction/`).
- **Orientació `left/right`:** sempre des del punt de vista del **conductor assegut mirant endavant**. Les fitxes `.txt` i `.pdf` de `bea` i `sergi` tenen discrepàncies verificades: en dubte, `side: "unknown"` i `review_status: "needs_review"`.
- **Mocks explícits:** qualsevol dada de demostració ha de portar `"is_simulated": true` i un avís visible a la UI.
- **No destrueixis feina d'altres branques ni interrompis entrenaments:** abans de canviar de branca o tocar `backend/`, comprova si hi ha processos d'entrenament actius (`pgrep -fl "train_|queue.sh"`).

## 3. Flux amb Entire i Git

- **Regla de `main` net + branca `agents`:** **`main` MAI ha de contenir configuracions ni carpetes d'agents** (`.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.github/`, `.entire/agent-guide.md`, `AGENTS.md`, `CLAUDE.md`). Tota la configuració multi-agent viu a la branca dedicada **`agents`** i cada branca de funcionalitat s'organitza amb la seva pròpia configuració; abans de fer merge/PR a `main`, exclou sempre aquests fitxers d'agents.
- **Treball principal a GitHub:** `origin` apunta a `https://github.com/IbrA-kml/rodi-view-eps.git`. Cada push a GitHub se sincronitza automàticament amb el mirror d'Entire (`/gh/IbrA-kml/rodi-view-eps`).
- **Ús d'Entire CLI:** consulta sempre `entire agent-help` per a flags reals de la versió instal·lada. Comandes de lectura segures: `entire status`, `entire checkpoint list`, `entire search`, `entire recap`, `entire trail list`. No executis `entire login`/`enable`/`disable` sense petició explícita de l'usuari.
- **Actualitza la memòria compartida:** quan completis una fita, canviïs un contracte o obtinguis resultats reals de tests/avaluació, afegeix una entrada concisa al **Registre de Sessions / Handoff Log** de [`docs/SHARED_MEMORY.md`](./docs/SHARED_MEMORY.md).

## 4. Idioma i estil

- Idioma de treball del projecte i documentació: **català** (respectant el codi i comentaris existents en anglès/castellà on ja siguin coherents).
- Prioritat absoluta: **funcionament correcte abans que la perfecció** — lliurar una demo real integrable i el script de correcció offline (`grade_cli.py`) que funcionin de cap a cap abans que sobre-enginyerar o polir detalls secundaris.

<!-- entire-agent:begin -->
Read .entire/agent-guide.md for this repository's workflow, source inspection, and verification guidance.
@.entire/agent-guide.md
<!-- entire-agent:end -->
