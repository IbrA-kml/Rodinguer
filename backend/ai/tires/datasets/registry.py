"""Known public datasets: where they live and which task each one serves.

The datasets are NOT merged: each one trains a different model.
"""

from __future__ import annotations

import hashlib
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[3]
EXTERNAL_DIR = BACKEND_ROOT / "data" / "external"
PROCESSED_DIR = BACKEND_ROOT / "data" / "processed"
REPORTS_DIR = BACKEND_ROOT / "data" / "reports"


@dataclass(frozen=True)
class DatasetSpec:
    key: str  # directory name under data/external
    title: str
    zip_pattern: str  # regex matched against ZIP file names (case-insensitive)
    task: str
    model: str
    url: str


DATASETS: dict[str, DatasetSpec] = {
    d.key: d
    for d in [
        DatasetSpec("sidewall_detection", "Tyre Sidewall Text Detection v2",
                    r"sidewall.*text.*detection", "detect",
                    "Model A - sidewall region detector (Brand/DOT/Model/Size)",
                    "https://universe.roboflow.com/workspace-glnra/tyre-sidewall-text-detection-v2-9ojvj/dataset/3"),
        DatasetSpec("sidewall_characters", "TireSidewall OCR (characters)",
                    r"(tiresidewall|^ocr).*", "detect",
                    "Model B experiment - per-character detector",
                    "https://universe.roboflow.com/tiresidewall/ocr-kvklv/dataset/1"),
        DatasetSpec("tread_depth_classes", "Tyre Tread Depth Dataset",
                    r"tread_?depth", "classify (from polygons)",
                    "Model D - experimental depth-interval classifier",
                    "https://universe.roboflow.com/tyre-ass/tyre_tread_depth_set-prx63/dataset/1"),
        DatasetSpec("tread_segmentation", "Tire Grooves / tire treads",
                    r"tire[ _]treads", "segment",
                    "Model C - tread region segmentation",
                    "https://universe.roboflow.com/tire-grooves/tire-treads"),
    ]
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def find_zips(search_dirs: list[Path]) -> dict[str, list[Path]]:
    found: dict[str, list[Path]] = {k: [] for k in DATASETS}
    for d in search_dirs:
        if not d.is_dir():
            continue
        for z in sorted(d.glob("*.zip")):
            for key, spec in DATASETS.items():
                if re.search(spec.zip_pattern, z.name, re.I) and "yolo" in z.name.lower():
                    found[key].append(z)
    return found


def _safe_extract(zf: zipfile.ZipFile, dest: Path) -> None:
    dest = dest.resolve()
    for member in zf.infolist():
        target = (dest / member.filename).resolve()
        if not str(target).startswith(str(dest)):
            raise ValueError(f"unsafe path in zip: {member.filename}")
    zf.extractall(dest)


def extract_zips(found: dict[str, list[Path]], external_dir: Path = EXTERNAL_DIR) -> list[str]:
    """Extract one ZIP per dataset. Byte-identical duplicates are reported and skipped;
    *different* ZIPs for the same dataset are an error the user must resolve."""
    log: list[str] = []
    for key, zips in found.items():
        if not zips:
            continue
        by_hash: dict[str, list[Path]] = {}
        for z in zips:
            by_hash.setdefault(sha256(z), []).append(z)
        if len(by_hash) > 1:
            log.append(f"[{key}] ERROR: {len(by_hash)} different ZIPs match: "
                       f"{[p.name for p in zips]} - pick one manually")
            continue
        (h, paths), = by_hash.items()
        for dup in paths[1:]:
            log.append(f"[{key}] {dup.name} is byte-identical to {paths[0].name} "
                       f"(sha256 {h[:12]}) - skipped")
        dest = external_dir / key
        if (dest / "data.yaml").exists():
            log.append(f"[{key}] already extracted in {dest}")
            continue
        dest.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(paths[0]) as zf:
            _safe_extract(zf, dest)
        log.append(f"[{key}] extracted {paths[0].name} -> {dest}")
    return log


def available_datasets(external_dir: Path = EXTERNAL_DIR) -> dict[str, Path]:
    out = {}
    for key in DATASETS:
        p = external_dir / key
        if (p / "data.yaml").exists():
            out[key] = p
    return out
