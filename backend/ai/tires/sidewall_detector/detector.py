"""Model A inference wrapper: finds Brand / DOT / Model / Size regions."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from ..datasets.registry import BACKEND_ROOT

DEFAULT_WEIGHTS = BACKEND_ROOT / "models" / "sidewall_detector.pt"


@dataclass
class Detection:
    label: str
    confidence: float
    box: tuple[float, float, float, float]  # x1 y1 x2 y2 in original pixels


class SidewallDetector:
    def __init__(self, weights: str | Path = DEFAULT_WEIGHTS, device: str = "cpu",
                 imgsz: int = 512, conf: float = 0.25):
        from ultralytics import YOLO

        self.weights = Path(weights)
        if not self.weights.exists():
            raise FileNotFoundError(
                f"{self.weights} not found - train it with scripts/train_sidewall.py")
        self.model = YOLO(str(self.weights))
        self.device, self.imgsz, self.conf = device, imgsz, conf

    @property
    def version(self) -> str:
        return f"yolo:{self.weights.name}"

    def detect(self, img: np.ndarray) -> list[Detection]:
        r = self.model.predict(img, imgsz=self.imgsz, conf=self.conf, device=self.device,
                               verbose=False)[0]
        names = r.names
        out = []
        for xyxy, conf, cls in zip(r.boxes.xyxy.cpu().numpy(), r.boxes.conf.cpu().numpy(),
                                   r.boxes.cls.cpu().numpy().astype(int)):
            out.append(Detection(names[cls], float(conf), tuple(float(v) for v in xyxy)))
        return sorted(out, key=lambda d: -d.confidence)
