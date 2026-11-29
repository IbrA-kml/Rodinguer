#!/usr/bin/env python
"""Summarize what was captured in the field demo (/demo) and what each AI returned.

    python scripts/demo_captures.py                 # every session
    python scripts/demo_captures.py --last 3        # the 3 most recent sessions
    python scripts/demo_captures.py 20261128-180837-8908c5

Reads backend/data/rodi/captures/<session>/ (gitignored): photos, AI outputs,
ground truth typed by the operator and 360 video results.
"""
import argparse
import json
from pathlib import Path

CAPTURES = Path(__file__).resolve().parents[1] / "data" / "rodi" / "captures"
TIRES = ("front_left", "front_right", "rear_left", "rear_right")
ZONES = ("inner", "center", "outer")


def rj(p: Path):
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return None


def show(s: Path) -> None:
    meta = rj(s / "session.json") or {}
    print(f"\n== {s.name}  vehicle={meta.get('vehicle')!r}")
    for t in TIRES:
        td = s / t
        if not td.is_dir():
            continue
        print(f"  {t}: {sorted(p.name for p in td.glob('*.jpg'))}")
        a = rj(td / "analysis.json")
        if a:
            sw = a.get("sidewall") or {}
            print(f"     sidewall: size={sw.get('size_text')} width/aspect/rim={sw.get('width_mm')}/"
                  f"{sw.get('aspect_ratio')}/{sw.get('rim_inches')} load/speed={sw.get('load_index')}"
                  f"{sw.get('speed_rating') or ''} conf={sw.get('confidence')} photo={a.get('capture')}")
            print(f"     regions: {[(r['label'], r.get('variant'), r.get('text')) for r in sw.get('regions', [])]}")
            print(f"     review: {a.get('review_reasons')}")
        for z in ZONES:
            c = rj(td / f"coin_{z}.json")
            if c:
                print(f"     coin {z}: {c.get('depth_mm')} mm conf={c.get('confidence')} line={c.get('line_source')} "
                      f"warnings={c.get('warnings')} photo={c.get('capture')}")
        tr = rj(td / "truth.json")
        if tr:
            print(f"     ground truth: size={tr.get('size_text')} gauge_mm={tr.get('gauge_mm')} notes={tr.get('notes')!r}")
    for other in sorted(p for p in s.iterdir() if p.is_dir() and p.name not in TIRES and not p.name.endswith("_ai")):
        print(f"  {other.name}/: {sorted(x.name for x in other.iterdir())[:10]}")
    for v in sorted(s.glob("video360_*.json")):
        m = rj(v) or {}
        print(f"  video {m.get('file')}: {m.get('size_mb')} MB {m.get('width')}x{m.get('height')} "
              f"{m.get('duration_s')} s damage={m.get('damage')}")
        f = rj(v.with_name(v.stem + "_ai") / "ficha.json") or {}
        for d in f.get("danos", []):
            print(f"     - {d['descripcion']} | {d['zona']} | {d['severidad']} | {d['estado']} | {d['confianza']}")
        for d in f.get("filtrados", []):
            print(f"     ~ filtered: {d['descripcion']} | {d['zona']} | {d['confianza']}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sessions", nargs="*")
    ap.add_argument("--last", type=int)
    a = ap.parse_args()
    if not CAPTURES.is_dir():
        raise SystemExit(f"no captures yet in {CAPTURES}")
    dirs = [CAPTURES / s for s in a.sessions] if a.sessions else sorted(p for p in CAPTURES.iterdir() if p.is_dir())
    if a.last:
        dirs = dirs[-a.last:]
    for s in dirs:
        show(s)


if __name__ == "__main__":
    main()
