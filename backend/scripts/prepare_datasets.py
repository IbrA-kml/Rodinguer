#!/usr/bin/env python
"""Locate, extract, validate, report, preview and leak-free re-split the datasets.

Examples
--------
    python scripts/prepare_datasets.py --zips-dir ~/Downloads
    python scripts/prepare_datasets.py --only sidewall_detection --no-split
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ai.tires.datasets.preview import make_previews  # noqa: E402
from ai.tires.datasets.registry import (  # noqa: E402
    DATASETS, EXTERNAL_DIR, PROCESSED_DIR, REPORTS_DIR, available_datasets, extract_zips,
    find_zips,
)
from ai.tires.datasets.report import build_report, near_duplicate_groups, report_markdown, save_report  # noqa: E402
from ai.tires.datasets.split import group_split  # noqa: E402
from ai.tires.datasets.yolo_io import load_yolo_dataset  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--zips-dir", type=Path, action="append", default=[],
                    help="folder(s) to search for Roboflow YOLOv8 ZIPs (default: data/external, data/raw_zips)")
    ap.add_argument("--only", choices=list(DATASETS), action="append")
    ap.add_argument("--no-split", action="store_true", help="only validate/report")
    ap.add_argument("--no-phash", action="store_true", help="skip near-duplicate search")
    ap.add_argument("--previews", type=int, default=12)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    search = args.zips_dir + [EXTERNAL_DIR, EXTERNAL_DIR.parent / "raw_zips"]
    for line in extract_zips(find_zips([p.expanduser() for p in search])):
        print(line)

    avail = available_datasets()
    missing = [k for k in DATASETS if k not in avail]
    if missing:
        print(f"Not available (download manually): {missing}")
    summary = {}
    md = ["# Dataset report", ""]
    for key, root in avail.items():
        if args.only and key not in args.only:
            continue
        print(f"\n=== {key}: loading {root}")
        ds = load_yolo_dataset(root, key)
        near = [] if args.no_phash else near_duplicate_groups(ds)
        rep = build_report(ds, near)
        save_report(rep, REPORTS_DIR)
        md.append(report_markdown(rep))
        sheet = make_previews(ds, REPORTS_DIR / "previews" / key, n=args.previews)
        print(report_markdown(rep))
        print(f"preview contact sheet: {sheet}")
        entry = {"report": f"data/reports/{key}.json",
                 "preview": str(sheet.relative_to(REPORTS_DIR.parent.parent))}
        if not args.no_split:
            res = group_split(ds, PROCESSED_DIR, seed=args.seed, near_dup_clusters=near)
            print(f"leak-free split -> {res['output']}: {res['splits']}")
            res["output"] = f"data/processed/{key}"
            entry["split"] = res
        summary[key] = entry
    if len(md) > 2:
        (REPORTS_DIR / "README.md").write_text("\n".join(md))
    (REPORTS_DIR / "summary.json").write_text(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
