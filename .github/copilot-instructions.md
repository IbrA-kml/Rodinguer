# GitHub Copilot Instructions — Rodi Vision (HackEPS 2026)

Llegeix i segueix estrictament la memòria compartida del projecte abans de generar o modificar codi:

1. `RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md` — Context mestre del projecte.
2. `docs/SHARED_MEMORY.md` — Estat real verificat del repositori i branques.
3. `docs/CONTRACTS.md` — Esquemes JSON congelats, 22 identificadors `VehiclePart`, convenció `left/right` (punt de vista del conductor) i endpoints.
4. `docs/MODULAR_PLAN_4_DEVS.md` — Propietat de mòduls per a les 4 persones.

## Regles innegociables

- No inventis mètriques, mil·límetres, confidences ni resultats de tests: usa `null` + `requires_review: true` quan no hi hagi evidència.
- No commitegis ni enviïs dades privades de Rodi (`backend/data/private/`, `backend/data/rodi/`, `videos-360/`, matrícules, pesos privats).
- Els contractes JSON interns NO són el format oficial de correcció de Rodi; mantingues l'adaptador separat a `tools/correction/`.
- Marca sempre qualsevol dada simulada amb `is_simulated: true`.
- Respecta la configuració d'Entire (`.entire/`, `.github/hooks/entire.json`) i actualitza el Handoff Log a `docs/SHARED_MEMORY.md` en tancar una fita.
