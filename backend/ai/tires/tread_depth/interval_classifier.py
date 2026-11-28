"""Model D (experimental): depth-interval classifier trained on Dataset C.

Dataset C labels are *intervals* ("3-4 mm") drawn over tread regions, with
inconsistent annotation scope (one groove / whole tread / whole image, boxes
and polygons mixed). We crop every annotation and train an image classifier.

The output is an interval with a probability. It is NOT a measurement and must
never be written into ``inner_mm/center_mm/outer_mm`` nor scored as MAE in mm.
"""

from __future__ import annotations

import re
from pathlib import Path

import cv2
import numpy as np

from ..datasets.registry import BACKEND_ROOT

DEFAULT_WEIGHTS = BACKEND_ROOT / "models" / "tread_depth_interval.pt"
_INTERVAL_RE = re.compile(r"(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*mm", re.I)


def parse_interval(label: str) -> tuple[float, float] | None:
    m = _INTERVAL_RE.search(label)
    return (float(m.group(1)), float(m.group(2))) if m else None


def class_dir_name(label: str) -> str:
    return label.replace(" ", "").replace("-", "_")  # "3-4 mm" -> "3_4mm"


def build_crops_dataset(ds_split_root: Path, out_root: Path, names: list[str],
                        min_side: int = 32, pad: float = 0.05) -> dict:
    """Convert a (leak-free) YOLO split into an ImageFolder classification set.

    One crop per annotation; the crop is the bounding box of the polygon/box.
    """
    from ..datasets.yolo_io import parse_label_line

    counts: dict[str, dict[str, int]] = {}
    for split in ("train", "val", "test"):
        img_dir = ds_split_root / split / "images"
        for img_path in sorted(img_dir.iterdir()):
            lbl = ds_split_root / split / "labels" / f"{img_path.stem}.txt"
            im = cv2.imread(str(img_path))
            if im is None or not lbl.exists():
                continue
            h, w = im.shape[:2]
            for k, line in enumerate(lbl.read_text().splitlines()):
                ann, _ = parse_label_line(line)
                if ann is None or not 0 <= ann.cls < len(names):
                    continue
                x1, y1, x2, y2 = ann.bbox_xyxy()
                px, py = (x2 - x1) * pad, (y2 - y1) * pad
                a, b = int(max(0, (x1 - px) * w)), int(max(0, (y1 - py) * h))
                c, d = int(min(w, (x2 + px) * w)), int(min(h, (y2 + py) * h))
                if c - a < min_side or d - b < min_side:
                    continue
                cname = class_dir_name(names[ann.cls])
                dst = out_root / split / cname
                dst.mkdir(parents=True, exist_ok=True)
                cv2.imwrite(str(dst / f"{img_path.stem}_{k}.jpg"), im[b:d, a:c])
                counts.setdefault(split, {}).setdefault(cname, 0)
                counts[split][cname] += 1
    return counts


class DepthIntervalClassifier:
    def __init__(self, weights: str | Path = DEFAULT_WEIGHTS, device: str = "cpu",
                 min_confidence: float = 0.5):
        from ultralytics import YOLO

        self.weights = Path(weights)
        if not self.weights.exists():
            raise FileNotFoundError(f"{self.weights} not found - run scripts/train_depth.py")
        self.model = YOLO(str(self.weights))
        self.device, self.min_confidence = device, min_confidence

    def predict(self, crop: np.ndarray) -> dict | None:
        """Returns {"label", "low_mm", "high_mm", "confidence"} or None if unsure."""
        r = self.model.predict(crop, device=self.device, verbose=False)[0]
        idx = int(r.probs.top1)
        conf = float(r.probs.top1conf)
        name = r.names[idx]
        rng = parse_interval(name.replace("_", "-").replace("mm", " mm"))
        if rng is None or conf < self.min_confidence:
            return None
        return {"label": f"{rng[0]:g}-{rng[1]:g} mm", "low_mm": rng[0], "high_mm": rng[1],
                "confidence": conf}
