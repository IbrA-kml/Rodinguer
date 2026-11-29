import numpy as np
import pytest

from ai.tires.evaluation.metrics import depth_metrics, interval_metrics, sidewall_metrics
from ai.tires.tread_depth.laser_profile import (
    extract_laser_line, fit_calibration, measure_profile,
)


def test_calibration_fit_and_inverse():
    cal = fit_calibration([10 + 6 * d for d in (2, 4, 6, 8)], [2, 4, 6, 8])
    assert cal.px_per_mm == pytest.approx(6)
    assert cal.to_mm(10 + 6 * 5.3) == pytest.approx(5.3)


def test_calibration_rejects_bad_data():
    with pytest.raises(ValueError):
        fit_calibration([1, 2], [2, 4])
    with pytest.raises(ValueError):
        fit_calibration([30, 20, 10], [2, 4, 6])  # negative slope
    with pytest.raises(ValueError):
        fit_calibration([12, 40, 30, 58], [2, 4, 6, 8])  # inconsistent steps


def _synthetic_laser(depths_mm, px_per_mm=6.0, width=600):
    """Red line at row 100 on the tread, shifted down inside each groove."""
    img = np.full((240, width, 3), 40, np.uint8)
    rows = np.full(width, 100.0)
    for k, d in enumerate(depths_mm):
        x0 = 80 + k * 160
        rows[x0:x0 + 40] = 100 + d * px_per_mm
    for x, r in enumerate(rows):
        img[int(round(r)) - 1:int(round(r)) + 2, x] = (30, 30, 230)
    return img


def test_laser_profile_end_to_end_synthetic():
    depths = [7.0, 4.5, 2.0]
    img = _synthetic_laser(depths)
    cal = fit_calibration([6 * d for d in (2, 4, 6, 8)], [2, 4, 6, 8])
    rows = extract_laser_line(img)
    res = measure_profile(rows, cal)
    got = [g.depth_mm for g in res.grooves]
    assert len(got) == 3
    for g, d in zip(got, depths):
        assert g == pytest.approx(d, abs=0.25)


def test_laser_profile_rejects_when_line_missing():
    img = np.full((240, 600, 3), 40, np.uint8)
    cal = fit_calibration([6 * d for d in (2, 4, 6)], [2, 4, 6])
    res = measure_profile(extract_laser_line(img), cal)
    assert res.grooves == [] and res.notes


def test_depth_metrics_and_bands():
    rows = [
        {"tire_id": "t1", "zone": "inner", "gt_mm": 5.0, "pred_mm": 5.3},
        {"tire_id": "t1", "zone": "center", "gt_mm": 6.0, "pred_mm": 5.4},
        {"tire_id": "t1", "zone": "outer", "gt_mm": 4.0, "pred_mm": None},
    ]
    m = depth_metrics(rows)
    assert m["rejected"] == 1
    assert m["mae_mm"] == pytest.approx(0.45)
    assert m["within_0_5mm"] == 0.5 and m["within_1mm"] == 1.0
    assert m["challenge_band"].startswith("full")
    assert m["per_zone"]["outer"]["n"] == 0


def test_sidewall_metrics():
    gt = {"width_mm": "205", "aspect_ratio": "55", "rim_inches": "16", "load_index": "91",
          "speed_rating": "V", "brand": "Michelin"}
    rows = [
        {"gt": gt, "pred": {"width_mm": 205, "aspect_ratio": 55, "rim_inches": 16.0,
                            "load_index": 91, "speed_rating": "V", "brand": "MICHELIN"},
         "rejected": False},
        {"gt": gt, "pred": {"width_mm": 205, "aspect_ratio": 65, "rim_inches": 16.0,
                            "load_index": 91, "speed_rating": "V"}, "rejected": False},
        {"gt": gt, "pred": {}, "rejected": True},
    ]
    m = sidewall_metrics(rows)
    assert m["full_code_accuracy"] == pytest.approx(1 / 3)
    assert m["rejection_rate"] == pytest.approx(1 / 3)
    assert m["per_attribute"]["aspect_ratio"]["accuracy_when_answered"] == 0.5
    assert m["per_attribute"]["brand"]["coverage"] == pytest.approx(1 / 3)


def test_interval_metrics():
    m = interval_metrics(["2-3 mm", "3-4 mm", "5-6 mm"], ["2-3 mm", "4-5 mm", None])
    assert m["top1_accuracy"] == 0.5
    assert m["answered"] == 2
    assert "not comparable" in m["note"]
