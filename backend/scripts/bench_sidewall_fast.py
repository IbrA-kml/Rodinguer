"""Benchmark the fast sidewall reader on data/rodi/eval_photos (truth.json).

    .venv/bin/python scripts/bench_sidewall_fast.py [rec] [det] [det_side] [version]
"""
import json
import sys
import time
from pathlib import Path

import cv2

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ai.tires.ocr_reader.sidewall_fast import SidewallReader  # noqa: E402

import os
D = Path(os.environ.get("EVAL_PHOTOS", Path(__file__).resolve().parents[1] / "data" / "rodi" / "eval_photos"))
rec, det, side, ver = (sys.argv[1:] + ["small", "small", "960", "PP-OCRv6"][len(sys.argv) - 1:])[:4]
r = SidewallReader(rec=rec, det=det, det_side=int(side), version=ver)
truth = json.load(open(D / "truth.json"))
rows = [x for x in truth if x["size_status"] in ("legible", "partial") or x["dot_status"] != "none"]
r.read(cv2.imread(str(D / rows[0]["file"])))  # warm-up

ok_size = ok_full = wrong = n_leg = 0
ok_dot = n_dot = 0
ms = []
for x in rows:
    img = cv2.imread(str(D / x["file"]))
    o = r.read(img)
    ms.append(o["ms"])
    tsize = (x["size"] or "").split(" ")
    mark = ""
    if x["size_status"] == "legible":
        n_leg += 1
        if o["size"] == tsize[0]:
            ok_size += 1
            mark = "OK"
            if len(tsize) > 1 and o["service"] == tsize[1]:
                ok_full += 1
                mark = "OK+"
        elif o["size"]:
            wrong += 1
            mark = "WRONG"
    elif o["size"] and x["size"] and o["size"] != tsize[0]:
        wrong += 1
        mark = "WRONG"
    if x["dot_status"] != "none" and o["dot"]:
        td = f"{x['dot']['week']:02d}{x['dot']['year'] % 100:02d}"
        mark += " DOT-OK" if o["dot"] == td else " DOT-WRONG"
    elif o["dot"]:
        mark += " DOT?"
    if x["dot_status"] == "legible":
        n_dot += 1
        td = x["dot"] and f"{x['dot']['week']:02d}{x['dot']['year'] % 100:02d}"
        if o["dot"] and o["dot"] == td:
            ok_dot += 1
    print(f"{mark:6} {o['ms']:5}ms {x['file'][:34]:34} truth={x['size']!s:16} got={o['size']} {o['service']} dot={o['dot']}")
print(f"\n{r.name}: size {ok_size}/{n_leg} legible (with load/speed {ok_full}), "
      f"wrong {wrong}, dot {ok_dot}/{n_dot}, median {sorted(ms)[len(ms)//2]} ms, max {max(ms)} ms")
