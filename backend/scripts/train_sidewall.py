#!/usr/bin/env python
"""Fine-tune Model A (sidewall region detector).

    python scripts/train_sidewall.py                       # configs/sidewall_detector.yaml
    python scripts/train_sidewall.py --epochs 3 --fraction 0.2   # smoke test
    python scripts/train_sidewall.py --base yolo11s.pt --batch 32 --device 0   # GPU
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ai.tires.training.yolo_train import load_config, train_from_config  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--config", default="configs/sidewall_detector.yaml")
ap.add_argument("--epochs", type=int)
ap.add_argument("--batch", type=int)
ap.add_argument("--imgsz", type=int)
ap.add_argument("--device")
ap.add_argument("--base", dest="base_model")
ap.add_argument("--fraction", type=float, help="use a fraction of train set (smoke tests)")
ap.add_argument("--name")
args = ap.parse_args()
root = Path(__file__).resolve().parents[1]
cfg = load_config(root / args.config)
over = {k: v for k, v in vars(args).items() if k != "config" and v is not None}
print("weights ->", train_from_config(cfg, over))
