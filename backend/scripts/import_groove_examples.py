"""Import a JSON list of labelled tread images into the local demo dataset."""

import argparse
import json
from pathlib import Path

import cv2

from ai.tires.tread_depth.groove_examples import DATASET, save_example


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="JSON list with image, tire_id and mm")
    args = parser.parse_args()
    for row in json.loads(args.manifest.read_text()):
        path = args.manifest.parent / row["image"]
        image = cv2.imread(str(path))
        if image is None:
            parser.error(f"unreadable image: {path}. Convert HEIC to upright JPEG first.")
        try:
            example = save_example(DATASET, row["tire_id"], image, row["mm"])
        except ValueError as exc:
            parser.error(f"{path}: {exc}")
        print(f"{path.name}: {example}")


if __name__ == "__main__":
    main()
