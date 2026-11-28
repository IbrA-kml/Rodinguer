# RODI VISION — CONTEXT MESTRE DEL PROJECTE (HackEPS 2026)

> **Document de context per a Entire i qualsevol agent de desenvolupament (Codex / Claude Code / Copilot).**  
> **Idioma de treball:** català. **Data de consolidació:** 28 de novembre de 2026.  
> **Estat:** especificació i pla tècnic; **NO** és una afirmació que el programari estigui implementat o que els models estiguin entrenats.  
> **Objectiu:** que qualsevol desenvolupador o agent entengui el repte, les decisions preses, els mòduls, les dades disponibles, la integració i les prioritats sense haver de recuperar tota la conversa.

---

## 0. Instruccions per a l'agent que rep aquest fitxer

1. **Llegeix tot aquest document abans de començar a programar.** És context de producte, arquitectura i execució; no assumeixis que els fitxers o serveis descrits ja existeixen al repositori.
2. **Inspecciona el repositori real abans de crear estructura nova.** Adapta el pla a l'estat existent i evita destruir funcionalitats o duplicar carpetes.
3. Distingeix sempre entre **REQUISIT DEL REPTE**, **DECISIÓ DE L'EQUIP**, **PROPOSTA TÈCNICA**, **HIPÒTESI PENDENT DE VALIDACIÓ** i **IMPLEMENTAT/PROVAT**.
4. **No inventis mètriques, danys, profunditats en mil·límetres, acords amb Rodi, datasets locals ni resultats de tests.** Si no hi ha evidència, retorna `null`, `unknown`, `requires_review` o explica el bloqueig.
5. No publiquis ni enviïs el material privat de Rodi (imatges, vídeos, informes, matrícules i anotacions) a repositoris públics o serveis externs sense autorització expressa.
6. Entrega increments funcionals, testeables i integrables. **La demostració real és prioritària** davant de funcionalitats que només semblin espectaculars.
7. Tot el que fem ha de poder acabar en una app mòbil usable, una API i un **script de correcció d'imatges → JSON** que compleixi el contracte oficial quan Rodi el faciliti.
8. Si falta una dada crítica de l'especificació de Rodi (sobretot l'esquema JSON de correcció), crea un adaptador configurable i deixa el punt documentat; **no presentis el JSON intern com a format oficial**.
9. Documenta les decisions, ordres exactes d'execució, limitacions de cada model i resultats reals dels tests.
10. Treballem **quatre desenvolupadors** en paral·lel. Els contractes compartits (JSON, identificadors de peces, endpoints, estats) s'han de definir abans que els mòduls divergeixin.

---

## 1. Resum executiu i visió de producte

**Nom del projecte:** Rodi Vision.  
**Nom del subprojecte 3D:** **Timamfaya** (grafia escollida per l'equip).  
**Repte:** Rodi Motor Services — Rodi Vision, HackEPS2026 (10a edició).  
**Equip:** 4 estudiants/desenvolupadors.  
**Premi indicat:** 1.000 € per a l'equip guanyador del repte de Rodi.

**Problema real:** les inspeccions d'entrada de vehicles es fan en bona part manualment. El treballador ha de revisar pneumàtics, desgast i desperfectes; això consumeix temps i pot generar disputes a la recollida quan un client afirma que un dany no hi era abans.

**Solució:** una inspecció digital assistida per IA que:

1. Captura fotografies del flanc i dibuix dels **quatre pneumàtics**.
2. Interpreta el codi del pneumàtic (text i OCR automàtic).
3. Mesura o estima **amb mètode calibrat i validat** el dibuix interior/central/exterior.
4. Captura o importa un vídeo **360° al voltant del cotxe**.
5. Detecta desperfectes, els associa amb el fotograma i una peça/zona del vehicle.
6. Mostra les incidències sobre un **model 3D interactiu del vehicle (Timamfaya)**.
7. Guia el mecànic amb una checklist, mostra què falta inspeccionar i exigeix revisió humana en casos dubtosos.
8. Genera un **informe d'entrada** i, idealment, un d'**sortida** comparables, amb fotografies evidència i recomanacions.
9. Retorna dades estructurades perquè Rodi les pugui integrar al seu flux de taller.

**Proposta diferencial:** no crear tres demos separades, sinó **un sol flux integrat**: `càmera → anàlisi IA → evidència → localització 3D → validació humana → informe`. Timamfaya aporta valor visual, però ha d'estar alimentat per incidències reals, no per punts marcats manualment que es facin passar per resultats automàtics.

**Indicador d'experiència del repte:** menys de **3 minuts de dedicació per vehicle** (cal separar temps actiu del mecànic i temps de processament, i mesurar-los de veritat).

---

## 2. Font original del repte i aclariments de la presentació

### 2.1. Enunciat compartit per l'equip

> Actualment, moltes revisions d'entrada dels vehicles al taller es fan manualment. Rodi Motor Services proposa desenvolupar una aplicació capaç d'analitzar pneumàtics i detectar danys en vehicles mitjançant la càmera del mòbil. L'objectiu és facilitar la feina del recepcionista i proporcionar al client un informe clar sobre l'estat del seu vehicle, amb menys de 3 minuts de dedicació per vehicle.

### 2.2. Què es va explicar a l'àudio «International Office 10h23»

Transcripció consultada a MultiTarget, arxiu del **28/11/2026**. El fragment de Rodi es troba aproximadament entre **08:42 i 13:00**. La transcripció automàtica conté errors de reconeixement: els punts següents són una síntesi de les idees entenedores, no una transcripció literal completa.

- Les inspeccions actuals impliquen comprovacions manuals del pneumàtic, del desgast i dels possibles cops.
- Imaginen una inspecció a partir d'**unes fotografies i un vídeo 360°**, amb extracció automàtica d'informació i informe final.
- Volen que el sistema ajudi a recomanar si cal substituir pneumàtics.
- Van portar **pneumàtics i profundímetre** per fer proves de mesura del dibuix.
- Les fitxes d'entrada i sortida poden servir com a evidència per evitar conflictes sobre ratllades o cops preexistents.
- Donen llibertat tecnològica; s'accepten models d'IA, OCR, APIs i altres eines.
- Destaquen que **una funcionalitat ben acabada val més que cinc d'inacabades**; la demo funcional, la utilitat i la presentació tenen un pes important.

### 2.3. Puntuació: cinc nivells, 1.200 punts acumulables

| Nivell | Punts | Objectiu | Dificultat estimada |
|---|---:|---|---|
| **1 — Desxifra el codi** | 100 | Interpretar dades del pneumàtic a partir del text transcrit | Baixa |
| **2 — Llegeix el flanc** | 200 | Extreure dades d'una fotografia real del flanc | Mitjana |
| **3 — Quant dibuix queda?** | 300 | Mesurar profunditat del dibuix interior, central i exterior | **Molt alta** |
| **4 — Informe per al client** | 200 | Informe de l'estat dels quatre pneumàtics i recomanacions | Baixa-mitjana |
| **5 — La volta de 360°** | 400 | Detectar i localitzar danys de carrosseria | Alta |
| **TOTAL** | **1.200** | | |

Per al **nivell 3**, segons l'enunciat compartit: un **error mitjà fins a 0,5 mm** dona la puntuació completa i fins a **1 mm** pot donar puntuació parcial. No assumir el mètode exacte de còmput de l'error fins a veure la rúbrica/avaluador oficial.

**El 3 i el 5 sumen 700 punts:** cal fer experiments des del començament, però preservar un MVP sòlid dels nivells 1, 2 i 4.

### 2.4. Criteris d'avaluació

- **60%** — Nivells superats.
- **20%** — Utilitat real.
- **10%** — Qualitat tècnica.
- **10%** — Presentació.

### 2.5. Recursos i lliuraments oficials indicats

**Recursos:** fotografies reals de taller, pneumàtics i profundímetre, vídeos 360° amb anotacions, suport de l'equip digital de Rodi.

**Lliuraments:**

- Repositori amb `README`.
- Script de correcció que **rebi imatges i retorni un JSON per element**.
- Prototip funcional **accessible des del mòbil**.
- Demo de **5–10 minuts** més **3 minuts de preguntes**.

**Restricció:** les dades facilitades per Rodi **no es poden publicar ni reutilitzar fora de HackEPS**. Fer complir-ho a Git, serveis d'IA, datasets, desplegaments, captura de pantalla i documents compartits.

---

## 3. Abast funcional: mòduls del producte

### M0 — Core, contractes i coordinació

**Responsable principal suggerit:** persona D, definició conjunta amb A/B/C.

- Repositori, convencions, linter/formatter, tests, CI si el temps ho permet.
- Contracte JSON compartit, models Pydantic i identificadors d'incidències, inspeccions i peces.
- API de pujades de fitxers, llista d'inspeccions, resultats i generació d'informes.
- Estats (`pending`, `processing`, `needs_review`, `confirmed`, `rejected`, `failed`).
- Gestió de fitxers i metadades, versions de models, errors i traçabilitat.
- Integració incremental, sense dependència de models que encara no estiguin entrenats.
- Adaptador entre **JSON intern** i **JSON de correcció oficial**, encara pendent de conèixer.

### M1 — Tire Code Parser (nivell 1; 100 punts)

**Responsable suggerit:** persona C, Python.

- Entrada: cadena transcrita (p. ex. `205/55 R16 91V`).
- Sortida: amplada `205 mm`, perfil `55%`, construcció `R`, llanta `16"`, índex de càrrega `91`, símbol de velocitat `V`.
- Detectar variacions d'espais, minúscules/majúscules i formats vàlids sense inventar codis.
- Extensió opcional: marca, model, DOT, data de fabricació si es llegeixen amb prou evidència.
- **Parser determinista:** regex + taules/validacions; la IA no ha de substituir la verificació sintàctica.
- Tests de casos correctes, mal formats, incomplets i ambigües.

### M2 — Tire Sidewall AI / OCR (nivell 2; 200 punts)

**Responsable suggerit:** persona C, Python.

Pipeline:

`Foto flanc → preprocessament → detecció de regions (mida/marca/model/DOT) → retalls → OCR → parser M1 → camps + confiança + revisió`.

- Detector preentrenat ajustable (*fine-tuning*) amb dades de flanc.
- Baseline OCR amb **PaddleOCR**; opcionalment comparar amb reconeixement de caràcters individuals.
- Preprocessament OpenCV: orientació, contrast, llum, retall, transformacions moderades.
- Mostrar o preservar els **retalls d'evidència** dels camps reconeguts.
- No «autocorregir» silenciosament una mida que el model no ha llegit.
- Permetre que el mecànic editi o confirmi el resultat.
- Entrenament i inferència locals si és viable, sense enviar imatges privades a APIs externes.

### M3 — Tread Depth AI / Mesura del dibuix (nivell 3; 300 punts)

**Responsable suggerit:** persona C; ajuda puntual de B si apareix bloqueig greu.

**Objectiu:** tres mesures reals `inner_mm`, `center_mm`, `outer_mm` i error mitjà respecte a profundímetre dins dels límits del repte.

**Alerta física essencial:** ni una foto RGB qualsevol ni una xarxa monocular de profunditat relativa proporcionen per si soles **profunditat absoluta fiable en mm**. Una classificació visual per intervals (`0–2`, `2–3`, `3–4 mm`) tampoc equival a una mesura contínua amb MAE de 0,5 mm.

**Línies de prova, en aquest ordre:**

1. Segmentar la banda de rodament i, si les anotacions ho permeten, els solcs.
2. Dissenyar un **protocol de captura repetible**: distància, angle, il·luminació, referència geomètrica i identificació de la zona interior/central/exterior.
3. Experimentar amb **captures des de diversos angles, càmera calibrada o referència física** i reconstrucció/triangulació quan la geometria ho permeti.
4. Obtenir dades de referència amb **profundímetre real**, diverses lectures per zona i documentar-ne la variabilitat.
5. Només llavors provar regressió supervisada o combinació de visió + geometria.
6. Avaluar amb pneumàtics físics no vistos, no sols fotogrames diferents del mateix pneumàtic.
7. Si no es pot mesurar, retornar `null` + causa i oferir **captura guiada o lectura manual del profundímetre**. Aquesta última és una funcionalitat útil però **no s'ha de presentar com a compliment automàtic del nivell 3**.

**Mètriques:** MAE en mm; `% |error| ≤ 0,5 mm`; `% |error| ≤ 1 mm`; error per zona, pneumàtic i condicions de captura. Valorar també el percentatge d'abstenció del sistema quan una imatge és inadequada.

### M4 — 360 Damage AI (nivell 5; part d'IA)

**Responsable suggerit:** persona B, Python.

Pipeline:

`Vídeo 360° → FFmpeg/OpenCV (fotogrames) → detector de danys → classificació/segmentació → eliminació de duplicats → identificació de peça i costat → imatge/evidència → JSON`.

Tipus de dany inicials:

- `scratch` — ratllada/rascada.
- `scuff` — fregada/rozadura.
- `dent` — abonyegadura/deformació.
- `crack` — esquerda.
- `paint_damage` — pintura aixecada, degradada o desconchada.
- `missing_part` — peça absent (p. ex. tapacubos).
- `other` / `unknown` — incidència no segura.

**Requisits clau:**

- No confondre reflexos, pluja, aigua, pols, brutícia ni ombres amb danys.
- Si un mateix cop surt en 12 fotogrames, consolidar-lo en **una incidència** amb diverses evidències, no 12 incidències falses.
- Preservar `video_time_s`, fotograma, bounding box/màscara i `confidence` si està disponible.
- Diferenciar **predicció**, **dubte** i **confirmació humana**.
- Detectar zones no observades: el sistema pot demanar al mecànic «torna a gravar l'aleta esquerra».
- No assegurar localització esquerra/dreta sense un protocol d'orientació i validació (hi ha discrepàncies als documents de mostra).

**Models candidats, subjectes a prova i llicència:** detector especialitzat en danys de cotxe (eventual fine-tuning PyTorch/YOLO o equivalent), segmentació de carrosseria i SAM 2 per seguiment/segmentació si és viable. SAM 2 per si sol **no classifica automàticament ratllades**. Investigar dades públiques de danys com CarDD i fonts d'entrenament amb llicència apta.

### M5 — Timamfaya / Digital Twin 3D

**Responsable:** persona **A des del començament**; en integració final s'hi incorpora **D**, de manera que acaben **2 persones** en aquesta part.

**Objectiu:** mostrar un cotxe 3D girable amb els danys localitzats i els pneumàtics identificats; fer clic a qualsevol incidència per veure l'evidència i la checklist.

**Stack:** **TypeScript + React + Three.js + React Three Fiber**. Preparació del model `.glb` / `.gltf` amb **Blender** si cal.

**Abast realista:**

- Model 3D **genèric**, optimitzat per a mòbil, amb peces separades, identificadors semàntics i material seleccionable.
- Rotació, zoom, selecció i ressaltat de porta, capó, sostre, para-xocs, aletes, retrovisors, fars i rodes.
- Incidències alimentades per M4 a través d'un contracte JSON, no dibuixades fixament al codi.
- Pins/markers sobre peces; indicador de severitat/estat, sense donar a entendre una localització mil·limètricament exacta.
- Obrir imatges o fotogrames originals, timestamp i confirmació/rebuig.
- Opcional: vista comparada «entrada vs sortida» i ressaltat de diferències confirmades.

**Decisió estratègica:** **NO** intentar reconstruir exactament cada cotxe en 3D des dels cinc vídeos de prova. Un model semàntic que posiciona incidències en peces és més viable en una hackathon. El 3D visualitza resultats i no equival a una reconstrucció geomètrica precisa de cada desperfecte.

**Peces normalitzades inicials:**

`hood`, `roof`, `trunk`, `front_bumper`, `rear_bumper`, `front_left_door`, `front_right_door`, `rear_left_door`, `rear_right_door`, `front_left_fender`, `front_right_fender`, `rear_left_quarter`, `rear_right_quarter`, `left_mirror`, `right_mirror`, `front_left_wheel`, `front_right_wheel`, `rear_left_wheel`, `rear_right_wheel`, `left_headlight`, `right_headlight`, `other`.

**Convenció:** `left/right` sempre **des del punt de vista de qui està assegut dins del vehicle mirant cap endavant**, independentment de la càmera o de la vista actual del visor. Documentar conversions des de les anotacions originals.

### M6 — Rodi Inspect / PWA de recepció

**Responsable suggerit:** persona D, TypeScript + React.

**Objectiu:** app que el mecànic pugui obrir al mòbil amb un enllaç/QR i utilitzar com a checklist guiada, mentre els models funcionen en el backend.

Funcions:

1. Crear inspecció i identificar vehicle (amb camps editables; no assumir OCR de matrícula com a imprescindible).
2. Capturar/importar 4 flancs i 4 zones de rodament; associar cadascuna a la roda correcta.
3. Capturar o importar vídeo 360° i mostrar progrés de processament.
4. Veure inspecció 3D i incidències proposades; confirmar, rebutjar, editar i afegir observacions.
5. Revisar el checklist: pneumàtics, desperfectes, zones no vistes, mesures pendents.
6. Mostrar recomanacions justificades amb les mesures **realment disponibles**.
7. Generar i compartir/descarregar informe d'entrada/sortida.
8. Gestionar errors de càmera, xarxa i fitxers grans; conservar estat de la sessió.

**Tecnologies:** React, TypeScript, Vite, Tailwind CSS i, opcionalment, shadcn/ui. PWA per evitar el cost de construir dues apps natives. **Accés a càmera mòbil habitualment via HTTPS / entorn segur**, comprovar iOS Safari i Chrome Android. Si la captura contínua és inestable, oferir càrrega de fitxer com a fallback.

### M7 — Informe client / evidència d'entrada i sortida (nivell 4; 200 punts)

**Responsable suggerit:** persona D, backend Python + UI React.

**Requisit mínim:** informe dels **quatre pneumàtics**, mida i dades llegides, profunditats disponibles i recomanacions.

**Valor diferencial:** ampliar-lo amb inspecció de carrosseria:

- Identificació del vehicle i inspecció, tipus `entry` / `exit`, data i hora.
- Dades dels quatre pneumàtics, mètode de mesura i si han estat validades.
- Incidències agrupades per peça, tipus, severitat i estat (confirmada, dubtosa, rebutjada).
- Foto/captura d'evidència i localització en el 3D.
- Observacions del mecànic i recomanacions amb font/criteri.
- Espai de conformitat/observacions del client, **sense afirmar que hi ha signatura si no s'ha produït**.
- Opcional: comparador entre entrada i sortida, sense considerar «nou dany» una diferència visual no validada.

**Normativa:** per a certs vehicles, la profunditat mínima reglamentària del dibuix principal a Espanya és **1,6 mm**; cal verificar l'aplicabilitat de la categoria, la legislació vigent i distingir límit legal d'una recomanació preventiva. No fer diagnòstics de seguretat més precisos que les dades.

### M8 — Script de correcció, tests i benchmarking

**Responsabilitat compartida:** D (interfície + contractes), B/C (inferència), tots (QA).

- El jurat exigeix un **script que rep imatges i retorna un JSON per element**.
- Fer una CLI reproduïble, sense obligar el jurat a arrencar tot el frontend.
- Separar `predict_sidewall`, `predict_tread` i `predict_damage` i adaptar el format d'entrada oficial quan estigui disponible.
- El codi ha d'arrencar en entorn net amb `README`, dependències i checkpoints documentats.
- Incloure tests unitaris del parser, esquemes, errors, API, convertidors, classes i mapatges.
- Mètriques reals sobre dades no vistes; temps actiu del mecànic i temps de processament.
- Fer un assaig íntegre de la demo sense internet, si és possible, i tenir contingut de reserva.

---

## 4. Arquitectura tècnica decidida

### 4.1. Decisions principals

| Part | Stack | Motivació |
|---|---|---|
| App mòbil | **React + TypeScript + Vite (PWA)** | Una base web per Android/iOS, UI i 3D integrables ràpidament |
| UI | **Tailwind CSS**, opcional **shadcn/ui** | Velocitat i consistència |
| Timamfaya | **Three.js + React Three Fiber** | Model 3D web interactiu |
| Models 3D | **Blender + GLB/glTF** | Peces semàntiques optimitzades |
| Backend | **Python 3.11+ + FastAPI + Pydantic** | REST, fitxers, pipeline IA i schemas |
| OCR | **PaddleOCR** + OpenCV | Baseline + possible fine-tuning local |
| Entrenament | **PyTorch**, detector especialitzat | Pesos entrenables i avaluació |
| Vídeo | **FFmpeg + OpenCV** | Extracció/mostreig de fotogrames |
| Profunditat pneumàtics | OpenCV/calibratge + dades físiques + eventual model | Evitar mil·límetres inventats |
| BD prototip | **SQLite** | Simple, no crear infra innecessària |
| Imatges i vídeos | Sistema de fitxers local controlat | Traçabilitat i privacitat |
| PDF | Backend Python (solució a decidir) | Informe reproduïble |
| Tests | **pytest** backend, tests frontend opcionals | Control de regressions |
| Control versions | Git, branques per mòdul, PRs curtes | Quatre persones en paral·lel |

**Llenguatges principals:** només **TypeScript i Python**. Evitar repartir la hackathon entre Kotlin, Dart, C++ i altres si no hi ha necessitat demostrada.

**Alternatives descartades per al primer MVP:** Flutter i React Native aporten experiència mòbil però compliquen l'aprofitament ràpid del stack web 3D; Kotlin natiu limita l'accés multiplataforma. És una decisió de velocitat de prototip, no una afirmació general que siguin pitjors.

### 4.2. Diagrama de components

```mermaid
flowchart TD
    PHONE["PWA mòbil React/TypeScript"] --> API["FastAPI · inspeccions i fitxers"]
    PHONE --> THREE["Timamfaya · React Three Fiber"]
    API --> STORE["SQLite + imatges/vídeos locals"]
    API --> TIRE["Tire AI · parser/OCR/depth"]
    API --> BODY["360 Damage AI · vídeo/danys/peces"]
    API --> PDF["Informe PDF + JSON"]
    TIRE --> API
    BODY --> API
    API --> THREE
    API --> PHONE
```

### 4.3. Principis de disseny de l'API

- És convenient separar **pujada** de **processament** per no bloquejar una petició HTTP llarga.
- A cada foto/vídeo se li ha d'associar `inspection_id`, origen i la roda/recorregut si escau.
- Resultats parcials i estats explícits; el frontend no ha d'assumir que el model sempre retorna dades.
- El component 3D només depèn de l'**esquema de dades normalitzat**, mai dels detalls de PyTorch o del detector.
- Emmagatzemar la versió del model i el mètode de mesura per a auditoria.
- No incorporar dependència en serveis de núvol fins a assegurar que es poden utilitzar les dades de Rodi amb autorització.

**Endpoints suggerits (proposta; no estan implementats):**

```text
POST   /api/inspections
GET    /api/inspections/{id}
POST   /api/inspections/{id}/tires/{wheel}/sidewall
POST   /api/inspections/{id}/tires/{wheel}/tread
POST   /api/inspections/{id}/vehicle/video360
POST   /api/inspections/{id}/analyze
GET    /api/inspections/{id}/results
PATCH  /api/inspections/{id}/damages/{damage_id}
GET    /api/inspections/{id}/report.pdf
GET    /api/inspections/{id}/export.json
GET    /api/health
```

`wheel ∈ {front_left, front_right, rear_left, rear_right}`. Revisar necessitat de limitar mida dels fitxers i temps de processament.

### 4.4. JSON intern d'exemple (NO és l'oficial de Rodi)

```json
{
  "inspection_id": "demo-001",
  "vehicle": {"reference": "vehicle-001", "model": "Toyota Corolla"},
  "inspection_type": "entry",
  "status": "needs_review",
  "tires": [
    {
      "position": "front_left",
      "sidewall": {
        "raw_text": "205/55 R16 91V",
        "width_mm": 205,
        "aspect_ratio": 55,
        "construction": "R",
        "rim_inches": 16,
        "load_index": 91,
        "speed_rating": "V",
        "method": "ocr",
        "requires_review": true
      },
      "tread_depth": {
        "inner_mm": null,
        "center_mm": null,
        "outer_mm": null,
        "method": "not_measured",
        "requires_review": true
      }
    }
  ],
  "damages": [
    {
      "id": "damage-001",
      "type": "dent",
      "panel": "rear_bumper",
      "side": "right",
      "video_time_s": 24.0,
      "bbox_xyxy": null,
      "confidence": null,
      "review_status": "pending",
      "evidence_file_id": null
    }
  ]
}
```

**Valors de demostració:** tots els camps d'aquest JSON són **exemples de format**, NO resultats d'una inferència real. No transformar-los en diagnòstics confirmats.

---

## 5. Dades de carrosseria disponibles: ZIP dels cinc vídeos 360°

**Fitxer aportat a la conversa:** `hackeps-2026-videos-360.zip`.  
**Estructura real verificada:** carpeta `videos-360/` amb **5 MP4 + 5 TXT + 5 PDF**. El projecte pot no tenir el ZIP muntat: comprovar-ho abans d'utilitzar-lo.

| Cas | Fitxers | Vehicle segons fitxa | Per a què serveix |
|---|---|---|---|
| `angel` | `angel.mp4`, `.txt`, `.pdf` | Renault Clio V blau | Humitat, brutícia, ratllades subtils, risc de falsos positius |
| `bea` | `bea.mp4`, `.txt`, `.pdf` | Toyota C-HR gris | Reflexos, ombres, zones tapades i punts dubtosos |
| `elisenda` | `elisenda.mp4`, `.txt`, `.pdf` | Toyota Corolla Touring Sports blanc | Cop notable al para-xocs posterior i danys correlacionats |
| `jordi` | `jordi.mp4`, `.txt`, `.pdf` | Renault Mégane I blau | Pintura degradada, tapacubos absent, òptiques i diverses classes |
| `sergi` | `sergi.mp4`, `.txt`, `.pdf` | BMW X1 blanc | Ratllades/impactes petits, llum difícil i falsos positius |

### 5.1. Detalls verificats de les fitxes TXT

- **angel:** possibles fregades a la cantonada esquerra del para-xocs davanter (~0:10–0:13); punts clars incerts a la part posterior dreta (~0:25–0:27). Coche mullat/sortint d'un rentat; cal verificar amb superfície seca.
- **bea:** possibles marques a porta davantera, para-xocs davanter i porta posterior, però amb moltes hipòtesis relacionades amb reflexos i geometria del vehicle. **Cal validar orientació i si el dany és real.**
- **elisenda:** cop evident a cantonada posterior dreta (aprox. 0:21–0:27) amb deformació i possible peça desencajada; diversos punts poden correspondre **al mateix impacte**. També hi ha un possible dany de llanta al final.
- **jordi:** pintura de sostre degradada, falta de tapacubos davanter esquerre, fregades a aleta i porta, fars opacs, miralls descolorits; alguns punts del capó i tapa de combustible figuren com a dubtosos.
- **sergi:** ratllades i picotazos menors; alguns punts poden ser brutícia, llum o reflexos, i no estan tots confirmats.

### 5.2. ALERTA: discrepàncies entre `.txt` i `.pdf`

**Verificació feta directament sobre els fitxers:**

- A **`bea.txt`** s'indiquen, per exemple, **porta davantera dreta** i **para-xocs davanter esquerre**. A **`bea.pdf`** el resum indica **porta davantera esquerra** i **para-xocs davanter dret**. També divergeix el costat de la porta posterior.
- A **`sergi.txt`** la ratllada vertical s'assigna a **porta davantera dreta**; a **`sergi.pdf`** figura com a **porta davantera esquerra**. Hi ha altres diferències de costat i algunes d'agrupació entre documents.

**Conseqüència:** NO utilitzar indiscriminadament els TXT i els PDF com a `ground truth` coherent. Cal crear una taula d'**anotació adjudicada**, revisada visualment pel vídeo, amb `source`, `original_label`, `normalized_label`, `reviewed_by` i `status`. En cas de dubte, `side: unknown` i `requires_review: true`.

Els informes PDF són **referències de format i evidència**, no proves que les anotacions siguin infal·libles. Alguns informes diferencien `Confirmado` de `Pendiente de verificar`: conservar aquesta distinció.

### 5.3. Ús correcte del conjunt de prova

- Nombre reduït de vídeos; ideal per al **prototip i demo**, insuficient per entrenar des de zero un detector robust i afirmar generalització.
- Si s'entrena amb qualsevol fotograma d'un vehicle, no avaluar-lo com si fos un vehicle no vist.
- Separar per vehicle/vídeo o per sessions independents (mai split aleatori per fotograma del mateix vídeo).
- Evitar sobreajustar la demo a marques o timestamps coneguts i fingir que és detecció general.
- Si s'utilitzen models preentrenats o dades públiques, comprovar les llicències i el dret a processar les dades privades.
- No pujar vídeos, PDF ni matrícules a repositoris públics. Usar `.gitignore`, volum privat i, si cal, exemples sintètics per tests públics.

---

## 6. Dades de pneumàtics: datasets públics localitzats

**Fonts proposades:** Roboflow Universe. S'ha discutit descarregar els datasets com a ZIP per fer **entrenament local amb Python**, no prémer «Train a model» a la plataforma. Les quantitats i llicències llistades procedeixen de la informació vista durant la conversa; **l'agent ha de comprovar el contingut real dels ZIP, la versió, l'atribució i les condicions d'ús** abans d'entrenar o distribuir.

### 6.1. Dataset A — Detecció de regions del flanc

- **Nom:** Tyre Sidewall Text Detection v2.
- **URL:** <https://universe.roboflow.com/workspace-glnra/tyre-sidewall-text-detection-v2-9ojvj>
- **Versió comentada:** v3, <https://universe.roboflow.com/workspace-glnra/tyre-sidewall-text-detection-v2-9ojvj/dataset/3>
- **Tipus:** Object Detection.
- **Classes comunicades:** DOT, Brand, Model, Size.
- **Quantitat comunicada:** 494 imatges originals; versió preparada amb ~1.224 (inclou transformacions/augmentacions; **no són 1.224 originals independents**).
- **Format per descarregar:** YOLOv8.
- **Ús:** entrenar `SidewallRegionDetector`, no OCR complet per si mateix.

### 6.2. Dataset B — Caràcters del flanc

- **Nom:** TireSidewall OCR.
- **URL:** <https://universe.roboflow.com/tiresidewall/ocr-kvklv>
- **Versió comentada:** v1, <https://universe.roboflow.com/tiresidewall/ocr-kvklv/dataset/1>
- **Tipus:** detecció de caràcters individuals, no necessàriament transcripcions completes aptes directament per entrenar PaddleOCR.
- **Quantitat comunicada:** 247 imatges originals; versió preparada ~1.804, 24 classes de caràcters.
- **Format:** YOLOv8.
- **Ús:** comparar un reconeixedor de caràcters amb una baseline de PaddleOCR sobre retalls.
- **Estat segons l'última captura de l'usuari:** **encara no apareixia descarregat**; comprovar si ja s'ha incorporat al repositori.

### 6.3. Dataset C — Classes d'intervals de profunditat

- **Nom:** Tyre Tread Depth Dataset.
- **URL:** <https://universe.roboflow.com/tyre-ass/tyre_tread_depth_set-prx63>
- **Versió comentada:** v1, <https://universe.roboflow.com/tyre-ass/tyre_tread_depth_set-prx63/dataset/1>
- **Tipus:** classificació/detecció d'intervals de profunditat segons les anotacions de la versió.
- **Quantitat comunicada:** 175 imatges originals; versió preparada ~389.
- **Exemples de rangs:** `0–2 mm`, `2–3 mm`, `3–4 mm`.
- **Format exportat:** YOLOv8.
- **Ús:** prova experimental de classificació per bandes; **NO** prova de mesura contínua de `inner/center/outer` a 0,5 mm.

### 6.4. Dataset D — Dibuix / solcs del pneumàtic

- **Nom:** Tire Grooves / Tire Treads.
- **URL:** <https://universe.roboflow.com/tire-grooves/tire-treads>
- **Versió vista a la captura:** **v5**.
- **Quantitat comunicada:** ~103 originals (cal verificar els fitxers presents).
- **Ús desitjat:** segmentació del dibuix o identificació de zones del rodament.
- **Format recomanat a la conversa:** YOLOv8 Instance Segmentation, **però l'usuari mostra que ha baixat `yolov8.zip`**: inspeccionar les etiquetes, distingir detecció (`classe x_center y_center ample alt`) de segmentació (`classe x1 y1 x2 y2 ...`). **No assegurar que conté màscares fins a comprovar-ho.**

### 6.5. Dataset E — Opcional

- **Nom:** Tyres Tread Good/Bad.
- **URL:** <https://universe.roboflow.com/siddhants-workspace-q154k/tyres-tread-l2ydt>
- **Quantitat comunicada:** ~2.866 imatges originals.
- **Ús:** classificador visual `Good-Tyre` vs `Bad-Tyre`, útil com a extra però **no substitueix les profunditats en mm**.
- **Prioritat:** baixa; no imprescindible per al primer MVP.

### 6.6. Referència de recerca addicional (no dataset garantit)

- Projecte **Smart Tire**, <https://github.com/Padungkiet/Smart-tire-pdf>.
- A la conversa s'ha esmentat una experiència universitària amb imatges de flanc i profunditat i un MAE reportat d'uns 0,8 mm. **No assumir que el repositori ofereix dades, codi funcional o pesos descarregables sense comprovar-ho.** Fer-lo servir com a referència investigadora, no com a benchmark propi ni evidència de precisió del nostre sistema.

---

## 7. Estat actual de les descàrregues (última captura compartida)

A la captura del dispositiu apareixien els següents ZIP (**els arxius poden estar al dispositiu de l'usuari, NO necessàriament al repositori**):

```text
Tyre sidewall text detection v2.v3i.yolov8.zip
tyre_tread_depth_set.v1i.yolov8.zip
tire treads.v5i.yolov8.zip
tire treads.v5i.yolov8(1).zip
```

- El quart **sembla un duplicat**, però comparar contingut/hash abans d'eliminar-lo.
- No es veia el ZIP del **TireSidewall OCR** (Dataset B): **pendent de comprovar/baixar**.
- No s'ha demostrat que aquests ZIP hagin estat incorporats al repositori: **no afirmar que ja estan disponibles localment**.

### 7.1. Què ha de descarregar exactament l'equip

1. [Tyre Sidewall Text Detection v2 — v3](https://universe.roboflow.com/workspace-glnra/tyre-sidewall-text-detection-v2-9ojvj/dataset/3) → **YOLOv8**, descarregar ZIP.
2. [TireSidewall OCR — v1](https://universe.roboflow.com/tiresidewall/ocr-kvklv/dataset/1) → **YOLOv8**, descarregar ZIP (**probablement és l'únic que faltava segons la captura**).
3. [Tyre Tread Depth — v1](https://universe.roboflow.com/tyre-ass/tyre_tread_depth_set-prx63/dataset/1) → **YOLOv8**, descarregar ZIP.
4. [Tire Grooves / Tire Treads](https://universe.roboflow.com/tire-grooves/tire-treads) → comprovar que l'exportació inclou **màscares reals**; si hi ha una versió/exportació d'**Instance Segmentation**, preferir-la. Si el que tenim és només detecció, documentar-ho.
5. Dataset E **opcional**, no perdre temps si els quatre primers encara no estan integrats.

**Flux de Roboflow vist en la conversa:** `Download Dataset` → opció **Download dataset** (no `Train a model with this dataset`) → `Continue` → seleccionar el format → `Download as ZIP` o equivalent. No assumir un URL de ZIP permanent; pot requerir inici de sessió/exportació.

### 7.2. Ubicació recomanada al repositori

```text
backend/data/external/
  sidewall_detection/          # Dataset A, separat i descomprimit
  sidewall_characters/         # Dataset B
  tread_depth_classes/        # Dataset C
  tread_segmentation/          # Dataset D (o tread_detection si el ZIP no té màscares)
```

- **No fusionar les anotacions** perquè els objectius són diferents.
- Inspeccionar els `data.yaml`, `train/`, `valid/` o `val/`, `test/`, `images/`, `labels/` i classes reals.
- Validar imatges corruptes, classes, coordenades, màscares, duplicats i procedència.
- Generar **visualitzacions de mostres anotades** abans d'entrenar.
- Evitar filtració de dades augmentades al test; separar per pneumàtic/original quan hi hagi identificadors.
- Posar dades privades i ZIP en `.gitignore`; documentar com descarregar dades públiques sense redistribuir-les si la llicència no ho permet.

---

## 8. Pla d'entrenament real de Tire AI

### 8.1. Principi general

**Volem models entrenats/adaptats per l'equip**, no simplement un prompt a una API de visió. Comencem amb pesos preentrenats, mesurem una baseline i després fem fine-tuning. Tot resultat ha de ser reproducible: configuracions, llavors, splits, checkpoints, procedència i mètriques.

### 8.2. Model A — Detecció de regions del flanc

**Input:** foto de pneumàtic. **Output:** zones de `Size`, `Brand`, `Model`, `DOT` i confiança/boxes.

1. Carregar Dataset A i verificar que `data.yaml` i anotacions corresponen a les quatre classes esperades.
2. Baseline d'un detector preentrenat apropiat, en un entorn local/GPU si es disposa de recursos.
3. Entrenar detector amb augmentació moderada de llum, rotació i soroll, evitant alteracions que destrueixin el text.
4. Avaluar `precision`, `recall`, `mAP` per classe en test no filtrat.
5. Guardar checkpoints i imatges de casos fallits.

### 8.3. Model B — Lectura de text

1. Fer **baseline PaddleOCR preentrenat** sobre retalls del Model A.
2. Processar la sortida amb parser M1; mesurar **exactitud de codi complet**, de cada camp i taxa d'abstenció.
3. Dataset B: comprovar classes i boxes de caràcters; si són individuals, fer un prototip de lectura ordenada de caràcters per regió, validant rotacions i ordenació.
4. Fer fine-tuning d'un recognizer OCR només si es disposa de **transcripcions i retalls** en format adequat: no confondre anotacions de YOLO amb exemples de reconeixement de seqüències per PaddleOCR.
5. Comparar totes les alternatives amb les mateixes fotos no vistes. Escollir la que ofereix millor exactitud completa, no només bellesa de la demo.

### 8.4. Model C — Segmentació/detecció de rodament

1. Confirmar si el Dataset D té **polígons de segmentació** o només bounding boxes.
2. Entrenar el tipus de model que realment correspongui a les anotacions.
3. Visualitzar màscares/regions; comprovar que segmenten el que necessitem (banda, patró, solcs).
4. Aquesta sortida ajuda a orientar la captura i identificar zones, però **NO conté per si sola profunditat en mm**.

### 8.5. Model D — Classificador experimental de desgast

1. Inspeccionar Dataset C i interpretar les classes com a **intervals**, sense assignar arbitràriament al mig com si fossin mesures exactes.
2. Entrenar una baseline per interval; avaluar matriu de confusió i fiabilitat per condició de captura.
3. Aquest model només pot servir com a indicador aproximat o component auxiliar.
4. Obrir en paral·lel recollida de dades calibrades amb profundímetre i protocol de captura.

### 8.6. Mesura de profunditat absoluta: experiment controlat

**Dataset nou necessari** per cada pneumàtic físic:

```text
physical_tire_id
capture_session_id
image_files / frames
camera_metadata (si disponible)
calibration_reference / geometry
wheel_zone: inner / center / outer
measurement_mm (profundímetre)
measurement_repeat_id
annotator / measurement_operator
conditions: angle, light, distance, wetness, tire_model
```

**Protocol suggerit:** 10–20 pneumàtics diferents inicials per descobrir problemes i prototipar, diverses fotos per pneumàtic i múltiples mesures per zona. **Això no és suficient per afirmar generalització**: ampliar si cal i avaluar amb nous pneumàtics físics. Provar diverses configuracions de captura controlada, idealment amb referència dimensional i registre d'errors.

**No donar resultats en mm si la captura no permet inferència fiable**; demanar foto millor, profundímetre o revisar manualment.

### 8.7. Mètriques i proteccions d'avaluació

- OCR: exactitud del codi complet; per camp; CER/WER si hi ha transcripcions de text; fracassos per il·luminació.
- Detector: precision/recall/mAP per classe; boxes sobre exemples de test.
- Segmentació: IoU/Dice si hi ha màscares correctes.
- Depth: MAE (mm), `% ≤ 0,5 mm`, `% ≤ 1 mm`, error per zona i taxa d'abstenció.
- Split per **pneumàtic/vehicle/captura original**, no per imatge augmentada aleatòriament.
- `random_seed`, versions, config, checkpoints, registre dels errors.
- Zero afirmacions del tipus «99% d'encert» o «error 0,3 mm» fins a tenir mesures sobre test separat i reproduïble.

---

## 9. Pla de detecció IA de carrosseria i control de falsos positius

### 9.1. Baseline inicial ràpida

1. Seleccionar fotogrames significatius amb FFmpeg/OpenCV; no cal analitzar cada frame si és redundant.
2. Provar detector/model especialitzat preentrenat en danys de vehicle o un pipeline de visió local capaç de segmentar regions candidates.
3. Afegir classificació de dany i identificació de peça (`panel`) amb revisió humana.
4. Agrupar duplicats temporals/espacials i retornar evidències.
5. Afegir comprovació de cobertura: parts no visibles o tapades pel vídeo.

### 9.2. Casos de qualitat que cal demostrar

- `elisenda`: cop posterior evident → ha de mostrar **evidència real** i posició coherent al 3D.
- `bea`: reflexos i formes de carrosseria → mostrar capacitat d'abstenir-se, no inventar cops.
- `angel`: aigua/brutícia → `pending_review` quan calgui.
- `jordi`: tipus diversos de desperfecte, inclosa peça absent → model ha de discriminar classes, no tot és ratllada.
- `sergi`: ratllades fines amb llum difícil → mostrar limitacions i confirmació manual.

### 9.3. Sortida de cada incidència

- `damage_id`, `inspection_id`.
- `type` (categoria normalitzada).
- `panel`, `side` (o `unknown`).
- `video_time_s`.
- `bbox` o `mask` si existeix.
- `evidence_file_id`.
- `confidence` si el model la calcula (no inventar-la).
- `review_status`.
- `model_version`.
- Possibles múltiples fotogrames vinculats a un sol dany.

### 9.4. Recomanació de producte

El mecànic no ha de veure una IA que «decideix sola» que hi ha un cop. Ha de veure una llista de comprovacions útils:

- «Revisa la cantonada posterior dreta del para-xocs».
- «Mira la captura del segon 24».
- «Confirma si el dany existia a l'entrada».
- «Marca revisat / descarta / afegeix observació».

La utilitat pràctica i l'evidència pesen més que un indicador de confiança espectacular però sense validar.

---

## 10. Divisió exacta de feina entre quatre persones

| Persona / rol | Lidera | Llenguatge | Entregable independent |
|---|---|---|---|
| **A — Timamfaya** | M5 | TypeScript / Three.js | Model GLB semàntic, visor 3D, selecció de peces, marcadors, API de props |
| **B — Damage AI** | M4 | Python | Pipeline vídeo, detector, consolidació de danys, JSON de localització, mètriques |
| **C — Tire AI** | M1 + M2 + M3 | Python | Parser, OCR, datasets, entrenament i experiments de profunditat |
| **D — App + integració** | M0 + M6 + M7 + M8 | TypeScript / Python | PWA, FastAPI, persistència, checklist, informes, script de correcció |

**Condició explícita de l'equip:** **Timamfaya pot començar amb 1 persona i acabar amb 2**. El pla és: A comença de seguida i D hi ajuda durant la integració perquè els resultats de B/C es reflecteixin bé en el 3D. No dedicar dues persones al model 3D des del principi si el backend i la IA encara no funcionen.

**Risc de càrrega:** C té tres nivells; protegir temps de parser + OCR, i passar profunditat a experiment controlat. D porta molts elements; la clau és un backend senzill i integrar aviat, no crear infraestructura sofisticada.

### 10.1. Contractes mínims per evitar bloquejos

**Abans de separar branques:**

1. Definir `Inspection`, `TireResult`, `Damage`, `Evidence`, `VehiclePart` i estats.
2. Congelar identificadors de peces/rodes i convenció esquerra-dreta.
3. Definir com A rebrà les incidències de B (`props`/API) i com C registrarà pneumàtics.
4. Preparar **dades d'exemple explícitament simulades** per integrar sense models disponibles.
5. Crear tests del contracte perquè un canvi d'un equip no trenqui els altres.

### 10.2. Flux de Git suggerit

- `main` estable; `dev` d'integració opcional si la gestió de l'equip ho justifica.
- `feature/timamfaya`, `feature/damage-ai`, `feature/tire-ai`, `feature/inspection-app`.
- PRs petites, revisió ràpida, integració freqüent.
- No commitejar `data/private/`, pesos grans privats o vídeos de Rodi.
- Documentar la instal·lació, GPU/CPU i com aconseguir els datasets públics.

---

## 11. Pla temporal de hackathon i ordre de treball

Els percentatges són **proposta de repartiment del temps total**; no pressuposen quantes hores queden.

### Fase 1 — Primer 15%: contractes + experiments crítics

- D: estructura mínima, FastAPI, schema, pujada d'imatge/vídeo i PWA shell.
- A: escena 3D i peces amb noms semàntics.
- B: obrir cinc vídeos, fotogrames, revisar labels i provar baseline de detecció.
- C: importar ZIP, inspeccionar annotations, parser i OCR base; començar disseny de captura calibrada.
- Tots: acordar JSON, costat del vehicle i integració.

**Fita:** `API` retorna una inspecció simulada vàlida i Timamfaya pot marcar una peça a partir del JSON.

### Fase 2 — Següent 35%: desenvolupament paral·lel

- A: visor 3D funcional i panell d'evidències.
- B: detecció de danys en un vídeo, filtratge i localització inicial.
- C: parser robust, baseline OCR i pipeline entrenable; primers experiments de tread.
- D: PWA mòbil, captura, checklist, PDF bàsic, endpoints.

**Fita:** flux vertical mínim **vídeo → incidència → 3D → confirmació → informe**; si algun model falla, mostrar clarament si les dades són simulades.

### Fase 3 — Següent 30%: integració (A + D junts en Timamfaya)

- A+D connecten visor 3D amb resultats reals i UI de confirmació.
- B integra motor danys i agrupació temporal amb API.
- C integra OCR, 4 rodes, resultats parcials i experiment de profunditat.
- Tots executen un recorregut complet i corregeixen incompatibilitats.

**Fita:** app real que corre amb dades de prova, sense enganxar JSON manualment entre passos.

### Fase 4 — Últim 20%: congelar + provar + preparar demo

- Congelar noves funcionalitats amb prou marge.
- Validar instal·lació neta, model paths, script de correcció i contracte JSON.
- Comprovar a mòbil real, HTTPS, càmera, mida d'arxius i errors de connexió.
- Mesurar temps real d'ús i, per separat, latència de processament.
- Revisar llicències i no incloure dades privades al repositori.
- Practicar demo cronometrada i preparar fallback transparent.

**Fita:** 5–10 minuts de demo fiable i 3 minuts de preguntes sobre mètode, precisió, aplicabilitat i limitacions.

---

## 12. Demo final orientada a guanyar

### 12.1. Història del producte davant del jurat

**Narrativa:** «Quan un cotxe entra al taller, Rodi necessita saber quins pneumàtics porta, si estan gastats i quins desperfectes tenia abans de començar. Nosaltres convertim fotos i un vídeo curt en una fitxa auditables, revisable i visual.»

**Ordre proposat (7 minuts dins de la franja de 5–10):**

1. **Problema real** (30–45 s): temps manual + desacords amb clients.
2. **Captura al mòbil** (1 min): inspecció i importació/càmera d'un vídeo/foto.
3. **IA** (1–2 min): detecció de dany en `elisenda.mp4` amb timestamp i evidència; OCR d'un pneumàtic real si hi ha foto de test.
4. **Timamfaya** (1 min): girar el cotxe, clicar el para-xocs, veure la foto i confirmar.
5. **Check i informe** (1–1,5 min): 4 rodes, incidències i PDF d'entrada; mostrar comparació d'entrada/sortida si és funcional.
6. **Rigor i diferencial** (1 min): `bea.mp4` per falsos positius, tests reals, script JSON i temps d'ús mesurats.

### 12.2. Elements que ens poden diferenciar

- **Evidència clicable** de cada detecció: fotograma, timestamp, regió.
- **Control de falsos positius** i estats de revisió.
- **Cobertura de la inspecció:** detecta zones que no s'han vist prou.
- **Digital Twin 3D útil**, no decoratiu.
- **Entrada vs sortida**, idea expressament relacionada amb el problema de Rodi.
- **Mètriques reals**, no promeses.
- **Menys de 3 minuts actius** si es demostra amb una prova cronometrada.
- **Script de correcció autònom**.

### 12.3. Exemple de cronograma UX (HIPÒTESI, no cronometratge real)

- Identificació vehicle: 10 s.
- Captura exterior 360°: 35 s.
- Fotografies de pneumàtics: 55 s.
- Mesures i validacions: 45 s.
- Revisió i informe: 20 s.
- **Total hipotètic:** 2 min 45 s.

Aquests temps són un **objectiu de disseny**, no un resultat mesurat. El temps de processament pot solapar-se amb altres captures però no s'ha de fingir instantani.

### 12.4. Priorització si falta temps

1. **Obligatori:** repo net + README + app mòbil funcional + CLI JSON + parser M1 + OCR M2 + informe M7.
2. **Alta prioritat:** IA de 360° amb evidència i Timamfaya integrat, encara que la cobertura de tipologies sigui limitada.
3. **Experiment crític:** profunditat M3; començar aviat però **no permetre que consumeixi tot el temps** si la precisió de 0,5 mm no és viable.
4. **Extres:** comparador sofisticat, signatures digitals, gràfics, reconeixement automàtic de model de cotxe o inferències de seguretat avançades.

---

## 13. Estructura recomanada de monorepositori

Aquesta estructura és **una proposta**. Adaptar-la al repositori existent i no crear directoris artificials sense necessitat.

```text
rodi-vision/
├── README.md
├── RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md
├── .gitignore
├── frontend/
│   ├── package.json
│   ├── src/
│   │   ├── app/
│   │   ├── pages/
│   │   ├── components/
│   │   │   ├── CameraCapture/
│   │   │   ├── InspectionChecklist/
│   │   │   ├── TirePanel/
│   │   │   └── Timamfaya/
│   │   ├── types/
│   │   ├── api/
│   │   └── assets/models/car.glb
│   └── public/
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py
│   │   ├── api/
│   │   ├── schemas/
│   │   ├── services/
│   │   └── storage/
│   ├── ai/
│   │   ├── tires/
│   │   │   ├── parser/
│   │   │   ├── preprocessing/
│   │   │   ├── sidewall_detector/
│   │   │   ├── ocr_reader/
│   │   │   ├── tread_segmentation/
│   │   │   ├── tread_depth/
│   │   │   ├── training/
│   │   │   └── evaluation/
│   │   └── damages/
│   │       ├── preprocessing/
│   │       ├── detection/
│   │       ├── tracking/
│   │       └── evaluation/
│   ├── scripts/
│   │   ├── inspect_datasets.py
│   │   ├── prepare_datasets.py
│   │   ├── train_sidewall.py
│   │   ├── train_ocr.py
│   │   ├── train_tread_segmentation.py
│   │   ├── train_depth.py
│   │   ├── evaluate_models.py
│   │   ├── predict_tire.py
│   │   └── grade_cli.py
│   ├── tests/
│   ├── configs/
│   ├── checkpoints/             # no pujar pesos privats accidentalment
│   └── data/
│       ├── external/            # datasets públics descarregats separadament
│       │   ├── sidewall_detection/
│       │   ├── sidewall_characters/
│       │   ├── tread_depth_classes/
│       │   └── tread_segmentation/
│       ├── private/             # vídeos i fotos Rodi, gitignore obligatori
│       └── derived/             # imatges processades: gestionar privacitat
├── docs/
│   ├── architecture.md
│   ├── data_dictionary.md
│   ├── annotation_guidelines.md
│   ├── experiments.md
│   └── demo_script.md
└── tools/
    └── correction/             # adaptador al format oficial quan arribi
```

**`.gitignore` mínim suggerit:** `backend/data/private/`, `backend/data/derived/`, fitxers ZIP privats, `.env`, `node_modules/`, `.venv/`, `__pycache__/`, vídeos originals, checkpoints que incloguin dades privades o siguin massa grans. Les dades públiques també es poden mantenir fora de Git per mida i llicència.

---

## 14. Definició de «fet» per mòdul

### M1 Parser
- Tests per codi normal, variants i errors; JSON validat.
- No inventa camps no detectats.

### M2 OCR
- Pot rebre una foto nova i generar dades; mostra regions/transcripció i errors.
- Baseline mesurada i, si es fa fine-tuning, comparativa documentada.

### M3 Profunditat
- Mètode explicat i provat contra profundímetre, amb MAE real. Si no arriba al llindar, el resultat queda **experimental** i no es ven com a mesura fiable.

### M4 Damage AI
- Almenys un cas amb dany real i evidència automatitzada; mecanisme de revisió; consolidació de duplicats i anotació de zones incertes.

### M5 Timamfaya
- Carrega `.glb` sense errors en mòbil i rep incidències per JSON; selecciona la peça correcta i mostra evidència.

### M6 PWA
- Flux navegable des de mòbil amb captura o pujada, estats i validacions; no és només una maqueta.

### M7 Informe
- Quatre rodes + observacions + dades reals/sense dades distingides; es pot descarregar i lligar a una inspecció.

### M8 Correcció
- CLI arrenca en entorn net; accepta les entrades acordades, retorna **un JSON vàlid per element** i documenta l'adaptació pendent al format oficial.

### Producte final
- Demo completa reproduïble, documentació clara, dades privades protegides, limitacions exposades, instal·lació i tests verificats.

---

## 15. Backlog inicial suggerit (prioritat per a l'agent)

### P0 — Fer ara

- [ ] Analitzar estat real del repositori i inventariar fitxers.
- [ ] Acordar schemas i identificadors de peces/rodes.
- [ ] Definir contracte `TireResult` i `DamageResult`.
- [ ] Crear esquelet PWA + FastAPI + SQLite + pujada fitxers.
- [ ] Timamfaya: model 3D i marcadors alimentats per JSON.
- [ ] Tire: parser + tests, baseline PaddleOCR, inspecció dels ZIP YOLO.
- [ ] Damage: pipeline de fotogrames, provar 1 cas, evidència i mapatge inicial.
- [ ] Script CLI d'inferència JSON mínim.

### P1 — Després d'un primer flux vertical

- [ ] Entrenament/reentrenament Sidewall Detector amb A.
- [ ] Importació Dataset B i comparativa OCR de caràcters.
- [ ] Models/experiment de rodament, protocol de calibratge.
- [ ] Reconciliació de fitxes TXT/PDF contradictores.
- [ ] UI de revisió humana i checklist de cobertura.
- [ ] PDF de quatre pneumàtics + carrosseria.
- [ ] A+D: integració final Timamfaya amb backend real.

### P2 — Si hi ha marge

- [ ] Comparació entrada/sortida amb alineament d'evidències.
- [ ] UI de missatges explicatius de per què s'ha detectat un dany.
- [ ] Reentrenar detectors amb exemples de Rodi **només si està autoritzat**, etiquetes correctes i volum adequat.
- [ ] Gestió multiinspecció amb persistència completa.
- [ ] Exportació avançada, dashboard de qualitat i mesurament de temps reals.

---

## 16. Riscos i preguntes pendents (no s'han de dissimular)

| Risc / incògnita | Impacte | Mitigació |
|---|---|---|
| Esquema oficial JSON de correcció encara no disponible en aquesta conversa | Pot afectar lliurament | Models interns + adaptador, revisar documents de Rodi |
| Profunditat monocular sense escala i sense mesures GT | Nivell 3 difícil/impossible de validar | Protocol de captura calibrat + profundímetre, fallback honest |
| Pocs vídeos 360° | Sobreajust i falsos positius | Models preentrenats, tests per vehicle, revisió humana |
| TXT i PDF amb esquerra/dreta contradictoris | Pins 3D erronis i labels sorollosos | Adjudicar anotacions, `unknown` i convenció de costat |
| El ZIP `tire treads.v5i.yolov8.zip` podria no ser segmentació | Entrenament incompatible | Inspeccionar format real abans d'escollir model |
| `TireSidewall OCR` no apareixia descarregat | Falta part del dataset | Descarregar B si cal, baseline PaddleOCR mentrestant |
| Llicència d'alguns models/datasets | Risc per ús futur | Revisar llicències i atribució; llicència Ultralytics si escau |
| Vídeo gran / processament lent / xarxa mòbil | Objectiu <3 minuts | Mostreig de frames, cues simples, paral·lelització i mesura |
| Rodi prohibeix publicar dades privades | Restricció de dades | Gitignore, entorn autoritzat, no serveis cloud sense permís |
| Tres nivells de pneumàtics assignats a una persona | Coll d'ampolla | Prioritzar parser + OCR; depth experimental i suport de B |
| D molta feina frontend/backend/PDF | Coll d'ampolla | API i UI mínims, integrar aviat i ajudar A al final |
| Model genèric 3D no coincideix exactament amb cada vehicle | Localització aproximada | Peces semàntiques i evidència real, no prometre reconstrucció exacta |
| Falsos positius d'IA presentats com a danys confirmats | Desconfiança del jurat i del client | `pending_review`, anàlisi de falsos positius, control humà |

**Preguntes útils a Rodi si hi ha oportunitat:** esquema oficial de puntuació/JSON, format i condicions de les imatges de test, si accepten mesures calibrades/múltiples fotos per al nivell 3, identificadors de peces, com es valora l'error i criteris d'ús de dades/serveis externs.

---

## 17. Guies d'ús d'aquest document amb Entire / agents

### 17.1. Prompt d'arrencada curt (per enganxar a l'agent)

> Llegeix `RODI_VISION_CONTEXT_ENTIRE_HACKEPS2026.md` sencer. Estem desenvolupant Rodi Vision per HackEPS 2026 amb React/TypeScript, FastAPI/Python, IA de pneumàtics i detecció de danys, Timamfaya 3D, checklist i PDF. Som 4 persones en paral·lel i prioritzem la demo i el script de correcció. Primer inspecciona el repositori existent, identifica què està implementat i què no, proposa el mínim pla P0 i comença per contractes/schema i un flux vertical executable. No inventis resultats, dades ni precisions, i no publiquis els fitxers privats de Rodi.

### 17.2. Prompt especialitzat — Persona A / Timamfaya

> Implementa M5 sobre React + TypeScript + React Three Fiber. Primer crea visor 3D mòbil amb GLB genèric, peces semàntiques, selecció i `Damage[]` via props/schema compartit. Prioritza evidència clicable, costat correcte i rendiment. No reconstrueixis cotxes des de vídeo ni dibuixis marcadors estàtics fingint deteccions. Al final integra't amb la persona D.

### 17.3. Prompt especialitzat — Persona B / Danys 360°

> Implementa M4 en Python. Revisa vídeos/TXT/PDF, detecta les discrepàncies de costat i no pressuposis ground truth. Extreu fotogrames amb FFmpeg/OpenCV, prova un detector de danys, consolida duplicats, genera evidència i `Damage[]` amb `video_time_s`, `panel`, `side`, `review_status`. Comença per `elisenda`, valida falsos positius amb `bea` i `angel`, documenta mètriques reals.

### 17.4. Prompt especialitzat — Persona C / Pneumàtics

> Implementa M1–M3 en Python: parser testejat; detector de regions del flanc entrenable sobre Dataset A; OCR baseline PaddleOCR i comparativa amb Dataset B; inspecció del Dataset C i Dataset D abans d'escollir arquitectura; experiment de profunditat calibrada amb mesures de profundímetre, sense inventar mm. Cerca els ZIP exactes a `backend/data/external/`, informa dels que falten, genera mostra d'etiquetes i crea scripts reproduïbles d'entrenament/inferència/avaluació. Primera fita: foto nova → mida del pneumàtic → JSON.

### 17.5. Prompt especialitzat — Persona D / App i integració

> Implementa M0/M6/M7/M8: PWA mòbil React+TypeScript, FastAPI, pujada de 4 pneumàtics i vídeo 360°, estats de processament, checklist, resultats parcials, confirmació humana i PDF. Defineix schemas normals i CLI JSON. Integració ràpida amb A/B/C i al final ajuda A a Timamfaya. No bloquegis la UI esperant models encara no preparats; usa mocks **explícitament marcats com a simulats** només durant desenvolupament.

### 17.6. Prompt final d'acceptació

> Executa els tests i explica què funciona realment amb imatges/vídeos nous, què està simulat i què falta. Revisa script de correcció, JSON, instal·lació, dades privades, dataset splits, resultats de profunditat en mm i demo a mòbil. Prioritza corregir errors visibles abans d'afegir extres. Escriu limitacions explícites i un README executable des de zero.

---

## 18. Enllaços de referència i documentació tècnica

**Datasets:**

- <https://universe.roboflow.com/workspace-glnra/tyre-sidewall-text-detection-v2-9ojvj>
- <https://universe.roboflow.com/tiresidewall/ocr-kvklv>
- <https://universe.roboflow.com/tyre-ass/tyre_tread_depth_set-prx63>
- <https://universe.roboflow.com/tire-grooves/tire-treads>
- <https://universe.roboflow.com/siddhants-workspace-q154k/tyres-tread-l2ydt>

**Documentació i eines:**

- PaddleOCR: <https://www.paddleocr.ai/>
- OpenCV / calibratge: <https://docs.opencv.org/4.x/d9/d0c/group__calib3d.html>
- FastAPI: <https://fastapi.tiangolo.com/>
- React Three Fiber: <https://r3f.docs.pmnd.rs/>
- Three.js: <https://threejs.org/>
- SAM 2 (referència de segmentació): <https://github.com/facebookresearch/sam2>
- CarDD (referència danys): <https://cardd-ustc.github.io/>
- Smart Tire (referència a verificar): <https://github.com/Padungkiet/Smart-tire-pdf>

**Important:** un enllaç aquí no implica que el dataset/model ja estigui descarregat, sigui compatible amb la nostra arquitectura o tingui una llicència apta per a qualsevol ús. Inspeccionar i verificar.

---

## 19. Decisió final de producte i regla per guanyar

**Visió:** Rodi Vision és una **eina d'inspecció útil i defensable** que pot operar un mecànic, no una demo de punts vermells ni un xat que inventa diagnòstics.

**Tres peces clau connectades:**

1. **Rodi AI** — imatges/vídeos, OCR, mesures calibrades, danys, evidències.
2. **Timamfaya** — cotxe 3D que situa les incidències i ajuda a entendre l'estat del vehicle.
3. **Rodi Inspect** — experiència mòbil, checklist, verificació, informe i traçabilitat.

**Cinc nivells coberts per M1–M8**, amb la precisió del nivell 3 com a repte experimental principal. **Tots els mòduls estan definits però cap no es declara completat fins a executar-lo i provar-lo.**

**Regla final:** si cal escollir entre un altre efecte visual i **una detecció demostrablement correcta, una lectura de pneumàtic fiable o un informe que funciona**, escollir el resultat verificable. El 3D ha de fer destacar la solució, però són els resultats reals, la utilitat al taller i la demo integrada els que la poden fer guanyar.
