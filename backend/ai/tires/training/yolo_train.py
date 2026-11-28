"""Thin, reproducible wrapper around Ultralytics fine-tuning.

All models (sidewall detector, tread segmentation, depth-interval classifier,
character detector) are fine-tuned from COCO/ImageNet pretrained checkpoints.
"""

from __future__ import annotations

import json
import os
import platform
import shutil
from pathlib import Path

import yaml

from ..datasets.registry import BACKEND_ROOT

MODELS_DIR = BACKEND_ROOT / "models"
RUNS_DIR = BACKEND_ROOT / "runs"


def pick_device(requested: str | None = None) -> str:
    if requested and requested != "auto":
        return requested
    try:
        import torch
        if torch.cuda.is_available():
            return "0"
        if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            return "mps"
    except ImportError:
        pass
    return "cpu"


def load_config(path: Path) -> dict:
    with open(path) as f:
        return yaml.safe_load(f)


def train_from_config(cfg: dict, overrides: dict | None = None) -> Path:
    """Train with Ultralytics. Returns the path of the exported best.pt in models/."""
    from ultralytics import YOLO

    cfg = {**cfg, **(overrides or {})}
    name = cfg.pop("name")
    base = cfg.pop("base_model")
    data = cfg.pop("data")
    export_as = cfg.pop("export_as", f"{name}.pt")
    device = pick_device(cfg.pop("device", "auto"))
    if device == "cpu":
        cfg.setdefault("workers", min(2, os.cpu_count() or 1))
        cfg["amp"] = False
    data_path = Path(data)
    if not data_path.is_absolute():
        data_path = BACKEND_ROOT / data_path

    model = YOLO(base)
    model.train(data=str(data_path), project=str(RUNS_DIR), name=name, exist_ok=True,
                device=device, **cfg)
    run_dir = RUNS_DIR / name
    best = run_dir / "weights" / "best.pt"
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    target = MODELS_DIR / export_as
    shutil.copy2(best, target)
    meta = {"name": name, "base_model": base, "data": str(data_path), "device": device,
            "host": platform.node(), "train_args": cfg, "run_dir": str(run_dir),
            "weights": str(target)}
    target.with_suffix(".json").write_text(json.dumps(meta, indent=2, default=str))
    return target
