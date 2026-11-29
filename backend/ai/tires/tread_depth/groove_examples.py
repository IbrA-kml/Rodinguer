"""Experimental nearest-neighbour baseline for a fixed oblique tread capture."""

import json
import re
from pathlib import Path
from statistics import median
from uuid import uuid4

import cv2
import numpy as np

from ai.tires.datasets.registry import BACKEND_ROOT

DATASET = BACKEND_ROOT / "data" / "private" / "groove_examples"
GROOVES = ("left", "middle", "right")  # image coordinates, not vehicle zones
CENTERS = (0.565, 0.638, 0.697)
TIRE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")


def describe(image: np.ndarray) -> list:
    """Compare only the strip around each guide at the horizontal measuring line."""
    height, width = image.shape[:2]
    if min(height, width) < 240:
        raise ValueError("Cal una imatge d'almenys 240 píxels per costat.")
    if abs(width / height - .75) > .015:
        raise ValueError("Cal una imatge vertical amb format 3:4.")
    descriptors = []
    for x in CENTERS:
        patch = image[round(.42 * height):round(.58 * height),
                      round((x - .025) * width):round((x + .025) * width)]
        gray = cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY)
        grid = cv2.resize(gray, (12, 24), interpolation=cv2.INTER_AREA).astype(np.float32)
        grid = (grid - grid.mean()) / max(float(grid.std()), 5.0)
        descriptors.append(grid.ravel().tolist())
    return descriptors


def save_example(dataset: Path, tire_id: str, image: np.ndarray, depths: list[float]) -> str:
    if not TIRE_ID.fullmatch(tire_id):
        raise ValueError("Identificador de pneumàtic no vàlid.")
    if len(depths) != len(GROOVES) or any(not 0 <= value <= 25 for value in depths):
        raise ValueError("Calen tres lectures entre 0 i 25 mm.")
    features = describe(image)
    dataset.mkdir(parents=True, exist_ok=True)
    name = uuid4().hex
    path = dataset / name
    path.mkdir()
    if not cv2.imwrite(str(path / "image.jpg"), image):
        raise OSError("No s'ha pogut desar la imatge.")
    temporary = path / "example.tmp"
    temporary.write_text(json.dumps({"tire_id": tire_id, "mm": depths, "features": features}))
    temporary.replace(path / "example.json")
    return name


def compare(dataset: Path, tire_id: str | None, image: np.ndarray) -> dict:
    features = np.asarray(describe(image))
    examples = [json.loads(path.read_text()) for path in dataset.glob("*/example.json")]
    result = {}
    for index, groove in enumerate(GROOVES):
        best_by_tire = {}
        depths = set()
        for example in examples:
            key = example["tire_id"]
            if key == tire_id:
                continue
            difference = features[index] - example["features"][index]
            depth = example["mm"][index]
            depths.add(depth)
            candidate = (float(np.mean(difference ** 2)), depth)
            if key not in best_by_tire or candidate < best_by_tire[key]:
                best_by_tire[key] = candidate
        nearest = sorted(best_by_tire.values())[:3]
        if len(nearest) < 2 or len(depths) < 2:
            result[groove] = None
        elif len(nearest) == 2:
            (distance_a, depth_a), (distance_b, depth_b) = nearest
            total = distance_a + distance_b
            value = (depth_a * distance_b + depth_b * distance_a) / total if total else median((depth_a, depth_b))
            result[groove] = round(value, 1)
        else:
            result[groove] = round(median(value for _, value in nearest), 1)
    return {"experimental_mm": result, "requires_review": True}
