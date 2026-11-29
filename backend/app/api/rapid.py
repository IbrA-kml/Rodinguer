"""Rapid capture: the mechanic shoots photos one after another, in any order.

Each photo is classified on the server (sidewall size / DOT / brand, coin in the groove,
anything else) and put in its place without the mechanic choosing anything:

- size, brand and DOT are common to the 4 tires (written to one tire and copied to the
  others with demo.propagate_sidewall, exactly like the guided demo);
- a coin photo fills the next free zone (inner -> center -> outer) of the tire that was
  active when it was shot; when that tire already has its 3 zones, it spills over to the
  next tire of the walk around the car (FL -> FR -> RR -> RL).

The index of photos (rapid/index.json) is the only state. Where each photo goes is a
pure function of that index (`assign`), recomputed after every change and then written
into the guided demo's files (analysis.json, coin_<zone>.json), so /demo/session,
/demo/report.pdf and the old page keep working on a rapid session.

Photos are read with ai.tires.photo_reader.analyze_photo when that module exists; until
then `fallback_analyze` (coin gauge, then PaddleOCR when installed) gives the same contract.
"""

from __future__ import annotations

import logging
import re
import shutil
import threading
import time
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from fastapi import APIRouter, Body, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

from app.api import demo

log = logging.getLogger(__name__)
router = APIRouter(prefix="/demo/rapid", tags=["demo-rapid"])

PAGE = Path(__file__).resolve().parents[1] / "demo" / "rapid.html"
TIRES, ZONES = demo.TIRES, demo.ZONES
WALK = ("front_left", "front_right", "rear_right", "rear_left")  # walking around the car
KINDS = ("sidewall_size", "sidewall_dot", "sidewall_brand", "sidewall_other", "coin", "tread", "other")
SIDEWALL_KINDS = {k for k in KINDS if k.startswith("sidewall")}
_ID_RE = re.compile(r"^[a-z0-9]{6,32}$")

# Coin gauge used as a classifier: a sure coin, or a plausible one when OCR read nothing.
COIN_SURE = 0.7
COIN_MAYBE = 0.45
COIN_DEPTH_RANGE = (0.5, 10.0)   # mm; a new car tire has ~8 mm

_locks: dict[str, threading.Lock] = defaultdict(threading.Lock)
_ocr_state = {"unavailable": False}


# --- photo reader ------------------------------------------------------------------

def get_analyzer():
    """analyze_photo from the trained reader, or our fallback with the same contract.

    Imported on every call: a failed import is not cached by Python, so the trained
    reader is picked up as soon as it lands, without restarting the server.
    """
    try:
        from ai.tires.photo_reader import analyze_photo
        return analyze_photo, "photo_reader"
    except Exception as e:  # noqa: BLE001 - missing or broken module: keep working
        if not isinstance(e, ImportError):
            log.warning("photo_reader import failed: %s", e)
        return fallback_analyze, "fallback"


def _ocr_values(img: np.ndarray) -> tuple[dict, str]:
    """Size / brand / DOT read with PaddleOCR, as the guided scan does (empty without paddle)."""
    if _ocr_state["unavailable"]:
        return {}, ""
    try:
        from app.api.tires import get_pipeline
        reader = get_pipeline().reader
        with demo._ocr_lock:
            texts = demo.ocr_texts(reader, img, 0)  # k=0: also one larger turn for DOT/brand
    except ImportError as e:  # paddle not installed on this machine
        _ocr_state["unavailable"] = True
        log.warning("OCR unavailable for rapid capture: %s", e)
        return {}, ""
    except Exception as e:  # noqa: BLE001
        log.warning("OCR failed: %s", e)
        return {}, ""
    return demo.frame_values(texts), " | ".join(t for t in texts if t)


def fallback_analyze(img: np.ndarray) -> dict:
    """Same contract as photo_reader.analyze_photo, with the tools already in the repo."""
    from ai.tires.parser.tire_code import parse_dot
    from ai.tires.tread_depth.coin_gauge import measure_coin_depth

    t0 = time.time()
    out = {"kind": "other", "size": None, "brand": None, "dot": None, "confidence": 0.0}
    m = measure_coin_depth(img)
    coin_ok = m.depth_mm is not None and COIN_DEPTH_RANGE[0] <= m.depth_mm <= COIN_DEPTH_RANGE[1]
    if coin_ok and m.confidence >= COIN_SURE:
        return {**out, "kind": "coin", "confidence": m.confidence, "ms": int((time.time() - t0) * 1000)}
    values, raw = _ocr_values(img)
    if all(p in values for p in demo.SIZE_PARTS):
        svc = values.get("service") or ""
        out["size"] = {"text": None, "width": values["width"], "aspect": values["aspect"],
                       "construction": values.get("construction", "R"), "rim": values["rim"],
                       "load_index": svc[:-1] or None, "speed": svc[-1:] or None,
                       "prefix": values.get("prefix")}
    if values.get("brand"):
        out["brand"] = values["brand"].title()
    if values.get("dot"):
        d = parse_dot(raw)
        if d and d.week and d.year:
            out["dot"] = {"raw": d.raw, "week": d.week, "year": d.year}
    if out["size"]:
        out.update(kind="sidewall_size", confidence=0.7)
    elif out["dot"]:
        out.update(kind="sidewall_dot", confidence=0.6)
    elif out["brand"]:
        out.update(kind="sidewall_brand", confidence=0.6)
    elif coin_ok and m.confidence >= COIN_MAYBE:
        out.update(kind="coin", confidence=m.confidence)
    elif any(p in values for p in demo.SIZE_PARTS):
        out.update(kind="sidewall_other", confidence=0.3)
    out["ms"] = int((time.time() - t0) * 1000)
    return out


def _clean_reading(r: dict) -> dict:
    """Whatever the reader returns, keep only the contract (defensive: new model)."""
    r = r if isinstance(r, dict) else {}
    kind = r.get("kind") if r.get("kind") in KINDS else "other"
    size = r.get("size") if isinstance(r.get("size"), dict) else None
    dot = r.get("dot") if isinstance(r.get("dot"), dict) else None
    try:
        conf = float(r.get("confidence") or 0)
    except (TypeError, ValueError):
        conf = 0.0
    return {"kind": kind, "size": size, "brand": (str(r["brand"]).strip() or None) if r.get("brand") else None,
            "dot": dot, "confidence": round(max(0.0, min(1.0, conf)), 3), "ms": r.get("ms")}


def _measure_coin(img: np.ndarray) -> dict:
    from ai.tires.tread_depth.coin_gauge import measure_coin_depth

    m = measure_coin_depth(img)
    h, w = img.shape[:2]
    return {"depth_mm": m.depth_mm, "confidence": m.confidence, "coin": list(m.coin) if m.coin else None,
            "tread_line_y": m.tread_line_y, "line_source": m.line_source, "mm_per_px": m.mm_per_px,
            "warnings": m.warnings, "width": w, "height": h}


def read_photo(img: np.ndarray) -> dict:
    analyze, source = get_analyzer()
    t0 = time.time()
    try:
        reading = _clean_reading(analyze(img))
    except Exception as e:  # noqa: BLE001 - a reader bug must not lose the photo
        log.warning("%s failed (%s), using fallback", source, e)
        reading, source = _clean_reading(fallback_analyze(img)), "fallback"
    reading["reader"] = source
    if reading["kind"] == "coin":
        reading["coin"] = _measure_coin(img)
    reading["ms"] = int((time.time() - t0) * 1000)
    return reading


# --- size / DOT helpers --------------------------------------------------------------

def size_text(size: dict | None) -> str | None:
    """'205/55 R16 91V' from the reader's size parts (or its own text)."""
    if not size:
        return None
    w, a, r = size.get("width"), size.get("aspect"), size.get("rim")
    if w and a and r:
        txt = f"{size.get('prefix') or ''}{w}/{a} {size.get('construction') or 'R'}{r}"
        if size.get("load_index") and size.get("speed"):
            txt += f" {size['load_index']}{size['speed']}"
        return txt
    return (size.get("text") or "").strip() or None


def parse_manual_dot(text: str) -> dict | None:
    """'2319', '23/19', 'DOT XX 2319' -> {raw, week, year}."""
    from ai.tires.parser.tire_code import parse_dot

    t = (text or "").strip()
    if not t:
        return None
    m = re.fullmatch(r"(\d{1,2})\s*[/ -]\s*(\d{2}|\d{4})", t) or re.fullmatch(r"(\d{2})(\d{2})", t)
    if m:
        week, year = int(m[1]), int(m[2])
        year = year + 2000 if year < 100 else year
        if 1 <= week <= 53 and 2000 <= year <= datetime.now().year:
            return {"raw": t, "week": week, "year": year}
        raise HTTPException(422, "DOT: setmana 1-53 i any vàlid (p. ex. 2319)")
    d = parse_dot(t if t.upper().startswith("DOT") else f"DOT {t}")
    if d and d.week and d.year:
        return {"raw": t, "week": d.week, "year": d.year}
    raise HTTPException(422, "DOT not understood (e.g. 2319)")


# --- index (the only state) ------------------------------------------------------------

def _rapid_dir(session: str) -> Path:
    d = demo._session_dir(session) / "rapid"
    d.mkdir(exist_ok=True)
    return d


def _load(session: str) -> dict:
    return demo._read_json(_rapid_dir(session) / "index.json") or {"photos": {}, "manual": {}}


def _effective(p: dict) -> tuple[str, str | None, str | None]:
    """(kind, tire, zone) after the mechanic's corrections."""
    o = p.get("override") or {}
    return o.get("kind") or p["kind"], o.get("tire") or p["tire_hint"], o.get("zone")


def assign(index: dict) -> dict:
    """Where every photo goes. Pure function of the index: same index, same result."""
    photos = sorted((p for p in index["photos"].values() if not p.get("deleted")),
                    key=lambda p: (p["shot_at"], p["id"]))
    slots = {t: {z: None for z in ZONES} for t in TIRES}
    place: dict[str, dict] = {}

    # 1. coins the mechanic placed by hand (the latest wins a slot)
    for p in photos:
        kind, tire, zone = _effective(p)
        if kind == "coin" and zone and (p.get("coin") or {}).get("depth_mm") is not None:
            old = slots[tire][zone]
            if old:
                place[old] = {"status": "unused", "why": "substituïda"}
            slots[tire][zone] = p["id"]
            place[p["id"]] = {"status": "ok", "slot": f"coin:{tire}:{zone}"}
    # 2. the other coins, in shooting order: next free zone of their tire, then spill over
    for p in photos:
        kind, tire, zone = _effective(p)
        if kind != "coin" or p["id"] in place:
            continue
        if (p.get("coin") or {}).get("depth_mm") is None:
            place[p["id"]] = {"status": "failed", "why": "moneda sense mesura"}
            continue
        pinned = bool((p.get("override") or {}).get("tire"))
        order = [tire] if pinned else WALK[WALK.index(tire):] + WALK[:WALK.index(tire)]
        for t in order:
            free = next((z for z in ZONES if slots[t][z] is None), None)
            if free:
                slots[t][free] = p["id"]
                place[p["id"]] = {"status": "ok", "slot": f"coin:{t}:{free}"}
                break
        else:
            place[p["id"]] = {"status": "unused", "why": "totes les zones plenes"}

    # 3. sidewall: size / DOT from the surest photo, brand by votes; typed values win
    sw = {"size": None, "brand": None, "dot": None}
    best: dict[str, tuple] = {}
    brand_votes: Counter = Counter()
    brand_best: dict[str, tuple] = {}
    for p in photos:
        kind = _effective(p)[0]
        if kind not in SIDEWALL_KINDS:
            continue
        key = (p.get("confidence") or 0, p["shot_at"])
        if size_text(p.get("size")) and key > best.get("size", ((-1, 0), None))[0]:
            best["size"] = (key, p)
        if (p.get("dot") or {}).get("week") and key > best.get("dot", ((-1, 0), None))[0]:
            best["dot"] = (key, p)
        if p.get("brand"):
            b = p["brand"].strip().title()
            brand_votes[b] += 1
            if key > brand_best.get(b, ((-1, 0), None))[0]:
                brand_best[b] = (key, p)
    if "size" in best:
        p = best["size"][1]
        sw["size"] = {"text": size_text(p["size"]), "from": p["id"], "tire": p["tire_hint"]}
    if "dot" in best:
        p = best["dot"][1]
        sw["dot"] = {**{k: p["dot"].get(k) for k in ("raw", "week", "year")}, "from": p["id"], "tire": p["tire_hint"]}
    if brand_votes:
        b = max(brand_votes, key=lambda k: (brand_votes[k], brand_best[k][0]))
        sw["brand"] = {"value": b, "from": brand_best[b][1]["id"], "tire": brand_best[b][1]["tire_hint"]}
    manual = index.get("manual") or {}
    if manual.get("size"):
        sw["size"] = {"text": manual["size"], "from": "manual"}
    if manual.get("brand"):
        sw["brand"] = {"value": manual["brand"], "from": "manual"}
    if manual.get("dot"):
        sw["dot"] = {**manual["dot"], "from": "manual"}
    used = {v["from"] for v in sw.values() if v}
    for p in photos:
        kind = _effective(p)[0]
        if p["id"] in place:
            continue
        if kind in SIDEWALL_KINDS:
            fields = [f for f in ("size", "dot", "brand") if sw[f] and sw[f]["from"] == p["id"]]
            if fields:
                place[p["id"]] = {"status": "ok", "slot": "sidewall:" + ",".join(fields)}
            elif p["id"] in used or p.get("size") or p.get("dot") or p.get("brand"):
                place[p["id"]] = {"status": "unused", "why": "ja hi ha una lectura millor"}
            else:
                place[p["id"]] = {"status": "unused", "why": "flanc sense text llegible"}
        else:
            place[p["id"]] = {"status": "unused", "why": "banda sense moneda" if kind == "tread" else "no reconeguda"}

    tires = {t: {"zones": {z: _coin_view(index["photos"][pid]) if pid else None for z, pid in slots[t].items()},
                 "complete": all(slots[t].values())} for t in TIRES}
    complete = all(sw.values()) and all(v["complete"] for v in tires.values())
    return {"sidewall": sw, "tires": tires, "place": place, "complete": complete,
            "order": [p["id"] for p in photos]}


def _coin_view(p: dict) -> dict:
    c = p.get("coin") or {}
    return {"photo": p["id"], "depth_mm": c.get("depth_mm"), "confidence": c.get("confidence")}


# --- write the guided demo's files (summary, PDF, old page) ------------------------------

def _sidewall_analysis(index: dict, sw: dict, tire: str) -> dict:
    from ai.tires.parser.tire_code import parse_tire_text

    out = {"raw_text": None, "warnings": ["rapid capture"], "flags": [], "regions": [],
           "source": "manual" if any(v and v["from"] == "manual" for v in sw.values()) else "ai"}
    if sw["size"]:
        p = parse_tire_text(sw["size"]["text"])
        out.update(raw_text=sw["size"]["text"], size_text=p.size_text or sw["size"]["text"],
                   width_mm=p.width_mm, aspect_ratio=p.aspect_ratio, construction=p.construction,
                   rim_inches=p.rim_inches, load_index=p.load_index, load_kg=p.load_kg,
                   speed_rating=p.speed_rating, speed_kmh=p.speed_kmh)
    if sw["brand"]:
        out["brand"] = sw["brand"]["value"]
    if sw["dot"]:
        out["dot"] = {"raw": sw["dot"].get("raw") or f"{sw['dot']['week']:02d}{sw['dot']['year'] % 100:02d}",
                      "week": sw["dot"]["week"], "year": sw["dot"]["year"]}
    confs = [index["photos"][v["from"]].get("confidence") or 0 for v in sw.values()
             if v and v["from"] != "manual"]
    found = [f for f in ("size", "brand", "dot") if sw[f]]
    out["confidence"] = round(min(confs) if confs else (1.0 if found else 0.0), 2)
    reasons = [f"{f} not read" for f in ("size", "brand", "dot") if not sw[f]]
    if confs and min(confs) < 0.5:
        reasons.append("low reading confidence")
    return {"tire_id": tire, "sidewall": out, "tread_depth": {"method": "not_measured"},
            "requires_review": bool(reasons), "review_reasons": reasons,
            "model_versions": {"rapid": "photo_reader" if any(p.get("reader") == "photo_reader"
                                                              for p in index["photos"].values()) else "fallback"},
            "rapid": True}


def materialize(session: str, index: dict, state: dict) -> None:
    sdir = demo._session_dir(session)
    sw = state["sidewall"]
    # sidewall: drop what rapid wrote before, write the source tire, copy to the others
    for t in TIRES:
        a = demo._read_json(sdir / t / "analysis.json")
        if a and a.get("rapid"):
            (sdir / t / "analysis.json").unlink()
    if any(sw.values()):
        src = next((v["tire"] for v in (sw["size"], sw["dot"], sw["brand"]) if v and v.get("tire")), WALK[0])
        demo._write_json(demo._tire_dir(session, src) / "analysis.json", _sidewall_analysis(index, sw, src))
        demo.propagate_sidewall(sdir, src, _sidewall_analysis(index, sw, src))
    # coins: one coin_<zone>.json per filled slot; the photo is copied next to it
    rdir = sdir / "rapid"
    for t in TIRES:
        for z in ZONES:
            slot = state["tires"][t]["zones"][z]
            path = sdir / t / f"coin_{z}.json"
            cur = demo._read_json(path)
            if not slot:
                if cur and cur.get("rapid_photo"):
                    path.unlink()
                continue
            p = index["photos"][slot["photo"]]
            if cur and cur.get("rapid_photo") == p["id"]:
                continue
            td = demo._tire_dir(session, t)
            capture = f"coin_{z}_r{p['id']}.jpg"
            if not (td / capture).exists():
                shutil.copyfile(rdir / p["file"], td / capture)
            demo._write_json(path, {"zone": z, **{k: v for k, v in p["coin"].items()},
                                    "method": "coin_reference", "capture": capture, "rapid_photo": p["id"]})


def _photo_view(session: str, p: dict, place: dict) -> dict:
    kind, tire, zone = _effective(p)
    return {"id": p["id"], "shot_at": p["shot_at"], "kind": kind, "auto_kind": p["kind"],
            "tire_hint": p["tire_hint"], "override": p.get("override"), "confidence": p.get("confidence"),
            "reader": p.get("reader"), "size": size_text(p.get("size")), "brand": p.get("brand"),
            "dot": p.get("dot"), "coin": p.get("coin"), "ms": p.get("ms"),
            "thumb": f"/demo/rapid/image/{session}/{p['id']}?w=240",
            "image": f"/demo/rapid/image/{session}/{p['id']}", **place.get(p["id"], {})}


def _state(session: str, index: dict, write: bool = False) -> dict:
    st = assign(index)
    if write:
        materialize(session, index, st)
    meta = demo._read_json(demo._session_dir(session) / "session.json") or {}
    photos = [_photo_view(session, index["photos"][pid], st["place"]) for pid in st["order"]]
    return {"session": session, "vehicle": meta.get("vehicle") or "", "sidewall": st["sidewall"],
            "tires": st["tires"], "complete": st["complete"], "photos": photos, "walk": list(WALK),
            "reader": get_analyzer()[1]}


def _save_index(session: str, index: dict) -> None:
    demo._write_json(_rapid_dir(session) / "index.json", index)


# --- endpoints -------------------------------------------------------------------------

@router.get("", include_in_schema=False)
@router.get("/", include_in_schema=False)
def page():
    return FileResponse(PAGE, media_type="text/html", headers={"Cache-Control": "no-cache"})


@router.post("/session")
def new_session(vehicle: str | None = Form(None)) -> dict:
    sid = demo.new_session(vehicle)["session"]
    path = demo._session_dir(sid) / "session.json"
    demo._write_json(path, {**demo._read_json(path), "mode": "rapid"})
    _save_index(sid, {"photos": {}, "manual": {}})
    return {"session": sid}


@router.get("/state/{session}")
def state(session: str) -> dict:
    return _state(session, _load(session))


@router.post("/photo")
async def photo(session: str = Form(...), id: str = Form(...), tire: str = Form(...),
                shot_at: int = Form(...), image: UploadFile = File(...)) -> dict:
    """One shot. `id` is made by the page, so a retried upload is not stored twice."""
    if not _ID_RE.fullmatch(id or ""):
        raise HTTPException(422, "invalid photo id")
    if tire not in TIRES:
        raise HTTPException(422, f"tire must be one of {TIRES}")
    rdir = _rapid_dir(session)
    with _locks[session]:
        index = _load(session)
        if id in index["photos"]:
            return {"duplicate": True, **_state(session, index)}
    data = await image.read()
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "unreadable image")
    name = f"{shot_at}_{id}.jpg"
    (rdir / name).write_bytes(data)
    reading = await run_in_threadpool(read_photo, img)
    rec = {"id": id, "file": name, "tire_hint": tire, "shot_at": shot_at,
           "received": datetime.now().isoformat(), "width": img.shape[1], "height": img.shape[0], **reading}
    with _locks[session]:
        index = _load(session)
        index["photos"][id] = rec
        _save_index(session, index)
        return {"photo": id, **_state(session, index, write=True)}


def _photo_rec(index: dict, pid: str) -> dict:
    if not _ID_RE.fullmatch(pid or "") or pid not in index["photos"]:
        raise HTTPException(404, "photo not found")
    return index["photos"][pid]


@router.post("/photo/{session}/{pid}")
def correct(session: str, pid: str, kind: str | None = Body(None), tire: str | None = Body(None),
            zone: str | None = Body(None), deleted: bool | None = Body(None), reset: bool = Body(False)) -> dict:
    """The mechanic says what a photo is: kind, and for a coin its tire and zone.

    `deleted` hides it (the file is kept); `reset` goes back to the automatic placement.
    """
    if kind is not None and kind not in KINDS:
        raise HTTPException(422, f"kind must be one of {KINDS}")
    if tire is not None and tire not in TIRES:
        raise HTTPException(422, f"tire must be one of {TIRES}")
    if zone is not None and zone not in ZONES:
        raise HTTPException(422, f"zone must be one of {ZONES}")
    rdir = _rapid_dir(session)
    with _locks[session]:
        index = _load(session)
        p = _photo_rec(index, pid)
        if reset:
            p.pop("override", None)
        if kind or tire or zone:
            o = {"kind": kind or (p.get("override") or {}).get("kind") or p["kind"]}
            if o["kind"] == "coin":
                o.update(tire=tire, zone=zone)
                if not p.get("coin"):  # was read as something else: measure it now
                    p["coin"] = _measure_coin(cv2.imread(str(rdir / p["file"])))
            p["override"] = {k: v for k, v in o.items() if v}
        if deleted is not None:
            p["deleted"] = bool(deleted)
        _save_index(session, index)
        return _state(session, index, write=True)


@router.post("/manual/{session}")
def manual(session: str, size: str | None = Body(None), brand: str | None = Body(None),
           dot: str | None = Body(None)) -> dict:
    """Typed size / brand / DOT (when no photo could be read). Empty string clears it."""
    from ai.tires.parser.tire_code import parse_tire_text

    with _locks[session]:
        index = _load(session)
        m = index.setdefault("manual", {})
        if size is not None:
            size = size.strip()[:40]
            if size and not parse_tire_text(size).has_size:
                raise HTTPException(422, "size not understood (e.g. 205/55 R16 91V)")
            m["size"] = size or None
        if brand is not None:
            m["brand"] = brand.strip()[:40].title() or None
        if dot is not None:
            m["dot"] = parse_manual_dot(dot)
        _save_index(session, index)
        return _state(session, index, write=True)


@router.get("/image/{session}/{pid}")
def image(session: str, pid: str, w: int | None = None):
    rdir = _rapid_dir(session)
    p = _photo_rec(_load(session), pid)
    f = rdir / p["file"]
    if not f.exists():
        raise HTTPException(404, "not found")
    if w:
        w = max(64, min(int(w), 800))
        thumb = rdir / "thumbs" / f"{w}_{p['file']}"
        if not thumb.exists():
            thumb.parent.mkdir(exist_ok=True)
            img = cv2.imread(str(f))
            cv2.imwrite(str(thumb), demo._fit(img, w), [cv2.IMWRITE_JPEG_QUALITY, 80])
        f = thumb
    return FileResponse(f, media_type="image/jpeg", headers={"Cache-Control": "max-age=86400"})
