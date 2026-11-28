#!/usr/bin/env python
"""Run the sidewall pipeline on one or more photos and print/save JSON.

    python scripts/predict_tire.py photo.jpg --tire-id front_left
    python scripts/predict_tire.py data/my_photos/*.jpg --out-dir data/predictions --vis
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import cv2  # noqa: E402

from ai.tires.pipeline import SidewallPipeline  # noqa: E402
from ai.tires.sidewall_detector.detector import DEFAULT_WEIGHTS  # noqa: E402


def draw(img, analysis):
    vis = img.copy()
    for r in analysis.sidewall.regions:
        if r.label in ("full_image", "annulus"):
            continue
        b = r.bbox
        cv2.rectangle(vis, (int(b.x1), int(b.y1)), (int(b.x2), int(b.y2)), (0, 200, 255), 2)
        txt = f"{r.label} {r.confidence:.2f}: {r.text or '?'}"
        cv2.putText(vis, txt[:50], (int(b.x1), max(int(b.y1) - 5, 12)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 3)
        cv2.putText(vis, txt[:50], (int(b.x1), max(int(b.y1) - 5, 12)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 255), 1)
    return vis


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("images", nargs="+")
    ap.add_argument("--tire-id")
    ap.add_argument("--weights", default=str(DEFAULT_WEIGHTS))
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--out-dir", type=Path)
    ap.add_argument("--vis", action="store_true", help="save annotated image next to JSON")
    args = ap.parse_args()

    pipe = SidewallPipeline.default(args.weights, args.device)
    for p in args.images:
        img = cv2.imread(p)
        if img is None:
            print(json.dumps({"image": p, "error": "unreadable image"}))
            continue
        res = pipe.analyze(img, tire_id=args.tire_id)
        js = res.model_dump_json(indent=2)
        if args.out_dir:
            args.out_dir.mkdir(parents=True, exist_ok=True)
            (args.out_dir / f"{Path(p).stem}.json").write_text(js)
            if args.vis:
                cv2.imwrite(str(args.out_dir / f"{Path(p).stem}_vis.jpg"), draw(img, res))
        print(js if len(args.images) == 1 else json.dumps(
            {"image": p, "size": res.sidewall.size_text, "brand": res.sidewall.brand,
             "confidence": res.sidewall.confidence, "requires_review": res.requires_review}))


if __name__ == "__main__":
    main()
