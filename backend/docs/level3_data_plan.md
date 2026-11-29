# Nivell 3 — Dades necessàries per mesurar el dibuix en mm

Objectiu del repte: error mitjà ≤ 0,5 mm (punts complets) o ≤ 1 mm (parcial), mesurat
contra un profundímetre a tres zones (interior, central, exterior).

## Per què els datasets públics no n'hi ha prou

| Dataset | Què aporta | Què NO aporta |
|---|---|---|
| D — tire treads (segmentació) | On són els solcs longitudinals (màscares reals de solcs individuals, comprovat visualment) | Profunditat. Una màscara 2D no té mil·límetres. |
| C — tread depth (intervals) | Un classificador experimental d'intervals ("3-4 mm") | Mesures contínues. Anotacions inconsistents (un solc / tota la banda / tota la imatge). Mai s'ha de reportar com a MAE en mm. |
| E — good/bad | Classificació visual auxiliar | Res mesurable. |

Una foto RGB sola no té escala mètrica de profunditat. Les xarxes de "profunditat
monocular" donen profunditat relativa; convertir-la a mm sense calibratge seria inventar.

## Mètode proposat: triangulació amb línia làser (implementat a `ai/tires/tread_depth/laser_profile.py`)

1. Un làser de línia (vermell, ~5 €) incideix sobre la banda de rodolament amb un angle fix
   (p. ex. 45°) i travessa tots els solcs. El mòbil mira perpendicular, a distància fixa
   (suport imprès / plantilla).
2. Dins d'un solc, la línia es desplaça lateralment `d_px = k · profunditat_mm`.
3. `k` es calibra amb un **bloc de calibratge** amb esglaons coneguts (2, 4, 6, 8 mm, verificats
   amb el profundímetre), capturat amb el mateix suport. `fit_calibration()` rebutja el calibratge
   si el residu RMS supera 0,2 mm.
4. `measure_profile()` troba els solcs com a segments desplaçats respecte a la superfície i
   converteix el desplaçament a mm. Retorna `None` si la línia no és visible (>30 % columnes
   perdudes) o si les parets del solc l'oclouen.
5. Els solcs detectats s'assignen a interior/central/exterior amb `assign_zones()` (Model C o el
   mateix perfil làser). **El costat interior s'ha de saber pel protocol de captura**, no es pot
   deduir de la imatge.

Estat: nucli implementat i provat només amb imatges **sintètiques** (tests). La precisió real
**no s'ha mesurat** i no es pot afirmar fins tenir les dades següents.

## Dades a recollir a Rodi

Per a cada pneumàtic físic:

* `tire_physical_id` únic (etiqueta enganxada o DOT complet) — imprescindible per separar
  train/test per pneumàtic i no per foto.
* 3 lectures de profundímetre per zona (interior/central/exterior), al mateix punt marcat
  amb guix on apunta la línia làser. Guardem la mitjana i la desviació.
* Captures: 3–5 fotos amb línia làser per zona (mateix punt), + 1 foto sense làser, + foto del
  flanc (per vincular amb el Nivell 2).
* Metadades: model de mòbil, suport/rig, distància, angle làser, il·luminació, pneumàtic
  muntat/desmuntat, net/brut/moll.
* Bloc de calibratge capturat a l'inici de cada sessió i cada vegada que es mogui el suport.

Fitxer `data/rodi/depth_measurements.csv` (no es puja a cap repositori públic):

```csv
tire_physical_id,zone,gauge_mm_1,gauge_mm_2,gauge_mm_3,image,rig_id,session,notes
T0001,inner,5.1,5.2,5.1,data/rodi/T0001_inner_01.jpg,rig-A,2026-11-29-am,
```

Avaluació: `scripts/evaluate.py depth --csv data/rodi/depth_eval.csv`
(columnes `tire_id,zone,gt_mm,pred_mm`; `pred_mm` buit = rebutjat). Retorna MAE, % dins de
0,5 mm, % dins d'1 mm, per zona, nombre de pneumàtics i taxa de rebuig.

## Volum mínim recomanat

* Calibratge/validació del mètode geomètric: **≥ 30 pneumàtics físics** (≥ 90 zones) amb un
  rang de profunditats ampli (1,6–8 mm), separats 20/10 per pneumàtic per a afinar i test.
* Un model de regressió aprenentatge (si mai es vol) necessitaria centenars de pneumàtics; per
  això prioritzem el mètode geomètric, que no s'entrena sinó que es calibra.

## Regles a l'aplicació

* Si no hi ha mesura fiable → `inner_mm/center_mm/outer_mm = null`, `requires_review = true` i
  es demana nova captura o lectura manual (`POST /tires/tread/manual`).
* El classificador d'intervals només pot omplir `interval_estimate`, mai els camps `_mm`.
