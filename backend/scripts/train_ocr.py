#!/usr/bin/env python
"""Model B - OCR experiments and fine-tuning preparation.

Sub-commands
------------
chars           Train the per-character detector on Dataset B (sidewall_characters),
                once it is downloaded and prepared with prepare_datasets.py.
export-crops    One photo per physical tire from the leak-free split: unwrap every
                annotated region and save the strips plus a TSV pre-filled with
                the PaddleOCR baseline. People correct the TSV -> transcriptions.
paddle-config   Validate a corrected TSV, keep the detector's train/val split (test
                tires are never used) and
                write the PaddleOCR recognition fine-tuning config + command.

    python scripts/train_ocr.py export-crops --labels Size DOT Model
    python scripts/train_ocr.py paddle-config --tsv data/ocr_labels/labels.tsv
    python scripts/train_ocr.py chars --epochs 60
"""
from __future__ import annotations

import argparse
import csv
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
    """One image per physical tire (source group) from the leak-free split; strips are
    generated from the annotated regions, so detector errors do not leak into labels."""
    import cv2
    import numpy as np
    from ai.tires.datasets.yolo_io import parse_label_line, source_group
    from ai.tires.ocr_reader.paddle_reader import PaddleReader
    from ai.tires.preprocessing.image_ops import best_circle, ocr_variants
    import yaml

    root = Path(args.split_root)
    names = yaml.safe_load((root / "data.yaml").read_text())["names"]
    # provenance "group" = physical tire (photo bursts merged by pHash in prepare_datasets)
    tire_of = {r["file"]: r["group"] for r in csv.DictReader(open(root / "provenance.csv"))}
    reader = None if args.no_ocr else PaddleReader()
    out_img = OCR_DIR / "crops"
    out_img.mkdir(parents=True, exist_ok=True)
    tsv = OCR_DIR / "labels_todo.tsv"
    n = 0
    with open(tsv, "w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["crop", "split", "group", "source_image", "label", "ocr_baseline",
                    "ocr_score", "transcription"])
        for split in ("train", "val", "test"):
            seen = set()
            for p in sorted((root / split / "images").iterdir()):
                g = tire_of.get(p.name, source_group(p))
                if g in seen:
                    continue
                seen.add(g)
                img = cv2.imread(str(p))
                h, wd = img.shape[:2]
                lbl = root / split / "labels" / f"{p.stem}.txt"
                anns = [a for a, _ in map(parse_label_line, lbl.read_text().splitlines()) if a]
                boxes, polys = [], []
                for a in anns:
                    x1, y1, x2, y2 = a.bbox_xyxy()
                    boxes.append((names[a.cls], (x1 * wd, y1 * h, x2 * wd, y2 * h)))
                    polys.append(np.array([(x * wd, y * h) for x, y in zip(a.coords[0::2], a.coords[1::2])])
                                 if a.kind == "polygon" else None)
                # polygon points follow the text arcs: strong evidence for the centre
                pts = np.array([(x * wd, y * h) for a in anns if a.kind == "polygon"
                                for x, y in zip(a.coords[0::2], a.coords[1::2])])
                circle = best_circle(img, [b for _, b in boxes], pts if len(pts) else None)
                for i, (label, box) in enumerate(boxes):
                    if args.labels and label not in args.labels:
                        continue
                    variants = ocr_variants(img, box, circle, line_height=args.height,
                                            points=polys[i])
                    if not variants:
                        continue
                    _, strip = variants[0]
                    line = reader.recognize_line(strip) if reader else None
                    crop_name = f"{split}_{g}_{i}_{label}.png"
                    cv2.imwrite(str(out_img / crop_name), strip)
                    w.writerow([f"crops/{crop_name}", split, g, p.name, label,
                                line.text if line else "", f"{line.score:.3f}" if line else "", ""])
                    n += 1
    print(f"{n} strips -> {tsv}. Fill 'transcription' (empty = unreadable).")


def cmd_export_detector(args):
    """Re-export Size/DOT strips the way the pipeline sees them (detector boxes +
    pipeline circle), reusing transcriptions of the annotated export by (split, tire,
    label). Aligns the recognizer's training data with inference."""
    import cv2
    from ai.tires.pipeline import _estimate_circle
    from ai.tires.preprocessing.image_ops import ocr_variants
    from ai.tires.sidewall_detector.detector import SidewallDetector

    src = list(csv.DictReader(open(args.tsv), delimiter="\t"))
    keyed = {(r["split"], r["group"], r["label"]): r for r in src if r["transcription"].strip()}
    det = SidewallDetector()
    root = Path(args.split_root)
    out_dir = OCR_DIR / "crops_det"
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    for (split, group, label), r in keyed.items():
        img = cv2.imread(str(root / split / "images" / r["source_image"]))
        dets = [d for d in det.detect(img)]
        circle = _estimate_circle(img, dets)
        cands = [d for d in dets if d.label == label]
        if not cands:
            continue
        variants = ocr_variants(img, cands[0].box, circle)
        if not variants or not variants[0][0].startswith("unwrap"):
            continue
        name = f"det_{split}_{group}_{label}.png"
        cv2.imwrite(str(out_dir / name), variants[0][1])
        rows.append({**r, "crop": f"crops_det/{name}", "source": r.get("source", "") + "+detector"})
    out = OCR_DIR / "labels_detector.tsv"
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()), delimiter="\t")
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} detector strips (of {len(keyed)} transcribed) -> {out}")


def cmd_paddle_config(args):
    rows = list(csv.DictReader(open(args.tsv), delimiter="\t"))
    rows = [r for r in rows if r.get("transcription", "").strip()]
    if len(rows) < 50:
        print(f"WARNING: only {len(rows)} transcribed crops; fine-tuning needs hundreds")
    base = Path(args.tsv).parent
    # test tires are reserved for end-to-end evaluation and never used here
    for split in ("train", "val"):
        sel = [r for r in rows if r["split"] == split]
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
b = sub.add_parser("export-crops")
b.add_argument("--split-root", default=str(ROOT / "data/processed/sidewall_detection"))
b.add_argument("--labels", nargs="*", help="only these region labels (e.g. Size DOT Model)")
b.add_argument("--height", type=int, default=64)
b.add_argument("--no-ocr", action="store_true", help="skip the PaddleOCR pre-fill (faster)")
b.set_defaults(fn=cmd_export)
d = sub.add_parser("export-detector")
d.add_argument("--tsv", default=str(OCR_DIR / "labels_todo.tsv"))
d.add_argument("--split-root", default=str(ROOT / "data/processed/sidewall_detection"))
d.set_defaults(fn=cmd_export_detector)
c = sub.add_parser("paddle-config"); c.add_argument("--tsv", required=True); c.set_defaults(fn=cmd_paddle_config)
args = ap.parse_args()
args.fn(args)
