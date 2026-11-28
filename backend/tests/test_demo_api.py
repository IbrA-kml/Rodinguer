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


def _tiny_video(path):
    import numpy as np
    w = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 10, (64, 48))
    for i in range(20):
        w.write(np.full((48, 64, 3), i * 10, np.uint8))
    w.release()
    return path


def test_demo_video_without_damage_ai(client, tmp_path, monkeypatch):
    import app.api.demo as demo
    monkeypatch.setattr(demo, "_IA360_CANDIDATES", [])
    c, _ = client
    sid = c.post("/demo/session").json()["session"]
    v = _tiny_video(tmp_path / "v.mp4")
    r = c.post("/demo/video", data={"session": sid}, files={"video": ("v.mp4", v.read_bytes(), "video/mp4")}).json()
    assert r["readable"] and r["damage"]["status"] == "unavailable"
    assert c.get(f"/demo/video/{sid}/{r['id']}").json()["ficha"] is None


def test_demo_video_with_fake_damage_ai(client, tmp_path, monkeypatch):
    import time
    import app.api.demo as demo
    pkg = tmp_path / "ia360" / "rodi_damage"
    pkg.mkdir(parents=True)
    (pkg / "__init__.py").write_text("")
    (pkg / "pipeline.py").write_text(
        "import json\n"
        "class Modelos:\n    def __init__(self, *a): pass\n"
        "def analizar(fuente, salida, modelos, **kw):\n"
        "    (salida / 'evidencias').mkdir(parents=True, exist_ok=True)\n"
        "    (salida / 'evidencias' / '01_capo_recorte.jpg').write_bytes(b'jpg')\n"
        "    f = {'danos': [{'id': 1, 'zona': 'capo', 'recorte': 'evidencias/01_capo_recorte.jpg'}], 'zonas_sin_ver': []}\n"
        "    (salida / 'ficha.json').write_text(json.dumps(f))\n"
        "    return f\n")
    monkeypatch.setattr(demo, "_IA360_CANDIDATES", [str(tmp_path / "ia360")])
    monkeypatch.setattr(demo, "_damage_models", None)
    c, _ = client
    sid = c.post("/demo/session").json()["session"]
    v = _tiny_video(tmp_path / "v.mp4")
    vid = c.post("/demo/video", data={"session": sid}, files={"video": ("v.mp4", v.read_bytes(), "video/mp4")}).json()["id"]
    for _ in range(50):
        st = c.get(f"/demo/video/{sid}/{vid}").json()
        if st["damage"]["status"] in ("done", "error"):
            break
        time.sleep(0.1)
    assert st["damage"]["status"] == "done", st["damage"]
    assert st["ficha"]["danos"][0]["zona"] == "capo"
    img = c.get(f"/demo/files/{sid}/{vid}/evidencias/01_capo_recorte.jpg")
    assert img.status_code == 200 and img.content == b"jpg"
    assert c.get(f"/demo/files/{sid}/{vid}/evidencias/..%2Fficha.json").status_code in (404, 422)


def test_panel_gap_filter():
    from app.api.demo import filter_panel_gaps
    f = {"danos": [
        {"tipo": "grieta", "zona": "capo", "confianza": 0.6},
        {"tipo": "grieta", "zona": "porton", "confianza": 0.18},
        {"tipo": "grieta", "zona": "capo", "confianza": 0.9},
        {"tipo": "rayada", "zona": "capo", "confianza": 0.4},
        {"tipo": "grieta", "zona": "paragolpes_trasero_dch", "confianza": 0.5}]}
    out = filter_panel_gaps(f)
    assert [(d["zona"], d["confianza"]) for d in out["filtrados"]] == [("capo", 0.6), ("porton", 0.18)]
    assert len(out["danos"]) == 3
