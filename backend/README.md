# Rodi Vision — Tire AI (HackEPS 2026)

Mòdul d'IA de pneumàtics: lectura del flanc (Nivells 1–2) i línia de mesura del dibuix (Nivell 3).

```
ai/tires/
  parser/              Nivell 1: parser determinista (regex + taules ETRTO/DOT)
  datasets/            validació, informes, duplicats, splits sense filtracions, previews
  preprocessing/       CLAHE, desenrotllament polar del text corbat del flanc
  sidewall_detector/   Model A: YOLO11 (Brand/DOT/Model/Size)
  ocr_reader/          Model B: PaddleOCR PP-OCRv5 + reconstrucció per caràcters
  tread_segmentation/  Model C: YOLO11-seg de solcs + zones interior/central/exterior
  tread_depth/         Model D: classificador d'intervals (experimental) + triangulació làser
  evaluation/          mètriques (flanc, intervals, MAE en mm — separades)
  pipeline.py          foto -> regions -> preprocés -> OCR -> parser -> JSON
app/                   FastAPI (/tires/parse, /tires/sidewall, /tires/tread/manual)
scripts/               prepare / train_* / evaluate / predict
configs/               hiperparàmetres de cada model
docs/level3_data_plan.md   dades necessàries per al Nivell 3
```

## Instal·lació

Python 3.11 (Paddle i torch encara no tenen wheels per a 3.14).

```bash
cd backend
uv venv --python 3.11 .venv
# CPU / Apple Silicon:
uv pip install --python .venv torch torchvision
# NVIDIA: uv pip install --python .venv torch torchvision --index-url https://download.pytorch.org/whl/cu124
uv pip install --python .venv -r requirements.txt
source .venv/bin/activate
pytest
```

PaddlePaddle 3.3 en CPU falla amb oneDNN; el codi ja crea els models amb `enable_mkldnn=False`.

## Dades

Els ZIP YOLOv8 de Roboflow Universe (CC BY 4.0) **no es pugen al repo**. Descarrega'ls i:

```bash
python scripts/prepare_datasets.py --zips-dir ~/Downloads
```

Això els descomprimeix a `data/external/<dataset>/` (els ZIP duplicats byte a byte es descarten
per SHA-256), valida etiquetes, genera `data/reports/*.md|json` i imatges amb les anotacions,
i crea splits sense filtracions a `data/processed/<dataset>/` (agrupant còpies augmentades
de la mateixa foto i quasi-duplicats pHash; validació/test amb una sola còpia per grup) amb
`provenance.csv` (origen i llicència de cada fitxer).

| Carpeta | Dataset | Ús |
|---|---|---|
| `sidewall_detection` | Tyre Sidewall Text Detection v2 (v3) | Model A |
| `sidewall_characters` | TireSidewall OCR | Model B (experiment, quan es descarregui) |
| `tread_depth_classes` | Tyre Tread Depth | Model D (intervals, NO mm) |
| `tread_segmentation` | tire treads (v5) | Model C |

Les dades privades de Rodi van a `data/rodi/` (ignorat per git). **No pujar-les enlloc.**

## Entrenament

`device: auto` tria CUDA → MPS (Apple Silicon) → CPU.

```bash
python scripts/train_sidewall.py                 # Model A -> models/sidewall_detector.pt
python scripts/train_segmentation.py             # Model C -> models/tread_segmentation.pt
python scripts/train_depth.py                    # Model D -> models/tread_depth_interval.pt
python scripts/train_ocr.py chars                # Model B experiment (Dataset B)
python scripts/train_ocr.py export-crops --images <dir>   # tires per transcriure
python scripts/train_ocr.py paddle-config --tsv data/ocr_labels/labels.tsv  # fine-tuning PaddleOCR
# smoke test: --epochs 1 --fraction 0.1
```

## Inferència i API

```bash
python scripts/predict_tire.py foto.jpg --tire-id front_left
python scripts/predict_tire.py data/rodi/*.jpg --out-dir data/predictions --vis
uvicorn app.main:app --reload
curl -F image=@foto.jpg -F tire_id=front_left localhost:8000/tires/sidewall
curl -F text="225/45ZR17 94W XL" localhost:8000/tires/parse
```

Tots els camps poden ser `null`; `requires_review` + `review_reasons` diuen per què.

## Avaluació

```bash
python scripts/evaluate.py detector              # mAP/P/R per classe al test
python scripts/evaluate.py segmentation
python scripts/evaluate.py interval              # top-1 / ±1 interval (NO mm)
python scripts/evaluate.py gt-template --images data/rodi/sidewall --out data/rodi/sidewall_gt.csv
python scripts/evaluate.py sidewall --gt data/rodi/sidewall_gt.csv   # codi complet, per atribut, rebuig
python scripts/evaluate.py depth --csv data/rodi/depth_eval.csv      # MAE, ≤0,5 mm, ≤1 mm, per zona
```

## Limitacions conegudes

- Dataset A: fotos de 512 px de pneumàtic sencer, gairebé tot Continental → biaix de marca i
  text molt petit. Cal validar amb fotos reals de Rodi (`evaluate.py sidewall`).
- El Dataset A no té transcripcions: el fine-tuning de PaddleOCR necessita tires transcrites
  (`train_ocr.py export-crops`).
- El Nivell 3 no dona mm sense captura calibrada: vegeu `docs/level3_data_plan.md`.

## Atribució

Datasets de Roboflow Universe sota CC BY 4.0: workspace-glnra/tyre-sidewall-text-detection-v2,
tiresidewall/ocr-kvklv, tyre-ass/tyre_tread_depth_set, tire-grooves/tire-treads.
Ultralytics YOLO és AGPL-3.0; PaddleOCR és Apache-2.0.
