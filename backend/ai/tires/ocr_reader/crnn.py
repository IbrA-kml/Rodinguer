"""Small CRNN + CTC recognizer for sidewall Size / DOT strips."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn

from ..datasets.registry import BACKEND_ROOT
from .paddle_reader import OcrLine

CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/()-. "
IMG_H, IMG_W = 32, 256
DEFAULT_WEIGHTS = BACKEND_ROOT / "models" / "sidewall_crnn.pt"


def normalize_label(text: str) -> str:
    t = " ".join(text.upper().split())
    return "".join(c for c in t if c in CHARSET)


def encode(text: str) -> list[int]:
    return [CHARSET.index(c) + 1 for c in normalize_label(text)]  # 0 = CTC blank


def ctc_greedy(logits: torch.Tensor) -> list[tuple[str, float]]:
    """logits: (T, B, C) -> [(text, mean max-prob of emitted chars)]"""
    probs = logits.softmax(-1)
    best_p, best = probs.max(-1)
    out = []
    for b in range(best.shape[1]):
        seq, ps, prev = [], [], 0
        for t in range(best.shape[0]):
            k = int(best[t, b])
            if k != prev and k != 0:
                seq.append(CHARSET[k - 1])
                ps.append(float(best_p[t, b]))
            prev = k
        out.append(("".join(seq).strip(), float(np.mean(ps)) if ps else 0.0))
    return out


def prepare(img: np.ndarray) -> np.ndarray:
    """Gray, height 32, width padded/resized to 256, float in [0,1]."""
    g = img if img.ndim == 2 else cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = g.shape
    nw = min(IMG_W, max(8, int(w * IMG_H / h)))
    g = cv2.resize(g, (nw, IMG_H), interpolation=cv2.INTER_AREA if h > IMG_H else cv2.INTER_CUBIC)
    g = cv2.createCLAHE(2.0, (4, 4)).apply(g)
    canvas = np.full((IMG_H, IMG_W), int(np.median(g)), np.uint8)
    canvas[:, :nw] = g
    return canvas.astype(np.float32) / 255.0


class CRNN(nn.Module):
    def __init__(self, n_classes: int = len(CHARSET) + 1):
        super().__init__()

        def block(i, o, pool):
            return [nn.Conv2d(i, o, 3, 1, 1), nn.BatchNorm2d(o), nn.ReLU(True), nn.MaxPool2d(pool)]

        self.cnn = nn.Sequential(
            *block(1, 64, (2, 2)),      # 16 x 128
            *block(64, 128, (2, 2)),    # 8 x 64
            *block(128, 256, (2, 1)),   # 4 x 64
            *block(256, 256, (2, 1)),   # 2 x 64
            nn.Conv2d(256, 256, (2, 1)), nn.BatchNorm2d(256), nn.ReLU(True),  # 1 x 64
        )
        self.rnn = nn.LSTM(256, 128, num_layers=2, bidirectional=True, dropout=0.1)
        self.fc = nn.Linear(256, n_classes)

    def forward(self, x):  # x: (B,1,32,256)
        f = self.cnn(x).squeeze(2).permute(2, 0, 1)  # (T=64, B, 256)
        y, _ = self.rnn(f)
        return self.fc(y)  # (T, B, C)


class CRNNReader:
    """Drop-in for PaddleReader.recognize_line on Size/DOT strips."""

    def __init__(self, weights: str | Path = DEFAULT_WEIGHTS, device: str = "cpu"):
        self.weights = Path(weights)
        if not self.weights.exists():
            raise FileNotFoundError(f"{self.weights} not found - run scripts/train_crnn.py")
        self.model = CRNN()
        self.model.load_state_dict(torch.load(self.weights, map_location=device))
        self.model.eval().to(device)
        self.device = device

    @property
    def version(self) -> str:
        return f"crnn:{self.weights.name}"

    @torch.no_grad()
    def recognize_line(self, img: np.ndarray) -> OcrLine:
        x = torch.from_numpy(prepare(img))[None, None].to(self.device)
        text, score = ctc_greedy(self.model(x))[0]
        return OcrLine(text, score)
