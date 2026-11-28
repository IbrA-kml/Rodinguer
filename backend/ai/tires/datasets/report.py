"""Dataset report: counts, class distribution, duplicates and split leakage."""

from __future__ import annotations

from collections import Counter, defaultdict
from pathlib import Path

from .yolo_io import YoloDataset


def near_duplicate_groups(ds: YoloDataset, max_distance: int = 4) -> list[list[str]]:
    """Perceptual-hash clusters of *different* source groups that look identical.

    Catches the same photo uploaded twice under different names. Returns lists
    of group ids that should be kept in the same split.
    """
    try:
        import imagehash
        from PIL import Image
    except ImportError:  # optional dependency
        return []
    reps: dict[str, object] = {}
    for s in ds.samples:
        if s.group in reps or s.width is None:
            continue
        with Image.open(s.image) as im:
            reps[s.group] = imagehash.phash(im.convert("L"))
    groups = list(reps)
    parent = {g: g for g in groups}

    def find(g):
        while parent[g] != g:
            parent[g] = parent[parent[g]]
            g = parent[g]
        return g

    for i, a in enumerate(groups):
        for b in groups[i + 1:]:
            if reps[a] - reps[b] <= max_distance:
                parent[find(a)] = find(b)
    clusters = defaultdict(list)
    for g in groups:
        clusters[find(g)].append(g)
    return [sorted(c) for c in clusters.values() if len(c) > 1]


def _rel(p: Path) -> str:
    from .registry import BACKEND_ROOT
    try:
        return str(Path(p).resolve().relative_to(BACKEND_ROOT))
    except ValueError:
        return str(p)


def build_report(ds: YoloDataset, near_dups: list[list[str]] | None = None) -> dict:
    by_split = defaultdict(lambda: {"images": 0, "groups": set(), "instances": Counter(),
                                    "images_per_class": Counter(), "background": 0})
    kinds = Counter()
    sizes = Counter()
    issues = []
    sha_to_paths = defaultdict(list)
    group_splits = defaultdict(set)
    for s in ds.samples:
        if s.issues:
            issues.append({"file": str(s.image.relative_to(ds.root)), "issues": s.issues})
        if "orphan label without image" in s.issues:
            continue
        b = by_split[s.split]
        b["images"] += 1
        b["groups"].add(s.group)
        group_splits[s.group].add(s.split)
        if not s.annotations:
            b["background"] += 1
        for a in s.annotations:
            kinds[a.kind] += 1
            if 0 <= a.cls < ds.nc:
                b["instances"][ds.names[a.cls]] += 1
        for c in {a.cls for a in s.annotations if 0 <= a.cls < ds.nc}:
            b["images_per_class"][ds.names[c]] += 1
        if s.width:
            sizes[f"{s.width}x{s.height}"] += 1
        if s.sha256:
            sha_to_paths[s.sha256].append(str(s.image.relative_to(ds.root)))

    exact_dups = [p for p in sha_to_paths.values() if len(p) > 1]
    leaking = {g: sorted(sp) for g, sp in group_splits.items() if len(sp) > 1}
    total_groups = len(group_splits)
    rf = ds.meta.get("roboflow", {})
    return {
        "name": ds.name,
        "root": _rel(ds.root),
        "classes": ds.names,
        "source": {"url": rf.get("url"), "license": rf.get("license"),
                   "workspace": rf.get("workspace"), "project": rf.get("project"),
                   "version": rf.get("version")},
        "label_kinds": dict(kinds),
        "task_compatibility": _compat(kinds),
        "image_sizes": dict(sizes.most_common(10)),
        "splits": {
            k: {"images": v["images"], "source_groups": len(v["groups"]),
                "background_images": v["background"],
                "instances": dict(v["instances"]),
                "images_per_class": dict(v["images_per_class"])}
            for k, v in by_split.items()
        },
        "source_groups_total": total_groups,
        "augmented_copies_per_group": round(
            sum(v["images"] for v in by_split.values()) / max(total_groups, 1), 2),
        "exact_duplicates": exact_dups,
        "near_duplicate_groups": near_dups or [],
        "groups_leaking_across_splits": len(leaking),
        "leak_examples": dict(list(leaking.items())[:10]),
        "files_with_issues": len(issues),
        "issues": issues[:50],
    }


def _compat(kinds: Counter) -> dict:
    has_poly = kinds.get("polygon", 0) > 0
    only_poly = has_poly and kinds.get("bbox", 0) == 0
    return {
        "detect": True,  # ultralytics converts polygons to boxes
        "segment": only_poly,
        "note": ("all labels are polygons: usable for detection (boxes derived) and "
                 "instance segmentation") if only_poly else
                ("mixed/bbox labels: detection only" if not has_poly else
                 "mixed bbox+polygon: segmentation would drop bbox-only instances"),
    }


def report_markdown(r: dict) -> str:
    lines = [f"## {r['name']}", "",
             f"- Source: {r['source']['url']} (license: {r['source']['license']})",
             f"- Classes ({len(r['classes'])}): {', '.join(r['classes'])}",
             f"- Label kinds: {r['label_kinds']} -> {r['task_compatibility']['note']}",
             f"- Image sizes: {r['image_sizes']}",
             f"- Source groups (original photos): {r['source_groups_total']}, "
             f"images per group: {r['augmented_copies_per_group']}",
             f"- Exact duplicate files: {len(r['exact_duplicates'])}",
             f"- Near-duplicate group clusters (pHash): {len(r['near_duplicate_groups'])}",
             f"- **Source groups leaking across splits: {r['groups_leaking_across_splits']}**",
             f"- Files with issues: {r['files_with_issues']}", "",
             "| split | images | groups | background | instances |",
             "|---|---|---|---|---|"]
    for k, v in r["splits"].items():
        lines.append(f"| {k} | {v['images']} | {v['source_groups']} | {v['background_images']} | "
                     f"{v['instances']} |")
    lines.append("")
    return "\n".join(lines)


def save_report(r: dict, out_dir: Path) -> None:
    import json
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{r['name']}.json").write_text(json.dumps(r, indent=2, ensure_ascii=False))
    (out_dir / f"{r['name']}.md").write_text(report_markdown(r))
