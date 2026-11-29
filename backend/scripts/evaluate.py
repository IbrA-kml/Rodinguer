#!/usr/bin/env python
"""Evaluation commands. Reports are written to data/reports/eval/.

detector       mAP/precision/recall of Model A on the held-out test split.
segmentation   mask mAP of Model C on its test split.
interval       Model D classification metrics on test crops (NOT mm).
crnn           Size/DOT strip recognizer on transcribed real strips (exact + size fields).
gt-template    Create a CSV to transcribe ground truth for sidewall photos.
sidewall       End-to-end reading accuracy vs a ground-truth CSV.
depth          Depth MAE / within 0.5 mm / within 1 mm vs gauge readings CSV.

    python scripts/evaluate.py detector
    python scripts/evaluate.py gt-template --images data/rodi/sidewall --out data/rodi/sidewall_gt.csv
    python scripts/evaluate.py sidewall --gt data/rodi/sidewall_gt.csv
    python scripts/evaluate.py depth --csv data/rodi/depth_eval.csv
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ROOT = Path(__file__).resolve().parents[1]
EVAL_DIR = ROOT / "data" / "reports" / "eval"


def _save(name: str, obj: dict) -> None:
    EVAL_DIR.mkdir(parents=True, exist_ok=True)
    p = EVAL_DIR / f"{name}.json"
    p.write_text(json.dumps(obj, indent=2, default=str))
    print(json.dumps(obj, indent=2, default=str))
    print(f"-> {p}")


def _yolo_val(weights: Path, data: Path, split: str, imgsz: int, task_key: str) -> dict:
    from ultralytics import YOLO
    m = YOLO(str(weights))
    r = m.val(data=str(data), split=split, imgsz=imgsz, device="cpu", plots=True,
              project=str(ROOT / "runs"), name=f"eval_{task_key}", exist_ok=True, verbose=False)
    out = {"weights": str(weights), "split": split, "images_dir": str(data),
           "metrics": {k: float(v) for k, v in r.results_dict.items()}}
    try:
        names = r.names
        out["per_class"] = {}
        for k, i in enumerate(r.box.ap_class_index):
            pr, rcl, a50, a = r.box.class_result(k)
            out["per_class"][names[int(i)]] = {"precision": float(pr), "recall": float(rcl),
                                               "mAP50": float(a50), "mAP50_95": float(a)}
    except Exception:  # noqa: BLE001 - metric layout differs between tasks/versions
        pass
    return out


def cmd_detector(a):
    _save("sidewall_detector", _yolo_val(Path(a.weights), ROOT / "data/processed/sidewall_detection/data.yaml",
                                         a.split, 512, "sidewall"))


def cmd_segmentation(a):
    _save("tread_segmentation", _yolo_val(Path(a.weights), ROOT / "data/processed/tread_segmentation/data.yaml",
                                          a.split, 640, "segmentation"))


def cmd_interval(a):
    from ai.tires.evaluation.metrics import interval_metrics
    from ai.tires.tread_depth.interval_classifier import DepthIntervalClassifier
    import cv2
    clf = DepthIntervalClassifier(a.weights, min_confidence=a.min_conf)
    root = ROOT / "data/processed/tread_depth_crops" / a.split
    y_true, y_pred = [], []
    for cdir in sorted(root.iterdir()):
        for p in sorted(cdir.glob("*.jpg")):
            pr = clf.predict(cv2.imread(str(p)))
            y_true.append(cdir.name.replace("_", "-").replace("mm", " mm"))
            y_pred.append(pr["label"] if pr else None)
    _save("tread_depth_interval", interval_metrics(y_true, y_pred))


def cmd_crnn(a):
    """Size/DOT strip recognition on transcribed real strips of one split."""
    import cv2
    from ai.tires.ocr_reader.crnn import CRNNReader, normalize_label
    from ai.tires.parser.tire_code import parse_tire_text
    reader = CRNNReader(a.weights)
    tsv = Path(a.tsv)
    rows = [r for r in csv.DictReader(open(tsv), delimiter="\t")
            if r["split"] == a.split and r["label"] in ("Size", "DOT") and r["transcription"].strip()]
    exact = size_ok = size_n = 0
    details = []
    for r in rows:
        img = cv2.imread(str(tsv.parent / r["crop"]))
        # same rule as the pipeline: prefer the orientation that parses as a size
        cands = [reader.recognize_line(v) for v in (img, cv2.rotate(img, cv2.ROTATE_180))]
        best = max(cands, key=lambda l: (parse_tire_text(l.text).has_size, l.score))
        gt = normalize_label(r["transcription"])
        ok = best.text.replace(" ", "") == gt.replace(" ", "")
        exact += ok
        if r["label"] == "Size":
            g, p = parse_tire_text(gt), parse_tire_text(best.text)
            size_n += 1
            size_ok += int(p.has_size and (p.width_mm, p.aspect_ratio, p.rim_inches) ==
                           (g.width_mm, g.aspect_ratio, g.rim_inches))
        details.append({"crop": r["crop"], "gt": gt, "pred": best.text, "score": round(best.score, 3)})
    _save(f"crnn_{a.split}", {
        "weights": a.weights, "split": a.split, "n": len(rows),
        "exact_match": exact / len(rows) if rows else None,
        "size_width_aspect_rim_accuracy": size_ok / size_n if size_n else None,
        "note": "transcriptions with source=claude_visual were read from the strips by Claude; verify",
        "details": details})


def cmd_gt_template(a):
    imgs = sorted(p for p in Path(a.images).iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    with open(a.out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["image", "tire_physical_id", "width_mm", "aspect_ratio", "construction",
                    "rim_inches", "load_index", "speed_rating", "brand", "dot_date", "notes"])
        for p in imgs:
            w.writerow([str(p), "", "", "", "", "", "", "", "", "", ""])
    print(f"{len(imgs)} rows -> {a.out}. Fill it reading the physical tire, not the photo.")


def cmd_sidewall(a):
    import cv2
    from ai.tires.evaluation.metrics import sidewall_metrics
    from ai.tires.pipeline import SidewallPipeline
    pipe = SidewallPipeline.default(a.weights)
    rows, details = [], []
    for g in csv.DictReader(open(a.gt)):
        img = cv2.imread(g["image"])
        if img is None:
            continue
        res = pipe.analyze(img)
        s = res.sidewall
        pred = {"width_mm": s.width_mm, "aspect_ratio": s.aspect_ratio, "rim_inches": s.rim_inches,
                "load_index": s.load_index, "speed_rating": s.speed_rating,
                "construction": s.construction, "brand": s.brand,
                "dot_date": s.dot.date_code if s.dot else None}
        rejected = s.width_mm is None or s.confidence < a.reject_below
        rows.append({"gt": g, "pred": pred, "rejected": rejected})
        details.append({"image": g["image"], "pred": pred, "confidence": s.confidence,
                        "rejected": rejected, "raw_text": s.raw_text})
    m = sidewall_metrics(rows)
    m["reject_below"] = a.reject_below
    m["details"] = details
    _save("sidewall_e2e", m)


def cmd_depth(a):
    from ai.tires.evaluation.metrics import depth_metrics
    rows = []
    for r in csv.DictReader(open(a.csv)):
        rows.append({"tire_id": r["tire_id"], "zone": r["zone"], "gt_mm": float(r["gt_mm"]),
                     "pred_mm": float(r["pred_mm"]) if r.get("pred_mm") not in (None, "", "null") else None})
    _save("tread_depth_mm", depth_metrics(rows))


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
sub = ap.add_subparsers(dest="cmd", required=True)
p = sub.add_parser("detector"); p.add_argument("--weights", default=str(ROOT / "models/sidewall_detector.pt"))
p.add_argument("--split", default="test"); p.set_defaults(fn=cmd_detector)
p = sub.add_parser("segmentation"); p.add_argument("--weights", default=str(ROOT / "models/tread_segmentation.pt"))
p.add_argument("--split", default="test"); p.set_defaults(fn=cmd_segmentation)
p = sub.add_parser("interval"); p.add_argument("--weights", default=str(ROOT / "models/tread_depth_interval.pt"))
p.add_argument("--split", default="test"); p.add_argument("--min-conf", type=float, default=0.0); p.set_defaults(fn=cmd_interval)
p = sub.add_parser("crnn"); p.add_argument("--weights", default=str(ROOT / "models/sidewall_crnn.pt"))
p.add_argument("--tsv", default=str(ROOT / "data/ocr_labels/labels_todo.tsv")); p.add_argument("--split", default="test")
p.set_defaults(fn=cmd_crnn)
p = sub.add_parser("gt-template"); p.add_argument("--images", required=True); p.add_argument("--out", required=True)
p.set_defaults(fn=cmd_gt_template)
p = sub.add_parser("sidewall"); p.add_argument("--gt", required=True)
p.add_argument("--weights", default=str(ROOT / "models/sidewall_detector.pt"))
p.add_argument("--reject-below", type=float, default=0.5); p.set_defaults(fn=cmd_sidewall)
p = sub.add_parser("depth"); p.add_argument("--csv", required=True); p.set_defaults(fn=cmd_depth)
args = ap.parse_args()
args.fn(args)
