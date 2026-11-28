import cv2
import pytest
from fastapi.testclient import TestClient

from tests.test_coin_gauge import synthetic_coin


@pytest.fixture
def client(tmp_path, monkeypatch):
    import app.api.demo as demo
    monkeypatch.setattr(demo, "CAPTURES", tmp_path / "captures")
    from app.main import app
    return TestClient(app), tmp_path / "captures"


def test_demo_page_served(client):
    c, _ = client
    r = c.get("/demo")
    assert r.status_code == 200 and "Rodi Vision" in r.text


def test_demo_flow_coin_truth_report(client):
    c, root = client
    sid = c.post("/demo/session", data={"vehicle": "Roda estand 1"}).json()["session"]
    img, line = synthetic_coin(4.0)
    enc = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].tobytes()
    r = c.post("/demo/coin", data={"session": sid, "tire": "front_left", "zone": "center"},
               files={"image": ("m.jpg", enc, "image/jpeg")}).json()
    assert r["depth_mm"] == pytest.approx(4.0, abs=0.4) and r["width"] == 500
    # re-measure the stored photo with a manual tread line
    r2 = c.post("/demo/coin", data={"session": sid, "tire": "front_left", "zone": "center",
                                    "capture": r["capture"], "tread_line_y": line}).json()
    assert r2["line_source"] == "manual"
    t = c.post("/demo/truth", json={"session": sid, "tire": "front_left", "size_text": "205/55 R16 91V",
                                    "gauge": {"center": 4.1}}).json()
    assert t["gauge_mm"] == {"center": 4.1}
    s = c.get(f"/demo/session/{sid}").json()
    assert s["tires"]["front_left"]["coin"]["center"] == r2["depth_mm"]
    pdf = c.get(f"/demo/report.pdf?session={sid}")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert (root / sid / "front_left" / r["capture"]).exists()


def test_demo_rejects_bad_input(client):
    c, _ = client
    assert c.post("/demo/coin", data={"session": "../../etc", "tire": "front_left", "zone": "center"}).status_code == 422
    sid = c.post("/demo/session").json()["session"]
    assert c.post("/demo/coin", data={"session": sid, "tire": "roof", "zone": "center"}).status_code == 422
    assert c.post("/demo/coin", data={"session": sid, "tire": "front_left", "zone": "center",
                                      "capture": "../session.json"}).status_code == 422
    assert c.post("/demo/truth", json={"session": sid, "tire": "front_left", "gauge": {"inner": 99}}).status_code == 422
