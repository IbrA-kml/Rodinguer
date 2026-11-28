"""Reading and validating Roboflow YOLOv8 exports (detect / segment)."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

IMG_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
SPLITS = ("train", "valid", "test")

# Roboflow export names look like "<original-stem>_<ext>.rf.<hash>.jpg".
# Every augmented copy of the same source image shares <original-stem>.
_RF_RE = re.compile(r"^(?P<stem>.+?)_(?:jpg|jpeg|png|bmp|webp)\.rf\.[0-9a-f]{16,}$", re.I)


def source_group(image_path: Path) -> str:
    m = _RF_RE.match(image_path.stem)
    return m.group("stem") if m else image_path.stem


@dataclass
class Annotation:
    cls: int
    kind: str  # "bbox" | "polygon"
    coords: list[float]  # bbox: cx cy w h ; polygon: x1 y1 x2 y2 ...

    def bbox_xyxy(self) -> tuple[float, float, float, float]:
        if self.kind == "bbox":
            cx, cy, w, h = self.coords
            return cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
        xs, ys = self.coords[0::2], self.coords[1::2]
        return min(xs), min(ys), max(xs), max(ys)

    def polygon_area(self) -> float:
        if self.kind == "bbox":
            return self.coords[2] * self.coords[3]
        xs, ys = self.coords[0::2], self.coords[1::2]
        n = len(xs)
        return abs(sum(xs[i] * ys[(i + 1) % n] - xs[(i + 1) % n] * ys[i] for i in range(n))) / 2


@dataclass
class Sample:
    image: Path
    label: Path | None
    split: str
    group: str
    annotations: list[Annotation] = field(default_factory=list)
    issues: list[str] = field(default_factory=list)
    sha256: str | None = None
    width: int | None = None
    height: int | None = None


@dataclass
class YoloDataset:
    name: str
    root: Path
    names: list[str]
    meta: dict
    samples: list[Sample]

    @property
    def nc(self) -> int:
        return len(self.names)


def load_data_yaml(root: Path) -> dict:
    with open(root / "data.yaml") as f:
        return yaml.safe_load(f)


def parse_label_line(line: str) -> tuple[Annotation | None, str | None]:
    parts = line.split()
    if not parts:
        return None, None
    try:
        cls = int(parts[0])
        vals = [float(v) for v in parts[1:]]
    except ValueError:
        return None, f"non-numeric label line: {line[:60]!r}"
    if len(vals) == 4:
        return Annotation(cls, "bbox", vals), None
    if len(vals) >= 6 and len(vals) % 2 == 0:
        return Annotation(cls, "polygon", vals), None
    return None, f"bad number of values ({len(vals)})"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_yolo_dataset(root: Path, name: str | None = None, read_images: bool = True) -> YoloDataset:
    import cv2  # local import keeps this module light for tests

    meta = load_data_yaml(root)
    names = meta["names"]
    if isinstance(names, dict):
        names = [names[k] for k in sorted(names)]
    samples: list[Sample] = []
    for split in SPLITS:
        img_dir = root / split / "images"
        lbl_dir = root / split / "labels"
        if not img_dir.is_dir():
            continue
        label_stems = {p.stem for p in lbl_dir.glob("*.txt")} if lbl_dir.is_dir() else set()
        image_stems = set()
        for img in sorted(img_dir.iterdir()):
            if img.suffix.lower() not in IMG_EXTS:
                continue
            image_stems.add(img.stem)
            lbl = lbl_dir / f"{img.stem}.txt"
            s = Sample(img, lbl if lbl.exists() else None, split, source_group(img))
            if s.label is None:
                s.issues.append("missing label file (treated as background)")
            else:
                for i, line in enumerate(s.label.read_text().splitlines()):
                    ann, err = parse_label_line(line)
                    if err:
                        s.issues.append(f"line {i}: {err}")
                    if ann is None:
                        continue
                    if not 0 <= ann.cls < len(names):
                        s.issues.append(f"line {i}: class {ann.cls} out of range")
                    if any(v < -1e-6 or v > 1 + 1e-6 for v in ann.coords):
                        s.issues.append(f"line {i}: coordinates outside [0,1]")
                    if ann.polygon_area() < 1e-6:
                        s.issues.append(f"line {i}: degenerate shape (zero area)")
                    s.annotations.append(ann)
            if read_images:
                s.sha256 = sha256_file(img)
                im = cv2.imread(str(img), cv2.IMREAD_UNCHANGED)
                if im is None:
                    s.issues.append("image not readable")
                else:
                    s.height, s.width = im.shape[:2]
            samples.append(s)
        for orphan in sorted(label_stems - image_stems):
            samples.append(Sample(lbl_dir / f"{orphan}.txt", lbl_dir / f"{orphan}.txt", split,
                                  orphan, issues=["orphan label without image"]))
    return YoloDataset(name or root.name, root, list(names), meta, samples)
