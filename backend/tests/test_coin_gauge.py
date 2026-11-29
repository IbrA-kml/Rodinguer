import cv2
import numpy as np
import pytest

from ai.tires.tread_depth.coin_gauge import EURO_1_DIAMETER_MM, measure_coin_depth


def synthetic_coin(depth_mm, r=120, angle_line=0.0):
    """Dark rubber, bright coin of radius r whose lower part is hidden by the tread."""
    img = np.full((500, 500, 3), 45, np.uint8)
    img += np.random.default_rng(0).integers(0, 12, img.shape, dtype=np.uint8)
    cx, cy = 250, 260
    cv2.circle(img, (cx, cy), r, (190, 200, 205), -1)
    # tread surface: visible height = (D - depth) / D * 2r measured from the coin top
    vis = (EURO_1_DIAMETER_MM - depth_mm) / EURO_1_DIAMETER_MM * 2 * r
    line = int(round(cy - r + vis))
    img[line:, :] = 45
    return img, line


@pytest.mark.parametrize("depth", [2.0, 4.5, 7.0])
def test_coin_depth_auto(depth):
    img, _ = synthetic_coin(depth)
    m = measure_coin_depth(img)
    assert m.depth_mm == pytest.approx(depth, abs=0.3)
    assert m.line_source == "auto" and m.confidence > 0.7


def test_coin_depth_manual_line():
    img, line = synthetic_coin(5.0)
    m = measure_coin_depth(img, tread_line_y=line)
    assert m.depth_mm == pytest.approx(5.0, abs=0.3)
    assert m.line_source == "manual"


def test_whole_coin_visible_is_rejected():
    img = np.full((400, 400, 3), 40, np.uint8)
    cv2.circle(img, (200, 200), 100, (200, 200, 200), -1)
    m = measure_coin_depth(img)
    assert m.depth_mm is None and any("not inside" in w for w in m.warnings)


def test_no_coin():
    m = measure_coin_depth(np.full((300, 300, 3), 40, np.uint8))
    assert m.depth_mm is None and m.warnings


def test_api_coin_endpoint():
    from fastapi.testclient import TestClient
    from app.main import app
    img, _ = synthetic_coin(4.0)
    ok, enc = cv2.imencode(".png", img)
    r = TestClient(app).post("/tires/tread/coin", files={"image": ("c.png", enc.tobytes(), "image/png")},
                             data={"zone": "center"})
    assert r.status_code == 200
    j = r.json()
    assert j["zone"] == "center" and j["method"] == "coin_reference"
    assert j["depth_mm"] == pytest.approx(4.0, abs=0.3)
