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


def test_damage_settings_match_ia360_package():
    """DAMAGE_SETTINGS must build the real ia360 Ajustes and post-process cached detections."""
    import sys
    import app.api.demo as demo
    root = demo.BACKEND_ROOT.parent / "ia360"
    if not (root / "rodi_damage" / "pipeline.py").exists():
        pytest.skip("ia360 package not in this checkout")
    def purge():  # other tests import a fake rodi_damage package
        for k in [k for k in sys.modules if k == "rodi_damage" or k.startswith("rodi_damage.")]:
            del sys.modules[k]
    purge()
    sys.path.insert(0, str(root))
    try:
        from rodi_damage.pipeline import Ajustes, postprocesar
        aj = Ajustes(**demo.DAMAGE_SETTINGS)
        crudos = [
            {"tipo": "abolladura", "confianza": 0.4, "bbox": [0.4, 0.4, 0.1, 0.1], "frame": 0, "t": 1.0,
             "zona": "porton", "u": 0.5, "v": 0.5, "metodo_zona": "pieza", "vista": "lateral_izq", "brillo": 0.0},
            {"tipo": "optica_deteriorada", "confianza": 0.8, "bbox": [0.1, 0.1, 0.1, 0.1], "frame": 0, "t": 1.0,
             "zona": "faro_izq", "u": 0.5, "v": 0.5, "metodo_zona": "pieza", "vista": "frontal_izq", "brillo": 0.0},
        ]
        danos, _ = postprocesar(crudos, aj)
    finally:
        sys.path.remove(str(root))
        purge()
    # the tailgate cannot be seen from a lateral view -> geometric zone; optica 0.8 < 0.9 -> dropped
    assert [d["zona"] for d in danos] == ["puerta_delantera_izq"]


def _script(monkeypatch, frames):
    """Scripted PaddleOCR texts per frame (what ocr_texts would return)."""
    import types
    import app.api.demo as demo
    import app.api.tires as tires_api
    it = iter(frames)
    monkeypatch.setattr(demo, "ocr_texts", lambda reader, img, k: next(it, [""]))
    monkeypatch.setattr(tires_api, "get_pipeline", lambda: types.SimpleNamespace(reader=None))


def _jpg():
    import numpy as np
    return cv2.imencode(".jpg", np.full((40, 40, 3), 90, np.uint8))[1].tobytes()


def _scan(c, sid, tire, n):
    return [c.post("/demo/scan/frame", data={"session": sid, "tire": tire},
                   files={"image": ("f.jpg", _jpg(), "image/jpeg")}).json() for _ in range(n)]


def test_size_parts_from_noisy_ocr():
    from app.api.demo import size_parts
    R = {"construction": "R"}
    assert size_parts("205/55R16") == {"width": "205", "aspect": "55", "rim": "16", **R}
    assert size_parts("205155R16 94W") == {"width": "205", "aspect": "55", "rim": "16", "service": "94W", **R}
    assert size_parts("5155R16") == {"aspect": "55", "rim": "16", **R}       # width cut off
    assert size_parts("HE 155R16") == {"aspect": "55", "rim": "16", **R}     # no "155R16" full size
    assert size_parts("203/55R16") == {"aspect": "55", "rim": "16", **R}     # 203 does not exist
    assert size_parts("205/55816") == {"width": "205", "aspect": "55", "rim": "16", **R}  # R read as 8
    assert size_parts("GOODYEAR") == {}
    # spare wheel of the 2026-11-28 test: diagonal (D), temporary (T), service with a hyphen
    assert size_parts("25/70D17-98M") == {"aspect": "70", "rim": "17", "construction": "D", "service": "98M"}
    assert size_parts("T125/70D17-98M")["prefix"] == "T"
    assert size_parts("225/40ZR18 92Y")["construction"] == "ZR"
    assert size_parts("USE 060-N0 FK-090") == {}


def test_generic_sidewall_words_are_not_a_brand():
    from app.api.demo import frame_values
    assert "brand" not in frame_values(["2WR2 RADIAL TUBELESS"])     # used to vote "GT RADIAL"
    assert frame_values(["GOODYEAR EfficientGrip"])["brand"] == "GOODYEAR"


def test_ocr_texts_reads_once_when_the_size_is_whole():
    import numpy as np
    from app.api.demo import ocr_texts
    calls = []

    class R:
        def read(self, img):
            from types import SimpleNamespace
            calls.append(img.shape)
            return [SimpleNamespace(text="205/55R16 91V")]
    img = np.zeros((1080, 1920, 3), np.uint8)
    assert ocr_texts(R(), img, 1) == ["205/55R16 91V"] and max(calls[0][:2]) == 960
    calls.clear()
    assert len(ocr_texts(R(), img, 3)) == 2          # every 3rd frame: one big turn for DOT/brand


def test_scan_real_field_tests_read_205_55_r16(client, monkeypatch):
    """PaddleOCR texts of the 2026-11-28 stand tests (sessions 5bb0f9 and IMG_0985)."""
    _script(monkeypatch, [["3155R16"], ["5155R16"], ["205155R16"], ["HE 155R16"], ["203/55R16"],
                          ["2WR2 RADIAL TUBELESS"], ["97V", "205/55R16"]])
    c, _ = client
    sid = c.post("/demo/session").json()["session"]
    c.post("/demo/scan/start", data={"session": sid, "tire": "front_left"})
    last = _scan(c, sid, "front_left", 7)[-1]
    size = last["fields"]["size"]
    assert size["value"] == "205/55 R16" and size["done"] and last["size_done"]
    assert not last["complete"] and last["fields"]["brand"]["votes"] == 0
    fin = c.post("/demo/scan/finish", data={"session": sid, "tire": "front_left"}).json()
    assert fin["sidewall"]["size_text"].replace(" ", "") == "205/55R16"
    assert "brand not confirmed in 2 frames" in fin["review_reasons"]


def test_scan_votes_stops_and_copies_to_all_tires(client, monkeypatch):
    _script(monkeypatch, [
        [""],                                            # blurred frame: nothing read
        ["GOODYEAR 205/55R16 94W"],
        ["205/55 R16 94W", "DOT XK3R 2719"],
        ["GOODYEAR", "DOT XK3R 2719"],
    ])
    c, root = client
    sid = c.post("/demo/session").json()["session"]
    # the rear tire was read on its own before: it must not be overwritten
    (root / sid / "rear_left").mkdir()
    (root / sid / "rear_left" / "analysis.json").write_text('{"sidewall": {"size_text": "OWN"}}')
    assert c.post("/demo/scan/start", data={"session": sid, "tire": "front_left"}).json()["complete"] is False
    states = _scan(c, sid, "front_left", 4)
    assert states[0]["frame"] is None and states[0]["read"] == {}
    assert not states[1]["size_done"]
    assert states[2]["size_done"] and not states[2]["complete"]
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
    _script(monkeypatch, [[""]])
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


def _tire_clip(path, n=30, fps=10):
    """A small clip: frames alternate sharp text and a blurred copy."""
    import numpy as np
    w = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (320, 180))
    for i in range(n):
        img = np.full((180, 320, 3), 60, np.uint8)
        cv2.putText(img, "205/55R16", (20, 100), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (220, 220, 220), 3)
        w.write(img if i % 3 == 1 else cv2.GaussianBlur(img, (21, 21), 0))
    w.release()
    return path


def test_pick_frames_takes_the_sharpest_of_each_window(tmp_path):
    from app.api.demo import pick_frames
    idx = pick_frames(_tire_clip(tmp_path / "c.mp4"), per_s=3, max_frames=90)   # 10 fps -> windows of 3
    assert idx and all(i % 3 == 1 for i in idx)
    assert len(pick_frames(tmp_path / "c.mp4", per_s=10, max_frames=4)) == 4


def test_deferred_scan_upload_analyses_and_copies(client, monkeypatch, tmp_path):
    import time
    _script(monkeypatch, [["GOODYEAR 205/55R16 94W"], ["205/55 R16 94W", "DOT XK3R 2719"], ["GOODYEAR", "DOT XK3R 2719"]])
    c, root = client
    sid = c.post("/demo/session").json()["session"]
    clip = _tire_clip(tmp_path / "v.mp4")
    j = c.post("/demo/scan/upload", data={"session": sid, "tire": "front_left"},
               files={"video": ("flanc.mp4", clip.read_bytes(), "video/mp4")}).json()
    assert j["status"] == "queued"
    for _ in range(100):
        j = c.get(f"/demo/scan/job/{sid}/front_left").json()
        if j["status"] in ("done", "error"):
            break
        time.sleep(0.05)
    assert j["status"] == "done", j
    r = j["result"]
    assert r["saved"] and r["sidewall"]["size_text"].replace(" ", "") == "205/55R1694W"
    assert r["sidewall"]["brand"] == "Goodyear" and r["sidewall"]["dot"]["week"] == 27
    assert sorted(r["copied_to"]) == ["front_right", "rear_left", "rear_right"]
    img = c.get(f"/demo/scan/image/{sid}/front_left/{r['capture']}")
    assert img.status_code == 200 and img.content[:2] == b"\xff\xd8"
    assert c.get(f"/demo/scan/image/{sid}/front_left/..%2Fanalysis.json").status_code in (404, 422)
    assert c.get(f"/demo/session/{sid}").json()["tires"]["rear_right"]["copied_from"] == "front_left"


def test_deferred_scan_unreadable_video(client):
    c, _ = client
    sid = c.post("/demo/session").json()["session"]
    j = c.post("/demo/scan/upload", data={"session": sid, "tire": "front_left"},
               files={"video": ("x.mp4", b"not a video", "video/mp4")}).json()
    assert j["status"] == "error" and c.get(f"/demo/scan/job/{sid}/front_left").json()["status"] == "error"


def test_scan_spare_wheel_size(client, monkeypatch):
    _script(monkeypatch, [["MAX. LOAL 0214393 5/70D17-98M"], ["T125/70D17-98M"], ["T125/70D17 98M"]])
    c, _ = client
    sid = c.post("/demo/session").json()["session"]
    c.post("/demo/scan/start", data={"session": sid, "tire": "front_left"})
    last = _scan(c, sid, "front_left", 3)[-1]
    assert last["fields"]["size"]["value"] == "T125/70 D17" and last["size_done"]
    fin = c.post("/demo/scan/finish", data={"session": sid, "tire": "front_left"}).json()
    assert fin["sidewall"]["size_text"].replace(" ", "") == "T125/70D1798M"
    assert fin["sidewall"]["construction"] == "D" and fin["sidewall"]["load_index"] == 98


def test_unconfirmed_width_is_not_shown(client, monkeypatch):
    """Spare wheel of the 2026-11-28 test: '325' read once for 125, aspect and rim read 3 times."""
    _script(monkeypatch, [["5/70D17-98M"], ["325/70D17-98M"], ["70D17-98M"]])
    c, _ = client
    sid = c.post("/demo/session").json()["session"]
    c.post("/demo/scan/start", data={"session": sid, "tire": "front_left"})
    _scan(c, sid, "front_left", 3)
    sw = c.post("/demo/scan/finish", data={"session": sid, "tire": "front_left"}).json()["sidewall"]
    assert sw.get("size_text") is None and sw.get("width_mm") is None
    assert sw["aspect_ratio"] == 70 and sw["rim_inches"] == 17 and sw["construction"] == "D" and sw["load_index"] == 98


def test_demo_grooves_requires_diverse_examples_and_excludes_query_tire(client, tmp_path, monkeypatch):
    import numpy as np
    from ai.tires.tread_depth import groove_examples

    c, _ = client
    dataset = tmp_path / "dataset"
    monkeypatch.setattr(groove_examples, "DATASET", dataset)
    session = c.post("/demo/session").json()["session"]
    image = np.random.default_rng(0).integers(0, 256, (320, 240, 3), dtype=np.uint8)
    encoded = cv2.imencode(".jpg", image)[1].tobytes()

    def request(tire_id=None, depths=None, photo=encoded):
        data = {"session": session, "tire": "front_left"}
        if tire_id is not None:
            data["tire_id"] = tire_id
        if depths is not None:
            data["mm"] = depths
        return c.post("/demo/grooves", data=data, files={"image": ("tread.jpg", photo, "image/jpeg")})

    assert request("invalid/id", [3, 3, 3]).status_code == 422
    assert request(depths=[3, 3, 3]).status_code == 422
    assert request("one", [3, 3]).status_code == 422
    assert request("one", [3, 3, 3]).status_code == 200
    assert request("unknown").json()["experimental_mm"] == dict.fromkeys(groove_examples.GROOVES)
    other_photo = cv2.imencode(".jpg", 255 - image)[1].tobytes()
    assert request("two", [2, 4, 3], other_photo).status_code == 200
    assert request().json()["experimental_mm"] == {"left": 3.0, "middle": 3.0, "right": None}
    assert request(photo=other_photo).json()["experimental_mm"] == {"left": 2.0, "middle": 4.0, "right": None}
    assert request("two").json()["experimental_mm"] == dict.fromkeys(groove_examples.GROOVES)
    assert request("three", [1, 5, 3]).status_code == 200
    body = request("unknown").json()
    # when there is an estimate it is kept on the tire: the response names that photo
    assert body.pop("capture").startswith("grooves_")
    assert body == {
        "experimental_mm": {"left": 2.0, "middle": 4.0, "right": None},
        "requires_review": True,
    }


def test_grooves_estimate_is_kept_on_the_tire(client, monkeypatch):
    """A groove comparison is saved on the tire (left = outer) and becomes its tread depth."""
    import numpy as np
    import ai.tires.tread_depth.groove_examples as ge
    import app.api.demo as demo
    c, root = client
    monkeypatch.setattr(ge, "compare", lambda dataset, tire_id, frame: {
        "experimental_mm": {"left": 4.0, "middle": 5.0, "right": 6.5}, "requires_review": True})
    sid = c.post("/demo/session").json()["session"]
    img = np.full((400, 300, 3), 90, np.uint8)
    enc = cv2.imencode(".jpg", img)[1].tobytes()
    r = c.post("/demo/grooves", data={"session": sid, "tire": "rear_left"},
               files={"image": ("g.jpg", enc, "image/jpeg")})
    assert r.status_code == 200 and r.json()["experimental_mm"]["middle"] == 5.0
    tread = demo._tread_for(root / sid / "rear_left")
    assert (tread.outer_mm, tread.center_mm, tread.inner_mm) == (4.0, 5.0, 6.5)
    assert tread.method == "groove_reference" and tread.notes


def test_grooves_without_estimate_saves_nothing(client, monkeypatch):
    import numpy as np
    import ai.tires.tread_depth.groove_examples as ge
    c, root = client
    monkeypatch.setattr(ge, "compare", lambda dataset, tire_id, frame: {
        "experimental_mm": {"left": None, "middle": None, "right": None}, "requires_review": True})
    sid = c.post("/demo/session").json()["session"]
    enc = cv2.imencode(".jpg", np.full((400, 300, 3), 90, np.uint8))[1].tobytes()
    c.post("/demo/grooves", data={"session": sid, "tire": "front_left"}, files={"image": ("g.jpg", enc, "image/jpeg")})
    assert not (root / sid / "front_left" / "grooves.json").exists()


def test_burst_photo_delete_recomputes_the_vote(client, monkeypatch):
    """Deleting a photo takes its reading out of the tire's vote."""
    import numpy as np
    import app.api.demo as demo
    c, root = client
    reads = iter([{"size": "205/55R16", "service": "91V", "dots": {}, "dot_strong": [], "raw": [], "ms": 1},
                  {"size": "225/40R18", "service": None, "dots": {}, "dot_strong": [], "raw": [], "ms": 1},
                  {"size": "225/40R18", "service": None, "dots": {}, "dot_strong": [], "raw": [], "ms": 1}])
    monkeypatch.setattr(demo, "_fast_reader", lambda: type("R", (), {"read_all": staticmethod(lambda img: next(reads))})())
    sid = c.post("/demo/session").json()["session"]
    enc = cv2.imencode(".jpg", np.full((60, 60, 3), 90, np.uint8))[1].tobytes()
    names = []
    for _ in range(3):
        r = c.post("/demo/burst/photo", data={"session": sid, "tire": "front_left"},
                   files={"image": ("f.jpg", enc, "image/jpeg")}).json()
        names.append(r["photo"])
    assert r["sidewall"]["size_text"].startswith("225/40")
    out = c.delete(f"/demo/burst/photo/{sid}/front_left/{names[1]}").json()
    assert out["deleted"] and out["photos"] == 2
    # 1 vote each now: a tie, so no size is claimed
    assert out["sidewall"].get("size_text") is None
    out = c.delete(f"/demo/burst/photo/{sid}/front_left/{names[2]}").json()
    assert out["sidewall"]["size_text"].startswith("205/55")
    assert not (root / sid / "front_left" / names[2]).exists()


def test_tread_interval_is_kept_as_interval_never_mm(client, monkeypatch):
    import numpy as np
    import ai.tires.tread_depth.photo_interval as pi
    import app.api.demo as demo
    c, root = client
    monkeypatch.setattr(pi, "estimate_interval", lambda img: {
        "interval": {"label": "3-4 mm", "low_mm": 3.0, "high_mm": 4.0, "confidence": 0.7},
        "box": [0, 0, 10, 10], "grooves": 3, "reason": None})
    sid = c.post("/demo/session").json()["session"]
    enc = cv2.imencode(".jpg", np.full((80, 60, 3), 90, np.uint8))[1].tobytes()
    r = c.post("/demo/tread-interval", data={"session": sid, "tire": "rear_left"},
               files={"image": ("t.jpg", enc, "image/jpeg")}).json()
    assert r["interval"]["label"] == "3-4 mm"
    tread = demo._tread_for(root / sid / "rear_left")
    assert tread.method == "interval_classifier" and tread.interval_estimate.label == "3-4 mm"
    assert tread.inner_mm is None and tread.center_mm is None and tread.outer_mm is None


def test_tread_photo_delete_keeps_the_other_estimates(client, monkeypatch):
    import numpy as np
    import ai.tires.tread_depth.photo_interval as pi
    import app.api.demo as demo
    c, root = client
    out = iter([{"label": "6-7 mm", "low_mm": 6.0, "high_mm": 7.0, "confidence": 0.9},
                {"label": "3-4 mm", "low_mm": 3.0, "high_mm": 4.0, "confidence": 0.6}])
    monkeypatch.setattr(pi, "estimate_interval", lambda img: {"interval": next(out), "box": None, "grooves": 2, "reason": None})
    sid = c.post("/demo/session").json()["session"]
    enc = cv2.imencode(".jpg", np.full((80, 60, 3), 90, np.uint8))[1].tobytes()
    caps = [c.post("/demo/tread-interval", data={"session": sid, "tire": "rear_left"},
                   files={"image": ("t.jpg", enc, "image/jpeg")}).json()["capture"] for _ in range(2)]
    d = root / sid / "rear_left"
    assert demo._tread_for(d).interval_estimate.label == "6-7 mm"  # the most confident
    r = c.delete(f"/demo/tread-photo/{sid}/rear_left/{caps[0]}").json()
    assert r["deleted"] and r["tread"]["interval_estimate"]["label"] == "3-4 mm"
    r = c.delete(f"/demo/tread-photo/{sid}/rear_left/{caps[1]}").json()
    assert r["tread"]["method"] == "not_measured"
