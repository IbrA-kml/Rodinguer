#!/usr/bin/env python
"""Model D (experimental): depth-INTERVAL classifier from Dataset C.

    python scripts/train_depth.py --build          # crops -> data/processed/tread_depth_crops
    python scripts/train_depth.py                  # build (if needed) + train
    python scripts/train_depth.py --epochs 2       # smoke test

The result is an interval classifier. Its metrics are classification metrics
(top-1, within-one-interval), never MAE in mm.
"""
import argparse
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import yaml  # noqa: E402

from ai.tires.datasets.registry import PROCESSED_DIR  # noqa: E402
from ai.tires.training.yolo_train import load_config, train_from_config  # noqa: E402
from ai.tires.tread_depth.interval_classifier import build_crops_dataset  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--config", default="configs/tread_depth_interval.yaml")
ap.add_argument("--build", action="store_true", help="only (re)build the crop dataset")
ap.add_argument("--epochs", type=int)
ap.add_argument("--batch", type=int)
ap.add_argument("--device")
args = ap.parse_args()

root = Path(__file__).resolve().parents[1]
split_root = PROCESSED_DIR / "tread_depth_classes"
crops = PROCESSED_DIR / "tread_depth_crops"
if not (split_root / "data.yaml").exists():
    sys.exit("run scripts/prepare_datasets.py first (leak-free split needed)")
if args.build or not crops.exists():
    if crops.exists():
        shutil.rmtree(crops)
    names = yaml.safe_load((split_root / "data.yaml").read_text())["names"]
    counts = build_crops_dataset(split_root, crops, names)
    (crops / "counts.json").write_text(json.dumps(counts, indent=2))
    print(json.dumps(counts, indent=2))
    if args.build:
        sys.exit(0)
over = {k: v for k, v in vars(args).items() if k not in ("config", "build") and v is not None}
print("weights ->", train_from_config(load_config(root / args.config), over))
