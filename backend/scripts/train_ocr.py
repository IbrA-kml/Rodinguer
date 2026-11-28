#!/usr/bin/env python
"""Model B - OCR experiments and fine-tuning preparation.

Sub-commands
------------
chars           Train the per-character detector on Dataset B (sidewall_characters),
                once it is downloaded and prepared with prepare_datasets.py.
export-crops    Run Model A on photos, unwrap every region and save the strips
                plus a TSV pre-filled with the PaddleOCR baseline reading. A
                person corrects the TSV -> real transcriptions.
paddle-config   Validate a corrected TSV, split it train/val *by tire photo* and
                write the PaddleOCR recognition fine-tuning config + command.

    python scripts/train_ocr.py export-crops --images data/external/sidewall_detection/test/images
    python scripts/train_ocr.py paddle-config --tsv data/ocr_labels/labels.tsv
    python scripts/train_ocr.py chars --epochs 60
"""
from __future__ import annotations

import argparse
import csv
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ROOT = Path(__file__).resolve().parents[1]
OCR_DIR = ROOT / "data" / "ocr_labels"


def cmd_chars(args):
    from ai.tires.training.yolo_train import load_config, train_from_config
    data = ROOT / "data" / "processed" / "sidewall_characters" / "data.yaml"
    if not data.exists():
        sys.exit("Dataset B not prepared. Download the YOLOv8 ZIP from "
                 "https://universe.roboflow.com/tiresidewall/ocr-kvklv/dataset/1 and run "
                 "scripts/prepare_datasets.py --zips-dir <folder>")
    over = {k: v for k, v in {"epochs": args.epochs, "device": args.device}.items() if v}
    print("weights ->", train_from_config(load_config(ROOT / "configs/sidewall_characters.yaml"), over))


def cmd_export(args):
    import cv2
    from ai.tires.ocr_reader.paddle_reader import PaddleReader
    from ai.tires.pipeline import _estimate_circle
    from ai.tires.preprocessing.image_ops import ocr_variants
    from ai.tires.sidewall_detector.detector import SidewallDetector

    det = SidewallDetector(args.weights) if args.weights else SidewallDetector()
    reader = PaddleReader()
    out_img = OCR_DIR / "crops"
    out_img.mkdir(parents=True, exist_ok=True)
    tsv = OCR_DIR / "labels_todo.tsv"
    paths = sorted(p for p in Path(args.images).iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    with open(tsv, "w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["crop", "source_image", "label", "ocr_baseline", "ocr_score", "transcription"])
        for p in paths[: args.limit]:
            img = cv2.imread(str(p))
            dets = det.detect(img)
            circle = _estimate_circle(img, dets)
            for i, d in enumerate(dets):
                variants = ocr_variants(img, d.box, circle)
                if not variants:
                    continue
                name, strip = variants[0]
                line = reader.recognize_line(strip)
                crop_name = f"{p.stem}_{i}_{d.label}.png"
                cv2.imwrite(str(out_img / crop_name), strip)
                w.writerow([f"crops/{crop_name}", p.name, d.label, line.text, f"{line.score:.3f}", ""])
    print(f"wrote {tsv} - fill the 'transcription' column (leave empty = unreadable)")


def cmd_paddle_config(args):
    rows = list(csv.DictReader(open(args.tsv), delimiter="\t"))
    rows = [r for r in rows if r.get("transcription", "").strip()]
    if len(rows) < 50:
        print(f"WARNING: only {len(rows)} transcribed crops; fine-tuning needs hundreds")
    groups = sorted({r["source_image"].split("_jpg")[0] for r in rows})
    random.Random(42).shuffle(groups)
    val_groups = set(groups[: max(1, len(groups) // 6)])
    base = Path(args.tsv).parent
    for split in ("train", "val"):
        sel = [r for r in rows if (r["source_image"].split("_jpg")[0] in val_groups) == (split == "val")]
        with open(base / f"rec_gt_{split}.txt", "w") as f:
            for r in sel:
                f.write(f"{r['crop']}\t{r['transcription'].strip()}\n")
        print(f"{split}: {len(sel)} crops")
    chars = sorted({c for r in rows for c in r["transcription"].strip()})
    (base / "dict.txt").write_text("\n".join(chars) + "\n")
    cfg = base / "en_PP-OCRv5_mobile_rec_tires.yml"
    cfg.write_text(f"""# Fine-tuning of en_PP-OCRv5_mobile_rec on tire sidewall strips.
# Use with the PaddleOCR repo:  git clone https://github.com/PaddlePaddle/PaddleOCR
# Start from configs/rec/PP-OCRv5/en_PP-OCRv5_mobile_rec.yml and override:
Global:
  pretrained_model: ./pretrain/en_PP-OCRv5_mobile_rec_pretrained.pdparams
  save_model_dir: ./output/tires_rec
  character_dict_path: ppocr/utils/dict/en_dict.txt   # keep the base dict (superset of {''.join(chars)!r})
  epoch_num: 50
  eval_batch_step: [0, 200]
Optimizer:
  lr:
    learning_rate: 0.0002
Train:
  dataset:
    data_dir: {base.resolve()}
    label_file_list: [{(base / 'rec_gt_train.txt').resolve()}]
  loader:
    batch_size_per_card: 64
Eval:
  dataset:
    data_dir: {base.resolve()}
    label_file_list: [{(base / 'rec_gt_val.txt').resolve()}]
""")
    print(f"""config: {cfg}
Train (GPU recommended), inside the PaddleOCR repo:
  python tools/train.py -c configs/rec/PP-OCRv5/en_PP-OCRv5_mobile_rec.yml \\
     -o $(python - <<'E'
import yaml;c=yaml.safe_load(open('{cfg}'));print(' '.join(f'{{a}}.{{b}}={{v}}' for a,s in c.items() for b,v in (s.items() if isinstance(s,dict) else [])))
E
)
Export:  python tools/export_model.py -c <same> -o Global.pretrained_model=./output/tires_rec/best_accuracy
Use:     PaddleReader(rec_model_dir='<exported dir>')""")


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
sub = ap.add_subparsers(dest="cmd", required=True)
a = sub.add_parser("chars"); a.add_argument("--epochs", type=int); a.add_argument("--device"); a.set_defaults(fn=cmd_chars)
b = sub.add_parser("export-crops"); b.add_argument("--images", required=True); b.add_argument("--weights")
b.add_argument("--limit", type=int, default=10**9); b.set_defaults(fn=cmd_export)
c = sub.add_parser("paddle-config"); c.add_argument("--tsv", required=True); c.set_defaults(fn=cmd_paddle_config)
args = ap.parse_args()
args.fn(args)
