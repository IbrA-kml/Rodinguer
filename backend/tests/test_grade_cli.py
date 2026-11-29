import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

from app.schemas.tire import TireAnalysis, TreadDepthResult

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
GRADE_CLI = BACKEND_DIR / "scripts" / "grade_cli.py"


def _make_synthetic_tire_image(path: Path) -> Path:
    img = np.full((128, 256, 3), 240, dtype=np.uint8)
    cv2.putText(
        img,
        "205/55 R16 91V",
        (16, 72),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.75,
        (20, 20, 20),
        2,
        cv2.LINE_AA,
    )
    cv2.imwrite(str(path), img)
    return path


def test_grade_cli_sidewall_synthetic_and_missing_weights(tmp_path):
    img_path = _make_synthetic_tire_image(tmp_path / "synthetic_tire.png")
    out_json = tmp_path / "sidewall_out.json"
    missing_weights = tmp_path / "nonexistent_detector.pt"

    proc = subprocess.run(
        [
            sys.executable,
            str(GRADE_CLI),
            "sidewall",
            str(img_path),
            "--weights",
            str(missing_weights),
            "--tire-ids",
            "front_left",
            "--out",
            str(out_json),
        ],
        cwd=str(BACKEND_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"CLI failed: {proc.stderr}"
    assert out_json.exists()
    assert "sidewall: processed 1 image(s)" in proc.stderr
    assert "device=cpu" in proc.stderr

    data = json.loads(out_json.read_text(encoding="utf-8"))
    assert data["command"] == "sidewall"
    assert data["device"] == "cpu"
    assert isinstance(data["elapsed_ms"], int) and data["elapsed_ms"] >= 0
    assert data["models_status"]["sidewall_detector"]["available"] is False
    assert data["models_status"]["sidewall_detector"]["note"]

    assert len(data["results"]) == 1
    entry = data["results"][0]
    assert entry["image"] == str(img_path)
    assert entry["tire_id"] == "front_left"
    assert entry["status"] in ("ok", "degraded")
    analysis = TireAnalysis.model_validate(entry["analysis"])
    assert analysis.tire_id == "front_left"
    assert analysis.sidewall is not None
    assert analysis.tread_depth.method == "not_measured"
    assert analysis.requires_review is True
    assert any("detector" in w.lower() for w in analysis.sidewall.warnings)


def test_grade_cli_sidewall_stdout_and_continues_after_missing_file(tmp_path):
    img_path = _make_synthetic_tire_image(tmp_path / "ok.png")
    missing_img = tmp_path / "does_not_exist.jpg"
    missing_weights = tmp_path / "missing.pt"

    proc = subprocess.run(
        [
            sys.executable,
            str(GRADE_CLI),
            "sidewall",
            str(missing_img),
            str(img_path),
            "--weights",
            str(missing_weights),
        ],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"CLI failed: {proc.stderr}"
    data = json.loads(proc.stdout)
    assert len(data["results"]) == 2
    assert data["results"][0]["status"] == "error"
    assert data["results"][0]["error"] == "image file not found"
    assert data["results"][1]["status"] in ("ok", "degraded")
    TireAnalysis.model_validate(data["results"][1]["analysis"])


def test_grade_cli_tread_manual_values(tmp_path):
    out_json = tmp_path / "tread.json"
    proc = subprocess.run(
        [
            sys.executable,
            str(GRADE_CLI),
            "tread",
            "--inner",
            "4.8",
            "--center",
            "5.2",
            "--outer",
            "4.5",
            "--out",
            str(out_json),
        ],
        cwd=str(BACKEND_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"CLI failed: {proc.stderr}"
    assert "tread: method=manual_gauge" in proc.stderr

    stdout_obj = TreadDepthResult.model_validate_json(proc.stdout)
    file_obj = TreadDepthResult.model_validate_json(out_json.read_text(encoding="utf-8"))
    assert stdout_obj == file_obj
    assert stdout_obj.method == "manual_gauge"
    assert (stdout_obj.inner_mm, stdout_obj.center_mm, stdout_obj.outer_mm) == (4.8, 5.2, 4.5)


def test_grade_cli_tread_unmeasured():
    proc = subprocess.run(
        [sys.executable, str(GRADE_CLI), "tread"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"CLI failed: {proc.stderr}"
    obj = TreadDepthResult.model_validate_json(proc.stdout)
    assert obj.method == "not_measured"
    assert obj.inner_mm is None and obj.center_mm is None and obj.outer_mm is None
    assert "tread: method=not_measured" in proc.stderr


def test_grade_cli_tread_out_of_range_fails():
    proc = subprocess.run(
        [sys.executable, str(GRADE_CLI), "tread", "--inner", "30"],
        cwd=str(BACKEND_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode != 0
    assert "0-25 mm" in proc.stderr
