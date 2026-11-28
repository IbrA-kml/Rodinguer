"""Leak-free re-splitting of Roboflow exports.

Roboflow augments *before* splitting is fixed only if the user split first. The
exports we use contain several augmented copies of each source photo, and the
same source can appear in train and valid/test. Here every source group (and
every pHash near-duplicate cluster) goes to exactly one split.

Output layout (symlinks to the extracted export, nothing is copied)::

    data/processed/<name>/{train,val,test}/{images,labels}/
    data/processed/<name>/data.yaml        # absolute path, ready for ultralytics
    data/processed/<name>/provenance.csv   # file, group, split, source, license
"""

from __future__ import annotations

import csv
import os
import random
from collections import defaultdict
from pathlib import Path

import yaml

from .yolo_io import YoloDataset


def _least_noisy(paths: list[Path]) -> Path:
    """Pick the copy with the lowest high-frequency energy (likely un-augmented)."""
    import cv2

    best, best_v = paths[0], float("inf")
    for p in paths:
        im = cv2.imread(str(p), cv2.IMREAD_GRAYSCALE)
        if im is None:
            continue
        v = cv2.Laplacian(im, cv2.CV_64F).var()
        if v < best_v:
            best, best_v = p, v
    return best


def group_split(
    ds: YoloDataset,
    out_root: Path,
    ratios: tuple[float, float, float] = (0.75, 0.15, 0.10),
    seed: int = 42,
    near_dup_clusters: list[list[str]] | None = None,
    one_per_group_in_eval: bool = True,
) -> dict:
    samples = [s for s in ds.samples if "orphan label without image" not in s.issues
               and "image not readable" not in s.issues]
    # merge near-duplicate clusters into a single "super group"
    alias: dict[str, str] = {}
    for cluster in near_dup_clusters or []:
        for g in cluster:
            alias[g] = cluster[0]
    by_group: dict[str, list] = defaultdict(list)
    for s in samples:
        by_group[alias.get(s.group, s.group)].append(s)

    # stratify by the dominant class of each group so rare classes reach val/test
    def dominant(group_samples) -> int:
        counts = defaultdict(int)
        for s in group_samples:
            for a in s.annotations:
                counts[a.cls] += 1
        return min(counts, key=lambda c: (-counts[c], c)) if counts else -1

    strata: dict[int, list[str]] = defaultdict(list)
    for g, ss in by_group.items():
        strata[dominant(ss)].append(g)

    rng = random.Random(seed)
    assignment: dict[str, str] = {}
    for _, groups in sorted(strata.items()):
        groups.sort()
        rng.shuffle(groups)
        n = len(groups)
        n_test = round(n * ratios[2])
        n_val = round(n * ratios[1])
        if n >= 3:
            n_test, n_val = max(n_test, 1), max(n_val, 1)
        for i, g in enumerate(groups):
            assignment[g] = "test" if i < n_test else "val" if i < n_test + n_val else "train"

    out = out_root / ds.name
    if out.exists():
        for p in sorted(out.rglob("*"), reverse=True):
            if p.is_symlink() or p.is_file():
                p.unlink()
            elif p.is_dir():
                p.rmdir()
    for sp in ("train", "val", "test"):
        (out / sp / "images").mkdir(parents=True, exist_ok=True)
        (out / sp / "labels").mkdir(parents=True, exist_ok=True)

    rf = ds.meta.get("roboflow", {})
    rows = []
    counts = defaultdict(lambda: {"images": 0, "groups": 0})
    for g, ss in sorted(by_group.items()):
        sp = assignment[g]
        keep = ss
        if sp != "train" and one_per_group_in_eval and len(ss) > 1:
            chosen = _least_noisy([s.image for s in ss])
            keep = [s for s in ss if s.image == chosen]
        counts[sp]["groups"] += 1
        for s in keep:
            counts[sp]["images"] += 1
            dst_img = out / sp / "images" / s.image.name
            if dst_img.exists() or dst_img.is_symlink():  # same name in two original splits
                dst_img = dst_img.with_name(f"{s.split}__{s.image.name}")
            os.symlink(os.path.abspath(s.image), dst_img)
            dst_lbl = out / sp / "labels" / f"{dst_img.stem}.txt"
            if s.label is not None:
                os.symlink(os.path.abspath(s.label), dst_lbl)
            else:
                dst_lbl.write_text("")
            rows.append({"file": dst_img.name, "group": g, "split": sp,
                         "original_split": s.split, "dataset": ds.name,
                         "source_url": rf.get("url", ""), "license": rf.get("license", ""),
                         "sha256": s.sha256 or ""})

    data_yaml = {"path": str(out.resolve()), "train": "train/images", "val": "val/images",
                 "test": "test/images", "nc": ds.nc, "names": ds.names,
                 "source": {"url": rf.get("url"), "license": rf.get("license"),
                            "attribution": f"Roboflow Universe: {rf.get('workspace')}/{rf.get('project')} v{rf.get('version')}"}}
    (out / "data.yaml").write_text(yaml.safe_dump(data_yaml, sort_keys=False, allow_unicode=True))
    with open(out / "provenance.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    return {"output": str(out), "seed": seed, "ratios": ratios, "splits": dict(counts)}
