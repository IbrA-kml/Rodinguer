"""Rapid capture endpoints with a simulated photo reader (no paddle, no trained model)."""

import itertools

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from tests.test_coin_gauge import synthetic_coin

_ids = itertools.count(1)

# The fake reader recognises solid-colour test images by their blue channel.
SIZE, DOT, BRAND, BLANK = 10, 20, 30, 40


def solid(tag):
    img = np.full((240, 320, 3), 60, np.uint8)
    img[:, :, 0] = tag
    return img


def fake_reader(img):
    tag = int(np.median(img[:, :, 0]))
    base = {"kind": "other", "size": None, "brand": None, "dot": None, "confidence": 0.0, "ms": 1}
    if abs(tag - SIZE) < 4:
        return {**base, "kind": "sidewall_size", "confidence": 0.9,
                "size": {"text": "205/55R16 91V", "width": "205", "aspect": "55", "construction": "R",
                         "rim": "16", "load_index": "91", "speed": "V", "prefix": None}}
    if abs(tag - DOT) < 4:
        return {**base, "kind": "sidewall_dot", "confidence": 0.8, "dot": {"raw": "DOT XX 2319", "week": 23, "year": 2019}}
    if abs(tag - BRAND) < 4:
        return {**base, "kind": "sidewall_brand", "confidence": 0.8, "brand": "MICHELIN"}
    from app.api.rapid import fallback_analyze
    return fallback_analyze(img)  # coins and blanks: the real fallback (coin gauge)


@pytest.fixture
def client(tmp_path, monkeypatch):
    import app.api.demo as demo
    import app.api.rapid as rapid
    monkeypatch.setattr(demo, "CAPTURES", tmp_path / "captures")
    monkeypatch.setattr(rapid, "get_analyzer", lambda: (fake_reader, "photo_reader"))
    monkeypatch.setattr(rapid, "_ocr_state", {"unavailable": True})
    from app.main import app
    return TestClient(app), tmp_path / "captures"


def shoot(c, sid, img, tire="front_left", shot_at=None, pid=None):
    n = next(_ids)
    enc = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].tobytes()
    r = c.post("/demo/rapid/photo", data={"session": sid, "id": pid or f"p{n:06d}", "tire": tire,
                                          "shot_at": shot_at or 1_000_000 + n},
               files={"image": ("f.jpg", enc, "image/jpeg")})
    assert r.status_code == 200, r.text
    return r.json()


def photo(state, pid):
    return next(p for p in state["photos"] if p["id"] == pid)


def test_page_served(client):
    c, _ = client
    r = c.get("/demo/rapid")
    assert r.status_code == 200 and "Captura ràpida" in r.text


def test_rapid_flow_fills_everything_and_old_demo_reads_it(client):
    c, root = client
    sid = c.post("/demo/rapid/session", data={"vehicle": "Estand 1"}).json()["session"]
    s = shoot(c, sid, solid(SIZE))
    assert s["sidewall"]["size"]["text"] == "205/55 R16 91V"
    shoot(c, sid, solid(BRAND))
    s = shoot(c, sid, solid(DOT))
    assert s["sidewall"]["brand"]["value"] == "Michelin" and s["sidewall"]["dot"]["week"] == 23
    for depth in (3.0, 5.0, 7.0):
        s = shoot(c, sid, synthetic_coin(depth)[0])
    z = s["tires"]["front_left"]["zones"]
    assert [round(z[k]["depth_mm"]) for k in ("inner", "center", "outer")] == [3, 5, 7]
    assert s["tires"]["front_left"]["complete"] and not s["complete"]
    # a 4th coin shot while front_left was still active spills over to the next tire of the walk
    s = shoot(c, sid, synthetic_coin(4.0)[0], tire="front_left")
    assert photo(s, s["photo"])["slot"] == "coin:front_right:inner"
    # unrecognised photo: kept, shown as unused
    s = shoot(c, sid, solid(BLANK))
    assert photo(s, s["photo"])["status"] == "unused" and photo(s, s["photo"])["kind"] == "other"

    # the guided demo's files: sidewall on all 4 tires, coins per tire, summary and PDF work
    for t in ("front_left", "front_right", "rear_left", "rear_right"):
        assert (root / sid / t / "analysis.json").exists()
    summ = c.get(f"/demo/session/{sid}").json()
    assert summ["tires"]["rear_right"]["size_ai"] == "205/55 R16 91V"
    assert summ["tires"]["front_left"]["coin"]["outer"] == pytest.approx(7.0, abs=0.4)
    assert summ["tires"]["front_right"]["coin"]["inner"] == pytest.approx(4.0, abs=0.4)
    pdf = c.get(f"/demo/report.pdf?session={sid}")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")


def test_zones_follow_shooting_order_not_arrival_order(client):
    c, _ = client
    sid = c.post("/demo/rapid/session").json()["session"]
    shoot(c, sid, synthetic_coin(6.0)[0], shot_at=3000, pid="late00")
    shoot(c, sid, synthetic_coin(2.0)[0], shot_at=1000, pid="first0")
    s = shoot(c, sid, synthetic_coin(4.0)[0], shot_at=2000, pid="mid000")
    z = s["tires"]["front_left"]["zones"]
    assert (z["inner"]["photo"], z["center"]["photo"], z["outer"]["photo"]) == ("first0", "mid000", "late00")


def test_retried_upload_is_stored_once(client):
    c, root = client
    sid = c.post("/demo/rapid/session").json()["session"]
    shoot(c, sid, synthetic_coin(5.0)[0], pid="same01", shot_at=10)
    s = shoot(c, sid, synthetic_coin(5.0)[0], pid="same01", shot_at=10)
    assert s.get("duplicate") and len(s["photos"]) == 1
    assert len(list((root / sid / "rapid").glob("*.jpg"))) == 1


def test_reassign_delete_and_manual_values(client):
    c, root = client
    sid = c.post("/demo/rapid/session").json()["session"]
    a = shoot(c, sid, synthetic_coin(3.0)[0])["photo"]
    b = shoot(c, sid, synthetic_coin(5.0)[0])["photo"]
    # move b to rear_left / outer
    s = c.post(f"/demo/rapid/photo/{sid}/{b}", json={"kind": "coin", "tire": "rear_left", "zone": "outer"}).json()
    assert photo(s, b)["slot"] == "coin:rear_left:outer"
    assert s["tires"]["front_left"]["zones"]["center"] is None
    assert (root / sid / "rear_left" / "coin_outer.json").exists()
    assert not (root / sid / "front_left" / "coin_center.json").exists()
    # delete a: its slot is freed and its coin file removed, the photo file is kept
    s = c.post(f"/demo/rapid/photo/{sid}/{a}", json={"deleted": True}).json()
    assert s["tires"]["front_left"]["zones"]["inner"] is None and all(p["id"] != a for p in s["photos"])
    assert not (root / sid / "front_left" / "coin_inner.json").exists()
    # an unreadable photo the mechanic says is a coin gets measured
    x = shoot(c, sid, solid(BLANK))["photo"]
    s = c.post(f"/demo/rapid/photo/{sid}/{x}", json={"kind": "coin"}).json()
    assert photo(s, x)["status"] == "failed"  # no coin in it: never a made-up depth
    # typed sidewall values
    s = c.post(f"/demo/rapid/manual/{sid}", json={"size": "225/45 R17 94W", "brand": "pirelli", "dot": "0821"}).json()
    assert s["sidewall"]["size"]["text"] == "225/45 R17 94W" and s["sidewall"]["brand"]["value"] == "Pirelli"
    assert s["sidewall"]["dot"]["week"] == 8 and s["sidewall"]["dot"]["year"] == 2021
    assert c.get(f"/demo/session/{sid}").json()["tires"]["rear_right"]["size_ai"] == "225/45 R17 94W"
    assert c.post(f"/demo/rapid/manual/{sid}", json={"size": "hola"}).status_code == 422
    assert c.get(f"/demo/rapid/image/{sid}/{a}?w=120").status_code == 200


def test_fallback_reader_contract(monkeypatch):
    import app.api.rapid as rapid
    monkeypatch.setattr(rapid, "_ocr_state", {"unavailable": True})
    r = rapid.fallback_analyze(synthetic_coin(4.0)[0])
    assert r["kind"] == "coin" and r["confidence"] > 0.7 and set(r) >= {"size", "brand", "dot", "ms"}
    assert rapid.fallback_analyze(solid(BLANK))["kind"] == "other"
    # broken reader output is reduced to the contract
    assert rapid._clean_reading({"kind": "banana", "confidence": "x"})["kind"] == "other"


def test_rejects_bad_input(client):
    c, _ = client
    sid = c.post("/demo/rapid/session").json()["session"]
    enc = cv2.imencode(".jpg", solid(BLANK))[1].tobytes()
    base = {"session": sid, "id": "abc123", "tire": "front_left", "shot_at": 1}
    assert c.post("/demo/rapid/photo", data={**base, "session": "../x"},
                  files={"image": ("f.jpg", enc)}).status_code == 422
    assert c.post("/demo/rapid/photo", data={**base, "id": "../../a"}, files={"image": ("f.jpg", enc)}).status_code == 422
    assert c.post("/demo/rapid/photo", data={**base, "tire": "roof"}, files={"image": ("f.jpg", enc)}).status_code == 422
    assert c.post("/demo/rapid/photo", data=base, files={"image": ("f.jpg", b"nope")}).status_code == 400
    assert c.post(f"/demo/rapid/photo/{sid}/zzzzzz", json={"deleted": True}).status_code == 404
    assert c.get(f"/demo/rapid/image/{sid}/..%2Fsession.json").status_code == 404
