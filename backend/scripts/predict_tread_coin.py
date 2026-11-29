#!/usr/bin/env python
"""Measure tread depth from photos of a 1 EUR coin standing in the groove.

    python scripts/predict_tread_coin.py foto.jpg [--line-y 812] [--out-dir data/predictions/coin]

Writes an overlay (coin circle in yellow, tread line in red, depth) next to the JSON.
Validate on the stand tires against the depth gauge before trusting the numbers.
"""
import argparse
import json
import sys
from dataclasses import asdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cv2  # noqa: E402

from ai.tires.tread_depth.coin_gauge import draw_measurement, measure_coin_depth  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("images", nargs="+")
ap.add_argument("--line-y", type=float, help="tread surface row in px (manual)")
ap.add_argument("--out-dir", type=Path, default=Path("data/predictions/coin"))
a = ap.parse_args()
a.out_dir.mkdir(parents=True, exist_ok=True)
for p in a.images:
    img = cv2.imread(p)
    if img is None:
        print(json.dumps({"image": p, "error": "unreadable"}))
        continue
    m = measure_coin_depth(img, tread_line_y=a.line_y)
    cv2.imwrite(str(a.out_dir / f"{Path(p).stem}_coin.jpg"), draw_measurement(img, m))
    print(json.dumps({"image": p, **asdict(m)}))
