#!/usr/bin/env python
"""Fine-tune Model C (tread groove segmentation, Dataset D).

    python scripts/train_segmentation.py
    python scripts/train_segmentation.py --epochs 2 --fraction 0.3   # smoke test
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ai.tires.training.yolo_train import load_config, train_from_config  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--config", default="configs/tread_segmentation.yaml")
ap.add_argument("--epochs", type=int)
ap.add_argument("--batch", type=int)
ap.add_argument("--imgsz", type=int)
ap.add_argument("--device")
ap.add_argument("--base", dest="base_model")
ap.add_argument("--fraction", type=float)
args = ap.parse_args()
root = Path(__file__).resolve().parents[1]
over = {k: v for k, v in vars(args).items() if k != "config" and v is not None}
print("weights ->", train_from_config(load_config(root / args.config), over))
