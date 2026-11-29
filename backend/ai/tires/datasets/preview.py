"""Draw YOLO annotations on images for visual quality control."""

from __future__ import annotations

import random
from pathlib import Path

import cv2
import numpy as np

from .yolo_io import YoloDataset

PALETTE = [(56, 56, 255), (151, 157, 255), (31, 112, 255), (29, 178, 255), (49, 210, 207),
           (10, 249, 72), (23, 204, 146), (134, 219, 61), (52, 147, 26), (187, 212, 0)]


def draw_sample(image: np.ndarray, annotations, names: list[str]) -> np.ndarray:
    h, w = image.shape[:2]
    vis = image.copy()
    overlay = image.copy()
    for a in annotations:
        color = PALETTE[a.cls % len(PALETTE)]
        label = names[a.cls] if 0 <= a.cls < len(names) else str(a.cls)
        if a.kind == "polygon":
            pts = (np.array(a.coords).reshape(-1, 2) * [w, h]).astype(np.int32)
            cv2.fillPoly(overlay, [pts], color)
            cv2.polylines(vis, [pts], True, color, 2)
        x1, y1, x2, y2 = a.bbox_xyxy()
        p1 = (int(x1 * w), int(y1 * h))
        cv2.rectangle(vis, p1, (int(x2 * w), int(y2 * h)), color, 1)
        cv2.putText(vis, label, (p1[0], max(p1[1] - 4, 12)), cv2.FONT_HERSHEY_SIMPLEX, 0.5,
                    (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(vis, label, (p1[0], max(p1[1] - 4, 12)), cv2.FONT_HERSHEY_SIMPLEX, 0.5,
                    color, 1, cv2.LINE_AA)
    return cv2.addWeighted(overlay, 0.3, vis, 0.7, 0)


def make_previews(ds: YoloDataset, out_dir: Path, n: int = 12, seed: int = 0,
                  tile: int = 320) -> Path:
    """Writes individual annotated images plus one contact sheet (grid)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    # one image per source group, prefer annotated ones
    seen, pool = set(), []
    for s in ds.samples:
        if s.group not in seen and s.annotations and s.width:
            seen.add(s.group)
            pool.append(s)
    picks = rng.sample(pool, min(n, len(pool)))
    tiles = []
    for s in picks:
        im = cv2.imread(str(s.image))
        vis = draw_sample(im, s.annotations, ds.names)
        cv2.imwrite(str(out_dir / f"{s.split}_{s.image.stem[:60]}.jpg"), vis)
        scale = tile / max(vis.shape[:2])
        t = cv2.resize(vis, (int(vis.shape[1] * scale), int(vis.shape[0] * scale)))
        canvas = np.zeros((tile, tile, 3), np.uint8)
        canvas[: t.shape[0], : t.shape[1]] = t
        tiles.append(canvas)
    cols = 4
    while len(tiles) % cols:
        tiles.append(np.zeros((tile, tile, 3), np.uint8))
    rows = [np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)]
    sheet = out_dir.parent / f"{ds.name}_contact_sheet.jpg"
    cv2.imwrite(str(sheet), np.vstack(rows))
    return sheet
