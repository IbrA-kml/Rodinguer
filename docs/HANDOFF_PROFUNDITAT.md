# Relleu — Profunditat del dibuix (Nivell 3) · branca `profunditat-rodi`

Responsable a partir d'ara: **Jordi**. Data del relleu: 2026-11-28.
La resta de l'equip continua amb el flanc (Nivell 2), el frontend i l'informe, i no tocarà aquesta part.

## Com obtenir-ho tot

**Codi i models (GitHub):** `git fetch origin && git switch profunditat-rodi`. Els 4 models finals
(`backend/models/*.pt`, 35 MB, entrenats només amb dades públiques) ja són al repo. La branca ja inclou tot el backend
integrat: flanc, moneda, correcció manual del flanc (`POST /tires/sidewall/correct`), informe PDF,
`scripts/grade_cli.py` i CORS per al frontend.
Altres branques pujades: `feat/frontend-tires-api` (frontend connectat a l'API, amb el flux de la moneda)
i `feat/tires-correction-report` (ja integrada a `profunditat-rodi`).

**El que no és a git (datasets preparats, informes, tires d'OCR i versions intermèdies del CRNN):** un ZIP al Mac Mini,
servit només dins la xarxa Tailscale (sense Funnel, no és accessible des d'internet):

- URL: `https://mac-mini-de-marc.tail29a4b0.ts.net:9443/rodi-tires-20261128-1636.zip` (238 MB)
- Inclou un `LLEGEIX-ME.txt` i un *git bundle* de totes les branques, per si falla GitHub.
- Descomprimeix-lo i copia `backend/models` i `backend/data` damunt del `backend/` del repo.
- Cal tenir el **DNS de Tailscale (MagicDNS) activat**. Si no, el nom es resol a IPs públiques i no
  connecta. Sense MagicDNS:
  `curl -O --resolve mac-mini-de-marc.tail29a4b0.ts.net:9443:100.110.184.126 https://mac-mini-de-marc.tail29a4b0.ts.net:9443/rodi-tires-20261128-1636.zip`
- Alternativa per SSH: `scp mtorregrosadev@100.110.184.126:rodi/share/rodi-tires-20261128-1636.zip .`
- Si el Mac Mini no et surt a la teva xarxa Tailscale, el Marc te l'ha de compartir des de la consola
  de Tailscale (*Share*).

## Què demana Rodi (confirmat per ells)

- No hi haurà imatges de test. Es valora una **demo en directe amb els pneumàtics de l'estand**, la idea,
  l'originalitat i que sigui **fàcil per al mecànic** quan rep el vehicle.
- El repte original demana el dibuix en tres zones (interior, central, exterior) i diu que l'error s'ha
  de poder verificar amb profundímetre (≤ 0,5 mm punts complets, ≤ 1 mm parcials).
- La idea de la moneda d'1 € com a referència va sortir de Rodi.

## D'on partim

| Peça | On | Estat |
|---|---|---|
| Mesura amb moneda d'1 € | `backend/ai/tires/tread_depth/coin_gauge.py` | Funciona **només amb imatges sintètiques** (tests). **Mai provada amb fotos reals.** |
| Endpoint moneda | `POST /tires/tread/coin` a `backend/app/api/tires.py` | Fet. Imatge + `zone` + `tread_line_y` opcional → `CoinZoneResult` |
| Prova ràpida amb fotos | `backend/scripts/predict_tread_coin.py` | Fet. Desa la foto amb cercle, línia i mm dibuixats |
| Entrada manual del profundímetre | `POST /tires/tread/manual` | Fet |
| Contractes JSON | `backend/app/schemas/tire.py` (`TreadDepthResult`, `CoinZoneResult`) | Fets. El frontend ja els consumeix |
| Mètriques en mm | `backend/scripts/evaluate.py depth` + `backend/ai/tires/evaluation/metrics.py` | Fets: MAE, % ≤ 0,5 mm, % ≤ 1 mm, per zona |
| Segmentació de solcs (Model C) | `backend/ai/tires/tread_segmentation/` | Entrenat. Test: màscara mAP50 0,88. Diu **on** és el solc, no la profunditat |
| Classificador d'intervals (Model D) | `backend/ai/tires/tread_depth/interval_classifier.py` | Entrenat. Test: 65 % interval exacte, 87 % ±1. **Mai dona mm** |
| Triangulació làser | `backend/ai/tires/tread_depth/laser_profile.py` | Només sintètic. Alternativa si la moneda no funciona |
| Pla de dades | `backend/docs/level3_data_plan.md` | Escrit abans de la idea de la moneda |

Com funciona la moneda, en una línia: el diàmetre conegut (23,25 mm) dona l'escala; la part visible per
sobre de la goma dona la profunditat (`diàmetre − part visible`). Els detalls són al docstring de
`coin_gauge.py`.

## Què has d'aconseguir

1. Saber **quin error real** té la moneda respecte al profundímetre amb les rodes de l'estand
   (MAE i % ≤ 1 mm per zona), i reportar-lo amb `evaluate.py depth`.
2. Que la mesura funcioni **en directe** amb el mòbil per a les tres zones d'un pneumàtic, de manera
   robusta i amb missatges clars quan la foto no serveix.
3. Una demo que s'entengui: què mesurem, com, quin error tenim i quan no ens en refiem.
4. Coordinar amb qui faci el frontend (branca `feat/frontend-tires-api`) el flux del mecànic.

Com fer-ho ho decideixes tu.

## Què NO has de fer

- **No inventar mm.** Si la mesura no és fiable: `depth_mm = null` + avís + `requires_review`. És millor
  un "torna a fer la foto" que un número fals.
- **No convertir intervals en mm** (`"3-4 mm"` → `3.5`). El classificador d'intervals només pot omplir
  `interval_estimate`, mai `inner_mm` / `center_mm` / `outer_mm`.
- **No reportar l'error amb les mateixes fotos amb què ajustes els paràmetres.** Separa per pneumàtic:
  unes rodes per ajustar i unes altres per mesurar l'error. Si no, l'error que reportis serà optimista.
- **No donar com a bona cap xifra sense el profundímetre al costat.** La referència és el profundímetre
  (millor la mitjana de 3 lectures al mateix punt on hi ha la moneda).
- **No pujar fotos de l'estand ni de Rodi a git** ni a cap servei extern. Van a `backend/data/rodi/`,
  que ja és a `.gitignore`. Tampoc pesos entrenats amb fotos de Rodi o de l'estand.
- **No canviar els contractes JSON trencant el que ja hi ha.** El frontend els fa servir. Afegir camps,
  sí; canviar-ne el nom o treure'n, no, sense parlar-ho abans.
- **No tocar el flanc** (`parser/`, `pipeline.py`, `sidewall_detector/`, `ocr_reader/`, `preprocessing/`).
  Ho porta una altra persona i està en canvi constant.
- **No fer push a `rodi-neumatics`** (és protegida) **ni a `main`**. Treballa a `profunditat-rodi`.
- **No posar línies de co-autoria d'IA** (`Co-Authored-By`) als commits.
- Si fas servir el Mac Mini: **no toquis `~/.colima`**, el disc va just, i no hi entrenis res si hi ha
  un altre entrenament en marxa (`pgrep -fl "train_"`).

## A tenir en compte

- Supòsits del mètode actual: moneda **dreta, tocant el fons**, foto **de cara** a la moneda. Si la
  moneda no toca el fons o està inclinada, el resultat surt malament sense avisar.
- La línia de la goma es detecta com la vora inferior de la part brillant de la moneda. Un **fons
  clar** darrere de la moneda (terra blanc, mà) o reflexos poden enganyar el llindar. L'endpoint accepta
  `tread_line_y` perquè el mecànic la marqui tocant la foto.
- **No mesuris damunt dels testimonis de desgast (TWI)**, les petites barres de goma dins del solc.
- Llindars de la recomanació: **1,6 mm** és el mínim legal; **3 mm** és el recomanable per canviar.
- El classificador d'intervals i la segmentació s'han entrenat amb fotos públiques molt diferents de les
  de l'estand. No en suposis el rendiment amb les rodes reals.
- Si la moneda no arriba a una precisió acceptable, `laser_profile.py` és l'alternativa (triangulació
  amb un làser de línia), però també està provada només en sintètic.
- Quan tinguis resultats, afegeix una entrada a la secció 7 de `docs/SHARED_MEMORY.md`.
