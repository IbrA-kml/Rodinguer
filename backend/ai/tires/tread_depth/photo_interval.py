"""Depth interval from a free photo of the tread (no guide, no coin). Experimental.

For the photos clients upload of the tread (any framing): Model C (tread segmentation,
Dataset D) finds the tread band, its bounding box is cropped as Model D (interval
classifier, Dataset C) was trained, and Model D returns an INTERVAL ("3-4 mm") with its
confidence. Never a value in mm: the interval goes to TreadDepthResult.interval_estimate
and inner/center/outer stay null (team rule, docs/SHARED_MEMORY.md).
Test split (unseen tyres): Model C mask mAP50 0.88; Model D top-1 0.65, within one
interval 0.87.
"""

from __future__ import annotations

import threading

import numpy as np

_lock = threading.Lock()
_models: dict = {}


def _load():
    with _lock:
        if not _models:
            from ai.tires.tread_depth.interval_classifier import DepthIntervalClassifier
            from ai.tires.tread_segmentation.segmenter import TreadSegmenter
            _models["seg"] = TreadSegmenter()
            _models["cls"] = DepthIntervalClassifier()
    return _models["seg"], _models["cls"]


def tread_crop(img: np.ndarray, grooves) -> tuple[np.ndarray, list[int]] | None:
    """Bounding box of every detected tread polygon (+8 % margin), or None."""
    pts = [p for g in grooves for p in g.polygon]
    if not pts:
        return None
    a = np.asarray(pts, np.float32)
    x0, y0 = a.min(0)
    x1, y1 = a.max(0)
    h, w = img.shape[:2]
    mx, my = 0.08 * (x1 - x0), 0.08 * (y1 - y0)
    box = [int(max(0, x0 - mx)), int(max(0, y0 - my)), int(min(w, x1 + mx)), int(min(h, y1 + my))]
    if box[2] - box[0] < 32 or box[3] - box[1] < 32:
        return None
    return img[box[1]:box[3], box[0]:box[2]], box


def estimate_interval(img: np.ndarray) -> dict:
    """{"interval": {label, low_mm, high_mm, confidence} | None, "box", "grooves", "reason"}."""
    seg, cls = _load()
    grooves = seg.segment(img)
    crop = tread_crop(img, grooves)
    if crop is None:
        return {"interval": None, "box": None, "grooves": len(grooves),
                "reason": "no es veu la banda de rodolament a la foto"}
    pred = cls.predict(crop[0])
    if pred is None:
        return {"interval": None, "box": crop[1], "grooves": len(grooves),
                "reason": "el model no n’està segur (confiança < 0,5)"}
    return {"interval": {k: (round(v, 3) if isinstance(v, float) else v) for k, v in pred.items()},
            "box": crop[1], "grooves": len(grooves), "reason": None}
