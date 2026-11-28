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


class _FakePipeline:
    """Scripted reading per frame: what PaddleOCR reads on the whole frame (+ CRNN region)."""

    def __init__(self, frames):
        self.frames = list(frames)
        self.current = {}
        outer = self

        class _Reader:
            def read(self, img):
                from types import SimpleNamespace
                t = outer.current.get("full")
                return [SimpleNamespace(text=t, score=0.9)] if t else []
        self.reader = _Reader()

    def analyze(self, img, tire_id=None):
        from app.schemas.tire import BBox, DetectedRegion, SidewallResult, TireAnalysis
        self.current = self.frames.pop(0) if self.frames else {}
        regions = []
        if self.current.get("crnn"):
            regions.append(DetectedRegion(label="Size", confidence=0.5, bbox=BBox(x1=0, y1=0, x2=10, y2=10),
                                          text=self.current["crnn"], variant="unwrap+crnn"))
        return TireAnalysis(tire_id=tire_id, sidewall=SidewallResult(regions=regions))


def _jpg():
    import numpy as np
    return cv2.imencode(".jpg", np.full((40, 40, 3), 90, np.uint8))[1].tobytes()


def _scan(c, sid, tire, n):
    return [c.post("/demo/scan/frame", data={"session": sid, "tire": tire},
                   files={"image": ("f.jpg", _jpg(), "image/jpeg")}).json() for _ in range(n)]


def test_size_parts_from_noisy_ocr():
    from app.api.demo import size_parts
    assert size_parts("205/55R16") == {"width": "205", "aspect": "55", "rim": "16"}
    assert size_parts("205155R16 94W") == {"width": "205", "aspect": "55", "rim": "16", "service": "94W"}
    assert size_parts("5155R16") == {"aspect": "55", "rim": "16"}       # width cut off
    assert size_parts("HE 155R16") == {"aspect": "55", "rim": "16"}     # no "155R16" full size
    assert size_parts("203/55R16") == {"aspect": "55", "rim": "16"}     # 203 does not exist
    assert size_parts("GOODYEAR") == {}


def test_scan_real_field_test_reads_205_55_r16(client, monkeypatch):
    """PaddleOCR texts of the 2026-11-28 stand test; CRNN reads are not voted."""
    import app.api.tires as tires_api
    full = ["3155R16", "3155R16", "5155R16", "205/55R16", "205155R16", "5155R16", "HE 155R16", "203/55R16"]
    crnn = ["", "175/55 R17", "", "275/55 R15 V", "175/75 R17", "175/45 R17", "", "5R16"]
    fake = _FakePipeline([{"full": f, "crnn": c} for f, c in zip(full, crnn)])
    monkeypatch.setattr(tires_api, "get_pipeline", lambda: fake)
    c, _ = client
    sid = c.post("/demo/session").json()["session"]
    c.post("/demo/scan/start", data={"session": sid, "tire": "front_left"})
    last = _scan(c, sid, "front_left", 8)[-1]
    size = last["fields"]["size"]
    assert size["value"] == "205/55 R16" and size["done"]
    assert not last["complete"]                                         # brand and DOT missing
    fin = c.post("/demo/scan/finish", data={"session": sid, "tire": "front_left"}).json()
    assert fin["sidewall"]["size_text"].replace(" ", "") == "205/55R16"
    assert fin["requires_review"] and "brand not confirmed in 2 frames" in fin["review_reasons"]


def test_scan_votes_stops_and_copies_to_all_tires(client, monkeypatch):
    import app.api.tires as tires_api
    fake = _FakePipeline([
        {},                                              # blurred frame: nothing read
        {"full": "GOODYEAR 205/55R16 94W"},
        {"full": "205/55 R16 94W DOT XK3R 2719"},
        {"full": "GOODYEAR DOT XK3R 2719"},
    ])
    monkeypatch.setattr(tires_api, "get_pipeline", lambda: fake)
    c, root = client
    sid = c.post("/demo/session").json()["session"]
    # the rear tire was read on its own before: it must not be overwritten
    (root / sid / "rear_left").mkdir()
    (root / sid / "rear_left" / "analysis.json").write_text('{"sidewall": {"size_text": "OWN"}}')
    assert c.post("/demo/scan/start", data={"session": sid, "tire": "front_left"}).json()["complete"] is False
    states = _scan(c, sid, "front_left", 4)
    assert states[0]["frame"] is None and states[0]["read"] == {}
    assert not states[1]["fields"]["size"]["done"] and not states[1]["complete"]
    assert states[2]["fields"]["size"]["done"] and not states[2]["complete"]
    assert states[3]["complete"] and states[3]["fields"]["dot"]["value"] == "27/2019"
    fin = c.post("/demo/scan/finish", data={"session": sid, "tire": "front_left"}).json()
    sw = fin["sidewall"]
    assert fin["saved"] and sw["size_text"].replace(" ", "") == "205/55R1694W"
    assert sw["brand"] == "Goodyear" and sw["dot"]["week"] == 27 and sw["load_index"] == 94
    assert fin["processing_ms"] is not None
    assert sorted(fin["copied_to"]) == ["front_right", "rear_right"]
    s = c.get(f"/demo/session/{sid}").json()["tires"]
    assert s["front_right"]["size_ai"] == sw["size_text"] and s["front_right"]["copied_from"] == "front_left"
    assert s["rear_left"]["size_ai"] == "OWN" and s["rear_left"]["copied_from"] is None
    assert s["front_right"]["coin"] == {"inner": None, "center": None, "outer": None}  # depth never copied
    assert c.get(f"/demo/report.pdf?session={sid}").status_code == 200


def test_scan_finish_without_readings_saves_nothing(client, monkeypatch):
    import app.api.tires as tires_api
    monkeypatch.setattr(tires_api, "get_pipeline", lambda: _FakePipeline([{}]))
    c, root = client
    sid = c.post("/demo/session").json()["session"]
    c.post("/demo/scan/start", data={"session": sid, "tire": "front_left"})
    _scan(c, sid, "front_left", 1)
    fin = c.post("/demo/scan/finish", data={"session": sid, "tire": "front_left"}).json()
    assert fin["saved"] is False and not (root / sid / "front_right" / "analysis.json").exists()


def test_view_angle_follows_the_phone_around_the_wheel(client):
    """Phone moved around a wheel without rotating: the wheel centre shifts the other way."""
    import numpy as np
    from app.api.demo import view_angle

    def frame(dx, dy):           # wheel centre offset from the frame centre (portrait 540x960)
        img = np.full((960, 540, 3), 200, np.uint8)
        cv2.circle(img, (270 + dx, 480 + dy), 330, (30, 30, 30), 90)
        cv2.circle(img, (270 + dx, 480 + dy), 230, (180, 180, 180), -1)
        return img
    top, right, bottom, left = (view_angle(frame(0, 400)), view_angle(frame(-300, 0)),
                                view_angle(frame(0, -400)), view_angle(frame(300, 0)))
    assert abs(((top + 180) % 360) - 180) < 15 and abs(right - 90) < 15
    assert abs(bottom - 180) < 15 and abs(left - 270) < 15
    c, _ = client
    r = c.post("/demo/scan/angle", files={"image": ("a.jpg", cv2.imencode(".jpg", frame(-300, 0))[1].tobytes(), "image/jpeg")})
    assert abs(r.json()["angle"] - 90) < 15
