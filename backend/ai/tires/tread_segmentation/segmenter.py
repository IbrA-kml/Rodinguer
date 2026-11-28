"""Model C: tread groove segmentation (Dataset D, YOLO instance segmentation).

Visual check of Dataset D (data/reports/previews/tread_segmentation_*):
masks cover the individual *longitudinal main grooves* (thin vertical bands),
mostly on truck tires photographed front-on. A mask says WHERE a groove is,
never HOW DEEP it is.

The groove positions are used to define the inner / center / outer zones where
depth must be measured.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from ..datasets.registry import BACKEND_ROOT

DEFAULT_WEIGHTS = BACKEND_ROOT / "models" / "tread_segmentation.pt"


@dataclass
class Groove:
    confidence: float
    center_x: float  # px, mean column of the mask
    width_px: float  # median mask width across rows
    area_px: int
    polygon: list[list[float]] = field(default_factory=list)


@dataclass
class TreadZones:
    grooves: list[Groove]
    inner: list[int]  # indices into grooves
    center: list[int]
    outer: list[int]
    notes: list[str] = field(default_factory=list)


def assign_zones(grooves: list[Groove], image_width: int, inner_side: str = "left") -> TreadZones:
    """Sort grooves across the tread and split them into thirds.

    ``inner_side`` must come from the capture protocol (which side of the photo
    faces the vehicle); it cannot be inferred from the image.
    """
    order = sorted(range(len(grooves)), key=lambda i: grooves[i].center_x)
    if inner_side == "right":
        order = order[::-1]
    n = len(order)
    notes = []
    if n == 0:
        return TreadZones(grooves, [], [], [], ["no grooves detected"])
    if n == 1:
        notes.append("single groove: only the center zone can be measured")
        return TreadZones(grooves, [], order, [], notes)
    if n == 2:
        return TreadZones(grooves, [order[0]], [], [order[1]],
                          ["two grooves: no dedicated center groove"])
    k = n // 3
    rem = n - 2 * k
    return TreadZones(grooves, order[:k], order[k:k + rem], order[k + rem:], notes)


class TreadSegmenter:
    def __init__(self, weights: str | Path = DEFAULT_WEIGHTS, device: str = "cpu",
                 imgsz: int = 640, conf: float = 0.25):
        from ultralytics import YOLO

        self.weights = Path(weights)
        if not self.weights.exists():
            raise FileNotFoundError(f"{self.weights} not found - run scripts/train_segmentation.py")
        self.model = YOLO(str(self.weights))
        self.device, self.imgsz, self.conf = device, imgsz, conf

    def segment(self, img: np.ndarray) -> list[Groove]:
        r = self.model.predict(img, imgsz=self.imgsz, conf=self.conf, device=self.device,
                               retina_masks=True, verbose=False)[0]
        if r.masks is None:
            return []
        out = []
        for mask, conf, poly in zip(r.masks.data.cpu().numpy(), r.boxes.conf.cpu().numpy(),
                                    r.masks.xy):
            ys, xs = np.nonzero(mask > 0.5)
            if len(xs) == 0:
                continue
            widths = [np.ptp(xs[ys == y]) + 1 for y in np.unique(ys)[::4]]
            out.append(Groove(float(conf), float(xs.mean()), float(np.median(widths)),
                              int(len(xs)), np.asarray(poly).tolist()))
        return out
