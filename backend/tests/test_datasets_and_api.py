from pathlib import Path

import cv2
import numpy as np
import pytest
import yaml
from fastapi.testclient import TestClient

from ai.tires.datasets.report import build_report
from ai.tires.datasets.split import group_split
from ai.tires.datasets.yolo_io import load_yolo_dataset, parse_label_line, source_group


def test_source_group():
    p = Path("image-100-_jpg.rf.00314ccf72f8abf5c6f3248d913ce987.jpg")
    assert source_group(p) == "image-100-"
    assert source_group(Path("plain.jpg")) == "plain"


def test_parse_label_line():
    a, e = parse_label_line("0 0.5 0.5 0.2 0.2")
    assert a.kind == "bbox" and e is None
    a, e = parse_label_line("1 0.1 0.1 0.2 0.1 0.2 0.2")
    assert a.kind == "polygon"
    a, e = parse_label_line("1 0.1 0.1 0.2")
    assert a is None and e


@pytest.fixture
def tiny_dataset(tmp_path):
    root = tmp_path / "ds"
    rng = np.random.default_rng(0)
    for split, groups in {"train": ["a", "b", "c", "d"], "valid": ["a", "e"], "test": ["f"]}.items():
        (root / split / "images").mkdir(parents=True)
        (root / split / "labels").mkdir(parents=True)
        for g in groups:
            for k in range(2):
                name = f"{g}_jpg.rf.{k:032x}"
                img = rng.integers(0, 255, (32, 32, 3), dtype=np.uint8)
                cv2.imwrite(str(root / split / "images" / f"{name}.jpg"), img)
                (root / split / "labels" / f"{name}.txt").write_text("0 0.1 0.1 0.5 0.1 0.5 0.5\n")
    # one bad label
    (root / "test" / "labels" / f"f_jpg.rf.{0:032x}.txt").write_text("3 0.1 0.1 1.5 0.1 0.5 0.5\n")
    (root / "data.yaml").write_text(yaml.safe_dump({"names": ["tread"], "nc": 1,
                                                    "roboflow": {"license": "CC BY 4.0", "url": "u"}}))
    return root


def test_report_detects_leak_and_issues(tiny_dataset):
    ds = load_yolo_dataset(tiny_dataset, "tiny")
    r = build_report(ds)
    assert r["groups_leaking_across_splits"] == 1  # group "a" in train and valid
    assert r["files_with_issues"] == 1
    assert r["task_compatibility"]["segment"] is True


def test_group_split_no_leak(tiny_dataset, tmp_path):
    ds = load_yolo_dataset(tiny_dataset, "tiny")
    res = group_split(ds, tmp_path / "out", ratios=(0.5, 0.25, 0.25))
    out = Path(res["output"])
    seen = {}
    for sp in ("train", "val", "test"):
        for p in (out / sp / "images").iterdir():
            g = source_group(p)
            assert seen.setdefault(g, sp) == sp, f"group {g} leaks"
    # eval splits keep one image per group
    for sp in ("val", "test"):
        groups = [source_group(p) for p in (out / sp / "images").iterdir()]
        assert len(groups) == len(set(groups))
    assert (out / "provenance.csv").read_text().count("CC BY 4.0") > 0


def test_api_parse_and_manual_tread():
    from app.main import app
    c = TestClient(app)
    r = c.post("/tires/parse", data={"text": "225/45ZR17 94W XL"})
    assert r.status_code == 200 and r.json()["width_mm"] == 225
    r = c.post("/tires/tread/manual", data={"inner_mm": 5.1, "center_mm": 5.4})
    assert r.json()["method"] == "manual_gauge" and r.json()["outer_mm"] is None
    assert c.post("/tires/tread/manual", data={"inner_mm": 40}).status_code == 422
    assert c.post("/tires/tread/manual").json()["method"] == "not_measured"
