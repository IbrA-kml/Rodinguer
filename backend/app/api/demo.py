"""Field demo: guided capture on a phone that runs every tire AI and keeps the data.

Everything captured (photos, 360 videos, true size typed by the operator, depth-gauge
readings) is stored under data/rodi/captures/<session>/ (gitignored, never uploaded),
so each test at the stand also becomes evaluation data.
"""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from fastapi import APIRouter, Body, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response

from ai.tires.datasets.registry import BACKEND_ROOT
from app.schemas.tire import TreadDepthResult

router = APIRouter(prefix="/demo", tags=["demo"])

CAPTURES = BACKEND_ROOT / "data" / "rodi" / "captures"
PAGE = Path(__file__).resolve().parents[1] / "demo" / "index.html"
TIRES = ("front_left", "front_right", "rear_left", "rear_right")
ZONES = ("inner", "center", "outer")
_SESSION_RE = re.compile(r"^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$")
_FILE_RE = re.compile(r"^[A-Za-z0-9_.-]{1,80}$")

# --- 360 damage AI (branch ia-360, package rodi_damage) -------------------------------
# Looked up in $IA360_DIR, then ../ia360 next to backend/, then ~/rodi/wt-ia360/ia360.
_IA360_CANDIDATES = [os.environ.get("IA360_DIR"), str(BACKEND_ROOT.parent / "ia360"),
                     str(Path.home() / "rodi" / "wt-ia360" / "ia360")]
_damage_lock = threading.Lock()
_damage_models = None


def _ia360_dir() -> Path | None:
    for c in _IA360_CANDIDATES:
        if c and (Path(c) / "rodi_damage" / "pipeline.py").exists():
            return Path(c)
    return None


# The hood and the tailgate have factory panel gaps that the damage model reads as
# "grieta / pieza desencajada". There, a crack is only kept when the model is very sure.
JOINT_ZONES = {"capo", "porton"}
JOINT_MIN_CONF = 0.8

# Best settings measured against Rodi's PDFs (ia360/comparativa/millores): denser keyframes
# (0.25 s) at imgsz 768 raise recall 0.30 -> 0.48 with ~the same false positives; the
# post-processing defaults stay as before. Zone coherent with the view and stricter
# optica/cristal only fix types/zones (neutral on zone F1).
DAMAGE_SETTINGS = dict(conf=0.15, imgsz=768, ventana_s=0.25, umbral_final=0.15, zona_coherente=True,
                       umbral_clase={"optica_deteriorada": 0.9, "cristal_roto": 0.9})


def filter_panel_gaps(ficha: dict) -> dict:
    """Move probable panel-gap false positives to ficha['filtrados'] (kept for review)."""
    kept, dropped = [], []
    for d in ficha.get("danos", []):
        if d.get("tipo") == "grieta" and d.get("zona") in JOINT_ZONES and d.get("confianza", 0) < JOINT_MIN_CONF:
            dropped.append({**d, "motivo_filtro": "probable junta de carroceria (capó/portón)"})
        else:
            kept.append(d)
    return {**ficha, "danos": kept, "filtrados": ficha.get("filtrados", []) + dropped}


def _run_damage(video_path: Path, out_dir: Path, meta_path: Path) -> None:
    """Background job.

    1. Known HackEPS example video? -> Rodi's report as the reference result, written
       immediately (a few seconds, no waiting for the model or its queue).
    2. The model always runs too (one analysis at a time): it becomes the result for any
       other video, and the side-by-side comparison for an example video.
    """
    global _damage_models
    meta = _read_json(meta_path) or {}
    ref = None
    try:
        root = _ia360_dir()
        if str(root) not in sys.path:
            sys.path.insert(0, str(root))
        try:
            from referencia import ficha_referencia, reconocer
            t0 = time.time()
            name, how = reconocer(video_path)
            if name:
                ficha = ficha_referencia(name, video_path, out_dir)
                ref = {"video": name, "match": how}
                meta["damage"] = {"status": "done", "seconds": round(time.time() - t0, 1),
                                  "n_damages": len(ficha["danos"]), "reference": ref,
                                  "ai": "pending", "dir": out_dir.name}
                _write_json(meta_path, meta)
        except Exception as e:  # noqa: BLE001 - reference mode is optional
            ref = None
            meta.setdefault("notes", []).append(f"reference check failed: {type(e).__name__}: {e}"[:200])

        from rodi_damage import pipeline as damage_pipeline
        Modelos, analizar = damage_pipeline.Modelos, damage_pipeline.analizar
        Ajustes = getattr(damage_pipeline, "Ajustes", None)  # older ia360 packages lack it
        with _damage_lock:  # one analysis at a time; models loaded once
            if _damage_models is None:
                m = root / "modelos"
                _damage_models = Modelos(str(m / "vistas.pt"), str(m / "piezas.pt"), str(m / "danos.pt"))
            if ref is None:
                meta["damage"] = {"status": "running", "started": datetime.now().isoformat()}
            else:
                meta["damage"]["ai"] = "running"
            _write_json(meta_path, meta)
            t0 = time.time()
            ai_dir = out_dir / "ia" if ref else out_dir   # keep the reference ficha.json untouched
            if Ajustes is not None:
                raw = analizar(str(video_path), ai_dir, _damage_models, ajustes=Ajustes(**DAMAGE_SETTINGS))
            else:
                raw = analizar(str(video_path), ai_dir, _damage_models, conf=0.15, imgsz=512,
                               ventana_s=0.5, umbral_final=0.15)
        ficha_ia = filter_panel_gaps(raw)
        if ref:
            # evidence paths relative to out_dir so /demo/files serves them
            for d in ficha_ia["danos"] + ficha_ia.get("filtrados", []):
                for k in ("frame", "recorte", "frame_limpio"):
                    if d.get(k):
                        d[k] = d[k].replace("evidencias/", "evidencias/ia_", 1)
            for f in (ai_dir / "evidencias").glob("*.jpg"):
                os.replace(f, out_dir / "evidencias" / f"ia_{f.name}")
        _write_json(out_dir / "ficha_raw.json", raw)
        _write_json(out_dir / "ficha_ia.json", ficha_ia)
        if ref:
            meta["damage"].update({"ai": "done", "ai_seconds": round(time.time() - t0, 1),
                                   "n_damages_ai": len(ficha_ia["danos"])})
        else:
            _write_json(out_dir / "ficha.json", ficha_ia)
            meta["damage"] = {"status": "done", "seconds": round(time.time() - t0, 1),
                              "n_damages": len(ficha_ia["danos"]), "n_filtered": len(ficha_ia["filtrados"]),
                              "reference": None, "dir": out_dir.name}
    except Exception as e:  # noqa: BLE001 - report any failure to the page
        if ref:
            meta["damage"]["ai"] = "error"
            meta["damage"]["ai_error"] = f"{type(e).__name__}: {e}"[:300]
        else:
            meta["damage"] = {"status": "error", "error": f"{type(e).__name__}: {e}"[:500]}
    _write_json(meta_path, meta)


def _session_dir(session: str) -> Path:
    if not _SESSION_RE.fullmatch(session or ""):
        raise HTTPException(422, "invalid session")
    d = CAPTURES / session
    if not d.is_dir():
        raise HTTPException(404, "session not found")
    return d


def _tire_dir(session: str, tire: str) -> Path:
    if tire not in TIRES:
        raise HTTPException(422, f"tire must be one of {TIRES}")
    d = _session_dir(session) / tire
    d.mkdir(exist_ok=True)
    return d


async def _save_image(upload: UploadFile, dest: Path) -> np.ndarray:
    data = await upload.read()
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "unreadable image")
    dest.write_bytes(data)
    return img


def _write_json(path: Path, obj) -> None:
    """Atomic write: the page polls these files while a background job updates them."""
    tmp = path.with_name(f".{path.name}.{threading.get_ident()}.tmp")
    tmp.write_text(json.dumps(obj, indent=2, ensure_ascii=False, default=str))
    os.replace(tmp, path)
    # AI results also go to Tiger Data (background, only if TIGERDATA_DATABASE_URL is set)
    try:
        from app.storage import tigerdata
        tigerdata.on_write(path, obj, CAPTURES)
    except Exception:  # noqa: BLE001 - never break a save
        pass


def _read_json(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


@router.get("", include_in_schema=False)
@router.get("/", include_in_schema=False)
def page():
    return FileResponse(PAGE, media_type="text/html")


@router.post("/session")
def new_session(vehicle: str | None = Form(None)) -> dict:
    sid = f"{datetime.now():%Y%m%d-%H%M%S}-{secrets.token_hex(3)}"
    d = CAPTURES / sid
    d.mkdir(parents=True)
    _write_json(d / "session.json", {"session": sid, "vehicle": (vehicle or "")[:80],
                                     "created": datetime.now().isoformat()})
    return {"session": sid}


@router.post("/sidewall")
async def sidewall(session: str = Form(...), tire: str = Form(...), image: UploadFile = File(...)):
    from app.api.tires import get_pipeline

    d = _tire_dir(session, tire)
    name = f"sidewall_{int(time.time())}.jpg"
    img = await _save_image(image, d / name)
    res = get_pipeline().analyze(img, tire_id=tire)
    out = json.loads(res.model_dump_json())
    out["capture"] = name
    _write_json(d / "analysis.json", out)
    out["copied_to"] = propagate_sidewall(d.parent, tire, out)
    return out


# --- Sidewall burst: several photos in a row, one voted reading -----------------------
# Field tests 2026-11-28: the video confirmed the size (session 1cc7f1, 205/55 R16 94W)
# but its frames are small and blurred where the DOT is, so the DOT was never confirmed.
# Now the mechanic shoots photos one after another around the tire (full-resolution
# grabs of the live camera, no waiting) and every photo is read while the next ones are
# shot. Each photo gives what it reads (size, load/speed, DOT candidates, brand text); the
# tire's result is the vote over all its photos:
# - size and load/speed: one vote per photo, the leader must beat the runner-up;
# - DOT: weights summed over photos (3 after 'DOT', 2 in the oval, 1 a bare 4-digit read),
#   accepted at >= 2 and above the runner-up: one bare read alone never decides;
# - brand: known brands only (parser list), one vote per photo.
# Each tire has its own DOT: the size/brand are copied to the other tires, the DOT is not.
BURST_FILE_RE = re.compile(r"^burst_[0-9]+\.jpg$")
_burst_lock = threading.Lock()


def _dot_info(code: str) -> dict:
    from datetime import date as _date
    week, year = int(code[:2]), 2000 + int(code[2:])
    today = _date.today()
    age = round((today - _date.fromisocalendar(year, min(week, 52), 1)).days / 365.25, 1)
    return {"raw": f"DOT {code}", "plant_code": None, "date_code": code, "week": week,
            "year": year, "age_years": age}


def _fast_reader():
    from app.api.tires import get_pipeline
    fast = getattr(get_pipeline(), "fast", None)
    if fast is None:
        from ai.tires.ocr_reader.sidewall_fast import SidewallReader
        fast = SidewallReader()
    return fast


def _vote(c: dict) -> tuple[str | None, int]:
    ranked = sorted(c.items(), key=lambda kv: -kv[1])
    if not ranked or (len(ranked) > 1 and ranked[0][1] == ranked[1][1]):
        return None, ranked[0][1] if ranked else 0
    return ranked[0]


def burst_status(state: dict) -> dict:
    sizes, svcs, dots, brands = {}, {}, {}, {}
    for r in state["reads"].values():
        if r.get("size"):
            sizes[r["size"]] = sizes.get(r["size"], 0) + 1
        for d, wgt in (r.get("dots") or {}).items():
            dots[d] = dots.get(d, 0) + wgt
        if r.get("brand"):
            brands[r["brand"]] = brands.get(r["brand"], 0) + 1
    size, n_size = _vote(sizes)
    for r in state["reads"].values():  # load/speed only from photos that read the voted size
        if size and r.get("size") == size and r.get("service"):
            svcs[r["service"]] = svcs.get(r["service"], 0) + 1
    svc, n_svc = _vote(svcs)
    from ai.tires.ocr_reader.sidewall_fast import drop_size_echo
    strong = {d for r in state["reads"].values() for d in r.get("dot_strong") or []}
    dots = drop_size_echo(dots, size, strong)
    dot, w_dot = _vote(dots)
    if w_dot < 2:
        dot = None
    brand, n_brand = _vote(brands)
    return {"photos": len(state["reads"]),
            "fields": {"size": {"value": size, "votes": n_size, "done": bool(size)},
                       "service": {"value": svc, "votes": n_svc, "done": bool(svc)},
                       "dot": {"value": dot, "votes": w_dot, "done": bool(dot),
                               "candidates": sorted(dots.items(), key=lambda kv: -kv[1])[:3]},
                       "brand": {"value": brand, "votes": n_brand, "done": bool(brand)}}}


def build_burst_analysis(tire: str, state: dict) -> dict:
    from ai.tires.parser.tire_code import parse_tire_text

    st = burst_status(state)
    F = st["fields"]
    reads = state["reads"]
    voted = {"size": F["size"]["value"], "service": F["service"]["value"], "brand": F["brand"]["value"]}
    capture = max(reads, key=lambda n: (sum(reads[n].get(k) == v for k, v in voted.items() if v)
                                        + (F["dot"]["value"] in (reads[n].get("dots") or {})), n)) if reads else None
    sw = {"regions": [], "flags": [], "source": "ai",
          "raw_text": " | ".join(t for t in reads[capture]["raw"] if len(t) > 1)[:2000] or None if capture else None,
          "warnings": [f"merged from {st['photos']} photos"]}
    if F["size"]["value"]:
        p = parse_tire_text(F["size"]["value"] + (f" {F['service']['value']}" if F["service"]["value"] else ""))
        sw.update(size_text=p.size_text, width_mm=p.width_mm, aspect_ratio=p.aspect_ratio,
                  construction=p.construction, rim_inches=p.rim_inches, load_index=p.load_index,
                  load_kg=p.load_kg, speed_rating=p.speed_rating, speed_kmh=p.speed_kmh)
    if F["brand"]["value"]:
        sw["brand"] = F["brand"]["value"].title()
    if F["dot"]["value"]:
        sw["dot"] = _dot_info(F["dot"]["value"])
    wanted = ("size", "service", "brand", "dot")
    sw["confidence"] = round(sum(F[f]["done"] for f in wanted) / len(wanted), 2)
    reasons = [f"{f} not read in {st['photos']} photos" for f in wanted if not F[f]["done"]]
    reasons.append("tread depth not measured")
    return {"tire_id": tire, "sidewall": sw, "tread_depth": {"method": "not_measured"},
            "requires_review": True, "review_reasons": reasons, "model_versions": {"burst": "rapidocr"},
            "processing_ms": sum(r.get("ms") or 0 for r in reads.values()),
            "capture": capture, "burst": st}


@router.post("/burst/start")
def burst_start(session: str = Form(...), tire: str = Form(...)) -> dict:
    d = _tire_dir(session, tire)
    with _burst_lock:
        _write_json(d / "burst.json", {"started": datetime.now().isoformat(), "reads": {}})
    return {"ok": True}


@router.post("/burst/photo")
async def burst_photo(session: str = Form(...), tire: str = Form(...), image: UploadFile = File(...)):
    from ai.tires.parser.tire_code import match_brand

    d = _tire_dir(session, tire)
    name = f"burst_{int(time.time() * 1000)}.jpg"
    img = await _save_image(image, d / name)

    def read():
        with _ocr_lock:
            return _fast_reader().read_all(img)
    o = await run_in_threadpool(read)
    brand = match_brand(_GENERIC_WORDS.sub(" ", " ".join(o["raw"]).upper()))
    rec = {"size": o["size"], "service": o["service"], "dots": o["dots"], "dot_strong": o["dot_strong"],
           "brand": str(brand).strip().upper() if brand else None, "raw": o["raw"][:40], "ms": o["ms"]}
    with _burst_lock:
        state = _read_json(d / "burst.json") or {"started": datetime.now().isoformat(), "reads": {}}
        state["reads"][name] = rec
        _write_json(d / "burst.json", state)
        out = build_burst_analysis(tire, state)
        _write_json(d / "analysis.json", out)
        copied = propagate_sidewall(d.parent, tire, out)
    return {**out, "photo": name, "read": {k: rec[k] for k in ("size", "service", "dots", "brand", "ms")},
            "copied_to": copied}


@router.delete("/burst/photo/{session}/{tire}/{name}")
def burst_photo_delete(session: str, tire: str, name: str) -> dict:
    """Take one photo out of its tire's vote (the client or the mechanic deleted it) and
    recompute the reading from the photos that are left."""
    if not BURST_FILE_RE.match(name):
        raise HTTPException(404, "not found")
    d = _tire_dir(session, tire)
    with _burst_lock:
        state = _read_json(d / "burst.json") or {"reads": {}}
        found = state["reads"].pop(name, None) is not None
        (d / name).unlink(missing_ok=True)
        if not found:
            return {"deleted": False, "photos": len(state["reads"])}
        _write_json(d / "burst.json", state)
        out = build_burst_analysis(tire, state)
        _write_json(d / "analysis.json", out)
        copied = propagate_sidewall(d.parent, tire, out)
    return {"deleted": True, "photos": len(state["reads"]), "sidewall": out["sidewall"], "copied_to": copied}


@router.get("/burst/image/{session}/{tire}/{name}")
def burst_image(session: str, tire: str, name: str):
    if not BURST_FILE_RE.match(name):
        raise HTTPException(404, "not found")
    p = _tire_dir(session, tire) / name
    if not p.is_file():
        raise HTTPException(404, "not found")
    return FileResponse(p, media_type="image/jpeg")


# --- Sidewall data is the same on the 4 tires --------------------------------------
# One tire read is enough: size, brand, model and DOT are copied to the other tires
# that have no reading of their own. Tread depth is never copied (measured per tire).

def propagate_sidewall(session_dir: Path, src: str, analysis: dict) -> list[str]:
    copied = []
    for t in TIRES:
        if t == src:
            continue
        p = session_dir / t / "analysis.json"
        cur = _read_json(p)
        if cur and not cur.get("copied_from"):
            continue  # that tire has its own reading: keep it
        p.parent.mkdir(exist_ok=True)
        new = {**analysis, "tire_id": t, "copied_from": src}
        # the DOT belongs to each tire: never copy it, keep one read from that tire's DOT photo
        new["sidewall"] = {**(analysis.get("sidewall") or {}), "dot": None}
        new.pop("dot_capture", None)
        _write_json(p, new)
        copied.append(t)
    return copied


# --- Live sidewall scan (phone video) ------------------------------------------------
# The page sends frames while the operator moves the phone around the tire. Each frame is
# read by PaddleOCR several times (field tests 2026-11-28):
# - at full size it misses big outlined text ('97V' for '205/55R16 91V'); fitted to
#   ~960 px and turned +-8 deg it reads '205/55R16' in nearly every close-up;
# - text on the sides of the tire (DOT, brand) is tilted 30-60 deg, so each frame also
#   tries one larger turn, a different one each frame.
# The sidewall pipeline is not used here: it took ~1.4 s per frame and its CRNN size reads
# were wrong on close-ups ('275/55 R15' for 205/55R16). The size is voted per part
# (width / aspect ratio / rim) and only values that exist count (width ending in 5,
# aspect multiple of 5, rim 12-24). A field is confirmed with MIN_VOTES votes and more
# votes than the runner-up. Only the size is required; brand and DOT are kept when read
# (mobile OCR rarely reads them) and the page stops shortly after the size is confirmed.
SCAN_REQUIRED = ("size",)
SCAN_WANTED = ("brand", "dot")
SCAN_OPTIONAL = ("service",)
SIZE_PARTS = ("width", "aspect", "rim")
MIN_VOTES = 2
SCAN_TURNS = (-30, 30, -45, 45, -60, 60)
_GENERIC_WORDS = re.compile(r"\b(RADIAL|TUBELESS|REINFORCED|EXTRA|LOAD|STEEL|MADE|IN|OUTSIDE|INSIDE|SIDE)\b")
_scan_lock = threading.Lock()
_ocr_lock = threading.Lock()

# construction: R (radial), ZR, D (diagonal, spare wheels), B; OCR often reads R as 8.
# T in front = temporary spare (e.g. T125/70D17 98M).
_SIZE_FULL = re.compile(r"(T)?(\d{3})([/1IL|\\]?)(\d{2})(ZR|R|8|D|B)(\d{2})")
_SIZE_PART = re.compile(r"(\d{2})(ZR|R|D|B)(\d{2})")
_SERVICE = re.compile(r"(?:ZR|R|8|D|B)\d{2}-?(\d{2,3})([HJKLMNPQRSTUVWY])")


def size_parts(text: str) -> dict:
    """Width / aspect / rim / construction / service from noisy OCR text.

    Accepts a slash read as 1, I or L, R read as 8, O read as 0 and S read as 5.
    """
    t = re.sub(r"\s+", "", (text or "").upper()).replace("O", "0").replace("S", "5")
    out = {}
    m = _SIZE_FULL.search(t)
    if m and m[5] == "8" and not m[3]:
        m = None  # "8" as R only after a slash: digit runs like 108200 are not sizes
    if m:
        prefix, w, a, c, r = m[1], int(m[2]), int(m[4]), m[5], int(m[6])
        if 125 <= w <= 355 and w % 10 == 5:
            out["width"] = str(w)
            if prefix:
                out["prefix"] = prefix
    else:
        m = _SIZE_PART.search(t)
        if not m:
            return out
        a, c, r = int(m[1]), m[2], int(m[3])
    if not (25 <= a <= 85 and a % 5 == 0 and 12 <= r <= 24):
        return {}  # aspect and rim must both exist, or nothing of it counts
    out.update(aspect=str(a), rim=str(r), construction="R" if c == "8" else c)
    s = _SERVICE.search(t)
    if s and 60 <= int(s[1]) <= 125:
        out["service"] = f"{int(s[1])}{s[2]}"
    return out


def _fit(img: np.ndarray, long_side: int) -> np.ndarray:
    h, w = img.shape[:2]
    f = long_side / max(h, w)
    return cv2.resize(img, (max(1, int(w * f)), max(1, int(h * f))), interpolation=cv2.INTER_AREA)


def _turn(img: np.ndarray, deg: float) -> np.ndarray:
    """Rotate keeping the whole image (the canvas grows)."""
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), deg, 1.0)
    cos, sin = abs(m[0, 0]), abs(m[0, 1])
    nw, nh = int(h * sin + w * cos), int(h * cos + w * sin)
    m[0, 2] += nw / 2 - w / 2
    m[1, 2] += nh / 2 - h / 2
    return cv2.warpAffine(img, m, (nw, nh), borderMode=cv2.BORDER_REPLICATE)


def ocr_texts(reader, img: np.ndarray, k: int) -> list[str]:
    """PaddleOCR on sidewall close-ups, as few reads as possible (~0.3 s each on the Mac Mini).

    1 read when the fitted frame already gives a whole size; else one more turned +-8 deg
    (both turns when the first read saw part of the size); every 3rd frame one larger turn
    for the tilted text on the sides (DOT, brand).
    """
    half = _fit(img, 960)

    def read(v):
        return " ".join(line.text for line in reader.read(v))

    texts = [read(half)]
    first = size_parts(texts[0])
    if not all(p in first for p in SIZE_PARTS):
        turns = (-8, 8) if first else ((-8,) if k % 2 else (8,))
        texts += [read(_turn(half, d)) for d in turns]
    if k % 3 == 0:
        texts.append(read(_turn(half, SCAN_TURNS[(k // 3) % len(SCAN_TURNS)])))
    return texts


def frame_values(texts: list[str]) -> dict:
    """Votable values of one frame: size parts, load/speed, brand and DOT date."""
    from ai.tires.parser.tire_code import match_brand, parse_dot

    from ai.tires.ocr_reader.sidewall_fast import parse_size

    out = {}
    for t in texts:
        # tyre grammar first (accepts '.'/',' as slash, rejects impossible sizes, '391V' -> 91V)
        p = parse_size(t)
        if p:
            m = re.match(r"(T?)(\d{3})/(\d{2})(ZR|R|D)(\d{2})", p["size"])
            whole = {"width": m[2], "aspect": m[3], "construction": m[4], "rim": m[5]}
            if m[1]:
                whole["prefix"] = m[1]
            if p.get("service"):
                whole["service"] = p["service"]
            for k, v in whole.items():
                out.setdefault(k, v)
            continue
        for k, v in size_parts(t).items():
            out.setdefault(k, v)
    joined = " ".join(t for t in texts if t)
    brand = match_brand(_GENERIC_WORDS.sub(" ", joined.upper()))
    if brand:
        out["brand"] = str(brand).strip().upper()
    dot = parse_dot(joined)
    if dot and dot.week and dot.year:
        out["dot"] = f"{int(dot.week):02d}/{int(dot.year)}"
    return out


def _leader(votes: dict) -> tuple[str | None, int, bool]:
    if not votes:
        return None, 0, False
    ranked = sorted(votes.items(), key=lambda kv: -kv[1])
    value, n = ranked[0]
    runner_up = ranked[1][1] if len(ranked) > 1 else 0
    return value, n, n >= MIN_VOTES and n > runner_up


def scan_status(state: dict) -> dict:
    votes = state["votes"]
    parts = {p: _leader(votes.get(p, {})) for p in SIZE_PARTS}
    w, a, r = (parts[p][0] for p in SIZE_PARTS)
    c = _leader(votes.get("construction", {}))[0] or "R"
    t = _leader(votes.get("prefix", {}))[0] or ""
    fields = {"size": {
        "value": f"{t}{w or '…'}/{a or '…'} {c}{r or '…'}" if (a or r) else None,
        "votes": min(parts[p][1] for p in SIZE_PARTS),
        "done": all(parts[p][2] for p in SIZE_PARTS), "required": True,
        "parts": {p: {"value": v, "votes": n, "done": ok} for p, (v, n, ok) in parts.items()}}}
    for f in SCAN_WANTED + SCAN_OPTIONAL:
        v, n, ok = _leader(votes.get(f, {}))
        fields[f] = {"value": v, "votes": n, "done": ok, "required": False, "wanted": f in SCAN_WANTED}
    fields["size"]["wanted"] = True
    size_done = all(fields[f]["done"] for f in SCAN_REQUIRED)
    return {"frames": state["frames"], "fields": fields, "size_done": size_done,
            "complete": size_done and all(fields[f]["done"] for f in SCAN_WANTED)}


def view_angle(img: np.ndarray) -> float | None:
    """Where around the wheel the phone is (0 = top, clockwise), from the wheel circle.

    The operator moves the phone around the tire without rotating it, so the wheel centre
    moves the other way in the frame: angle of (frame centre - wheel centre). None when no
    circle is found or the whole wheel is centred in the frame.
    """
    h, w = img.shape[:2]
    s = 270 / min(h, w)
    small = cv2.resize(img, (max(1, int(w * s)), max(1, int(h * s))))
    g = cv2.medianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), 5)
    H, W = g.shape
    cs = cv2.HoughCircles(g, cv2.HOUGH_GRADIENT, dp=1.5, minDist=W, param1=120, param2=40,
                          minRadius=int(0.35 * min(H, W)), maxRadius=int(2.0 * max(H, W)))
    if cs is None:
        return None
    x, y, _ = cs[0][0]
    if abs(x - W / 2) < 0.12 * W and abs(y - H / 2) < 0.12 * H:
        return None
    return float((np.degrees(np.arctan2(W / 2 - x, y - H / 2)) + 360) % 360)


@router.post("/scan/angle")
async def scan_angle(image: UploadFile = File(...)) -> dict:
    """Cheap and fast (small frame, a few ms): drives the Face ID style ring."""
    data = await image.read()
    if len(data) > 2_000_000:
        raise HTTPException(413, "send a small frame")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "unreadable image")
    a = view_angle(img)
    return {"angle": None if a is None else round(a, 1)}


def _scan_path(session: str, tire: str) -> Path:
    return _tire_dir(session, tire) / "scan.json"


def _new_scan() -> dict:
    return {"started": datetime.now().isoformat(), "frames": 0, "ms_total": 0, "votes": {}, "reads": {}}


@router.post("/scan/start")
def scan_start(session: str = Form(...), tire: str = Form(...)) -> dict:
    state = _new_scan()
    _write_json(_scan_path(session, tire), state)
    return scan_status(state)


@router.post("/scan/frame")
async def scan_frame(session: str = Form(...), tire: str = Form(...), image: UploadFile = File(...)):
    from fastapi.concurrency import run_in_threadpool

    from app.api.tires import get_pipeline

    d = _tire_dir(session, tire)
    data = await image.read()
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "unreadable image")
    reader = get_pipeline().reader
    with _scan_lock:
        state = _read_json(d / "scan.json") or _new_scan()
    def read():
        with _ocr_lock:  # one PaddleOCR call at a time (the page keeps 2 frames in flight)
            t = time.time()
            return ocr_texts(reader, img, state["frames"]), int((time.time() - t) * 1000)
    texts, ms = await run_in_threadpool(read)
    values = frame_values(texts)
    with _scan_lock:
        state = _read_json(d / "scan.json") or _new_scan()
        state["frames"] += 1
        state["ms_total"] = state.get("ms_total", 0) + ms
        name = None
        if values:  # keep only useful frames: evidence + evaluation data
            name = f"scan_{int(time.time() * 1000)}.jpg"
            (d / name).write_bytes(data)
            state["reads"][name] = {"texts": texts, "values": values}
            for f, v in values.items():
                state["votes"].setdefault(f, {})
                state["votes"][f][v] = state["votes"][f].get(v, 0) + 1
        _write_json(d / "scan.json", state)
    return {**scan_status(state), "frame": name, "read": values, "texts": texts, "frame_ms": ms}


def build_scan_analysis(tire: str, state: dict) -> dict:
    """One sidewall result from the votes (never a value no frame read)."""
    from ai.tires.parser.tire_code import parse_dot, parse_tire_text

    st = scan_status(state)
    reads = state.get("reads", {})
    if not reads:
        return {"tire_id": tire, "sidewall": None, "scan": st, "capture": None,
                "requires_review": True, "review_reasons": ["nothing read"]}
    F = st["fields"]
    # photo shown with the result: the frame that read the most of the voted values
    voted = {k: F[k]["value"] for k in SCAN_WANTED + SCAN_OPTIONAL}
    voted.update({p: F["size"]["parts"][p]["value"] for p in SIZE_PARTS})
    capture = max(reads, key=lambda n: sum(1 for k, v in reads[n]["values"].items() if voted.get(k) == v))
    sw = {"regions": [], "raw_text": " | ".join(t for t in reads[capture]["texts"] if t) or None,
          "warnings": [f"merged from {st['frames']} video frames"], "flags": [], "source": "ai"}
    # only confirmed parts (MIN_VOTES): a width read once ('325' for 125) is not shown
    parts = {p: v["value"] if v["done"] else None for p, v in F["size"]["parts"].items()}
    service = F["service"]["value"] if F["service"]["votes"] >= MIN_VOTES else None
    constr = _leader(state["votes"].get("construction", {}))[0] or "R"
    if all(parts.values()):
        text = F["size"]["value"] + (f" {service}" if service else "")
        p = parse_tire_text(text)
        sw.update(size_text=p.size_text, width_mm=p.width_mm, aspect_ratio=p.aspect_ratio,
                  construction=p.construction, rim_inches=p.rim_inches, load_index=p.load_index,
                  load_kg=p.load_kg, speed_rating=p.speed_rating, speed_kmh=p.speed_kmh)
    else:  # partial size: shown as partial by the page, never completed by guessing
        sw.update(aspect_ratio=int(parts["aspect"]) if parts["aspect"] else None,
                  rim_inches=float(parts["rim"]) if parts["rim"] else None,
                  construction=constr if parts["rim"] else None)
        if service and parts["rim"]:
            sw.update(load_index=int(service[:-1]), speed_rating=service[-1])
    if F["brand"]["value"]:
        sw["brand"] = F["brand"]["value"].title()
    if F["dot"]["value"]:
        n = next(n for n, r in reads.items() if r["values"].get("dot") == F["dot"]["value"])
        dot = parse_dot(" ".join(reads[n]["texts"]))
        if dot:
            sw["dot"] = {"raw": dot.raw, "plant_code": dot.plant_code, "date_code": dot.date_code,
                         "week": dot.week, "year": dot.year, "age_years": dot.age_years}
    wanted = SCAN_REQUIRED + SCAN_WANTED
    sw["confidence"] = round(sum(F[f]["done"] for f in wanted) / len(wanted), 2)
    reasons = [f"{f} not confirmed in {MIN_VOTES} frames" for f in wanted if not F[f]["done"]]
    reasons.append("tread depth not measured")
    return {"tire_id": tire, "sidewall": sw, "tread_depth": {"method": "not_measured"},
            "requires_review": bool(reasons), "review_reasons": reasons,
            "model_versions": {}, "processing_ms": state.get("ms_total"),
            "capture": capture, "scan": st}


@router.post("/scan/finish")
def scan_finish(session: str = Form(...), tire: str = Form(...)) -> dict:
    d = _tire_dir(session, tire)
    with _scan_lock:
        state = _read_json(d / "scan.json")
    if not state:
        raise HTTPException(404, "no scan started for this tire")
    out = build_scan_analysis(tire, state)
    if not out["sidewall"]:
        return {**out, "saved": False, "copied_to": []}
    _write_json(d / "analysis.json", out)
    return {**out, "saved": True, "copied_to": propagate_sidewall(d.parent, tire, out)}


# --- Deferred scan: record, press save, analyse the whole clip on the server -----------
# Reading while filming was too slow and only saw a few frames. Now the operator films
# around the tire (the page still shows the ring), saves, and the server picks the
# sharpest frame of every 1/SCAN_SAMPLES_PER_S s of the clip and reads them all with the
# same voting as above. The page polls the job to show progress and the result.
SCAN_SAMPLES_PER_S = 3
SCAN_MAX_FRAMES = 90
SCAN_EXTRA_FRAMES = 10   # after the size is confirmed, frames still read for brand/DOT
SCAN_NEIGHBOUR_STEP = 3  # frames apart of the extra reads after a frame that saw the size
_SCAN_IMAGE_RE = re.compile(r"^scan_[0-9_]+\.jpg$")
_scan_job_lock = threading.Lock()


def pick_frames(video_path: Path, per_s: int = SCAN_SAMPLES_PER_S, max_frames: int = SCAN_MAX_FRAMES) -> list[int]:
    """Indices of the sharpest frame (variance of the Laplacian) of each 1/per_s s window."""
    cap = cv2.VideoCapture(str(video_path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    win = max(1, int(round(fps / per_s)))
    picks, best, i = [], None, 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        sharp = cv2.Laplacian(cv2.cvtColor(_fit(f, 640), cv2.COLOR_BGR2GRAY), cv2.CV_64F).var()
        if best is None or sharp > best[0]:
            best = (sharp, i)
        i += 1
        if i % win == 0:
            picks.append(best)
            best = None
    if best is not None:
        picks.append(best)
    cap.release()
    if len(picks) > max_frames:  # too long a clip: keep the sharpest, in time order
        picks = sorted(sorted(picks, key=lambda p: -p[0])[:max_frames], key=lambda p: p[1])
    return [i for _, i in picks]


def run_scan_job(video_path: Path, d: Path, tire: str) -> None:
    """Background job: pick frames, read them, vote, save analysis.json, copy to the other tires."""
    from app.api.tires import get_pipeline

    job_path = d / "scan_job.json"
    job = _read_json(job_path) or {}
    try:
        with _scan_job_lock:  # one clip at a time
            job.update(status="selecting")
            _write_json(job_path, job)
            wanted = pick_frames(video_path)
            job.update(status="reading", total=len(wanted), done=0)
            _write_json(job_path, job)
            reader = get_pipeline().reader
            state = _new_scan()
            todo, cap, i, size_at = set(wanted), cv2.VideoCapture(str(video_path)), 0, None
            n_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            while todo:
                ok, f = cap.read()
                if not ok:
                    break
                if i in todo:
                    todo.discard(i)
                    with _ocr_lock:
                        t = time.time()
                        texts = ocr_texts(reader, f, state["frames"])
                        ms = int((time.time() - t) * 1000)
                    values = frame_values(texts)
                    state["frames"] += 1
                    state["ms_total"] += ms
                    # the size is on screen only briefly: read the next frames too for more votes
                    if size_at is None and any(p in values for p in SIZE_PARTS):
                        extra = {j for j in range(i + SCAN_NEIGHBOUR_STEP, i + SCAN_NEIGHBOUR_STEP * 5, SCAN_NEIGHBOUR_STEP)
                                 if j < n_frames} - todo
                        todo |= extra
                        job["total"] = job.get("total", 0) + len(extra)
                    if values:
                        name = f"scan_{video_path.stem.split('_')[1]}_{i:05d}.jpg"
                        cv2.imwrite(str(d / name), _fit(f, 1600), [cv2.IMWRITE_JPEG_QUALITY, 88])
                        state["reads"][name] = {"texts": texts, "values": values, "frame_index": i}
                        for k, v in values.items():
                            state["votes"].setdefault(k, {})
                            state["votes"][k][v] = state["votes"][k].get(v, 0) + 1
                    st = scan_status(state)
                    job.update(done=state["frames"], fields=st["fields"])
                    _write_json(job_path, job)
                    if st["size_done"] and size_at is None:
                        size_at = state["frames"]
                    # done, or size confirmed and EXTRA_FRAMES more read for brand/DOT: stop early
                    if st["complete"] or (size_at is not None and state["frames"] - size_at >= SCAN_EXTRA_FRAMES):
                        break
                i += 1
            cap.release()
            _write_json(d / "scan.json", state)
            out = build_scan_analysis(tire, state)
            copied = []
            if out["sidewall"]:
                _write_json(d / "analysis.json", out)
                copied = propagate_sidewall(d.parent, tire, out)
            job.update(status="done", result={**out, "saved": bool(out["sidewall"]), "copied_to": copied})
    except Exception as e:  # noqa: BLE001 - report any failure to the page
        job.update(status="error", error=f"{type(e).__name__}: {e}"[:500])
    _write_json(job_path, job)


@router.post("/scan/upload")
async def scan_upload(session: str = Form(...), tire: str = Form(...), video: UploadFile = File(...)) -> dict:
    """The clip the operator saved: stored and analysed in the background."""
    d = _tire_dir(session, tire)
    ext = Path(video.filename or "v.mp4").suffix.lower()
    dest = d / f"scan_{int(time.time() * 1000)}{ext if ext in ('.mp4', '.webm', '.mov') else '.mp4'}"
    with open(dest, "wb") as f:
        shutil.copyfileobj(video.file, f)
    cap = cv2.VideoCapture(str(dest))
    readable = cap.isOpened() and int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0) > 0
    cap.release()
    job = {"video": dest.name, "size_mb": round(dest.stat().st_size / 1e6, 1),
           "created": datetime.now().isoformat(), "status": "queued" if readable else "error"}
    if not readable:
        job["error"] = "video not readable"
    _write_json(d / "scan_job.json", job)
    if readable:
        threading.Thread(target=run_scan_job, args=(dest, d, tire), daemon=True).start()
    return job


@router.get("/scan/job/{session}/{tire}")
def scan_job(session: str, tire: str) -> dict:
    job = _read_json(_tire_dir(session, tire) / "scan_job.json")
    if job is None:
        raise HTTPException(404, "no scan uploaded for this tire")
    return job


@router.get("/scan/image/{session}/{tire}/{name}")
def scan_image(session: str, tire: str, name: str):
    """A frame the analysis kept (shown with the result)."""
    if not _SCAN_IMAGE_RE.fullmatch(name):
        raise HTTPException(422, "invalid image name")
    f = _tire_dir(session, tire) / name
    if not f.exists():
        raise HTTPException(404, "not found")
    return FileResponse(f, media_type="image/jpeg")


@router.post("/coin")
async def coin(session: str = Form(...), tire: str = Form(...), zone: str = Form(...),
               image: UploadFile | None = File(None), capture: str | None = Form(None),
               tread_line_y: float | None = Form(None)):
    """New photo (image) or re-measure an existing one (capture + tread_line_y)."""
    from ai.tires.tread_depth.coin_gauge import measure_coin_depth

    if zone not in ZONES:
        raise HTTPException(422, f"zone must be one of {ZONES}")
    d = _tire_dir(session, tire)
    if image is not None:
        capture = f"coin_{zone}_{int(time.time())}.jpg"
        img = await _save_image(image, d / capture)
    else:
        if not capture or not _FILE_RE.fullmatch(capture) or not (d / capture).exists():
            raise HTTPException(422, "image or a valid capture name is required")
        img = cv2.imread(str(d / capture))
    m = measure_coin_depth(img, tread_line_y=tread_line_y)
    h, w = img.shape[:2]
    out = {"zone": zone, "depth_mm": m.depth_mm, "confidence": m.confidence,
           "coin": list(m.coin) if m.coin else None, "tread_line_y": m.tread_line_y,
           "line_source": m.line_source, "mm_per_px": m.mm_per_px, "warnings": m.warnings,
           "method": "coin_reference", "capture": capture, "width": w, "height": h}
    _write_json(d / f"coin_{zone}.json", out)
    return out


@router.post("/grooves")
async def grooves(session: str = Form(...), tire: str = Form(...), tire_id: str | None = Form(None),
                  image: UploadFile = File(...), mm: list[float] | None = Form(None)):
    from ai.tires.tread_depth.groove_examples import DATASET, TIRE_ID, compare, save_example

    _tire_dir(session, tire)
    if (tire_id is None and mm is not None) or (tire_id is not None and not TIRE_ID.fullmatch(tire_id)):
        raise HTTPException(422, "Identificador de pneumàtic no vàlid.")
    data = await image.read(8 * 1024 * 1024 + 1)
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(413, "La imatge supera els 8 MB.")
    if not data:
        raise HTTPException(400, "Imatge buida.")
    frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        raise HTTPException(400, "Imatge il·legible.")
    try:
        if mm is not None and tire_id is not None:
            return {"example": save_example(DATASET, tire_id, frame, mm)}
        res = compare(DATASET, tire_id, frame)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    # keep the estimate on this tire so the panel, the PDF and Tiger Data show it.
    # The guide puts the sidewall on the LEFT of the 3:4 photo (outer sidewall, seen from
    # outside the car): left groove = outer, middle = center, right = inner.
    est = res.get("experimental_mm") or {}
    if any(v is not None for v in est.values()):
        d = _tire_dir(session, tire)
        name = f"grooves_{int(time.time() * 1000)}.jpg"
        cv2.imwrite(str(d / name), frame)
        _write_json(d / "grooves.json", {
            "experimental_mm": est, "outer_mm": est.get("left"), "center_mm": est.get("middle"),
            "inner_mm": est.get("right"), "method": "groove_reference", "capture": name,
            "requires_review": True, "saved": datetime.now().isoformat()})
        return {**res, "capture": name}
    return res


@router.post("/tread-interval")
async def tread_interval(session: str = Form(...), tire: str = Form(...), image: UploadFile = File(...)):
    """Free photo of the tread (no guide, no coin): depth INTERVAL from Models C + D
    (experimental, never mm). Kept on the tire when there is an estimate."""
    from ai.tires.tread_depth.photo_interval import estimate_interval

    d = _tire_dir(session, tire)
    name = f"tread_{int(time.time() * 1000)}.jpg"
    img = await _save_image(image, d / name)

    def run():
        with _ocr_lock:
            return estimate_interval(img)
    try:
        r = await run_in_threadpool(run)
    except FileNotFoundError as exc:  # model weights missing on this server
        raise HTTPException(503, f"Models de la banda no disponibles: {exc}") from exc
    out = {**r, "capture": name, "method": "interval_classifier", "requires_review": True,
           "saved": datetime.now().isoformat()}
    if r["interval"]:
        with _burst_lock:
            cur = _read_json(d / "tread_interval.json") or {}
            by = cur.get("by_capture") or {}
            by[name] = out
            _write_json(d / "tread_interval.json", _tread_interval_state(by))
    else:
        (d / name).unlink(missing_ok=True)
    return out


def _tread_interval_state(by: dict) -> dict:
    """One estimate per tread photo; the tire shows the most confident one."""
    best = max(by.values(), key=lambda x: x["interval"]["confidence"]) if by else None
    return {**(best or {"interval": None}), "by_capture": by}


@router.delete("/tread-photo/{session}/{tire}/{name}")
def tread_photo_delete(session: str, tire: str, name: str) -> dict:
    """A tread photo was deleted: drop its interval estimate (or its groove estimate)."""
    if not re.fullmatch(r"(tread|grooves)_[0-9]+\.jpg", name):
        raise HTTPException(404, "not found")
    d = _tire_dir(session, tire)
    with _burst_lock:
        cur = _read_json(d / "tread_interval.json") or {}
        by = cur.get("by_capture") or {}
        found = by.pop(name, None) is not None
        if found:
            if by:
                _write_json(d / "tread_interval.json", _tread_interval_state(by))
            else:
                (d / "tread_interval.json").unlink(missing_ok=True)
        g = _read_json(d / "grooves.json")
        if g and g.get("capture") == name:
            (d / "grooves.json").unlink(missing_ok=True)
            found = True
        (d / name).unlink(missing_ok=True)
    if found:  # the tread changed: rewrite the report (Tiger Data) from what is left
        _write_json(d / "tread_changed.json", {"at": datetime.now().isoformat(), "removed": name})
    return {"deleted": found, "tread": _tread_for(d).model_dump()}


@router.post("/truth")
def truth(session: str = Body(...), tire: str = Body(...), size_text: str | None = Body(None),
          gauge: dict | None = Body(None), notes: str | None = Body(None)):
    """Ground truth typed by the operator: real size and depth-gauge readings (mm)."""
    d = _tire_dir(session, tire)
    g = {}
    for z in ZONES:
        v = (gauge or {}).get(z)
        if v not in (None, ""):
            v = float(v)
            if not 0 <= v <= 25:
                raise HTTPException(422, "gauge values must be within 0-25 mm")
            g[z] = v
    obj = {"size_text": (size_text or "").strip() or None, "gauge_mm": g,
           "notes": (notes or "")[:500], "saved": datetime.now().isoformat()}
    _write_json(d / "truth.json", obj)
    return obj


@router.post("/video")
async def video(session: str = Form(...), video: UploadFile = File(...), recon: str = Form("auto"),
                car_model: str | None = Form(None)):
    d = _session_dir(session)
    ext = Path(video.filename or "v.mp4").suffix.lower()
    if ext not in (".mp4", ".mov", ".m4v", ".webm"):
        ext = ".mp4"
    dest = d / f"video360_{int(time.time())}{ext}"
    with open(dest, "wb") as f:
        shutil.copyfileobj(video.file, f)
    cap = cv2.VideoCapture(str(dest))
    fps = cap.get(cv2.CAP_PROP_FPS) or 0
    frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    meta = {"file": dest.name, "size_mb": round(dest.stat().st_size / 1e6, 1),
            "width": int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0),
            "height": int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0),
            "fps": round(fps, 1), "duration_s": round(frames / fps, 1) if fps else None,
            "readable": cap.isOpened() and frames > 0}
    if car_model and _FILE_RE.fullmatch(car_model):
        meta["car_model"] = car_model  # template picked by the mechanic for the clean 3D car
    cap.release()
    meta_path = d / f"{dest.stem}.json"
    if not meta["readable"]:
        meta["damage"] = {"status": "error", "error": "video not readable"}
    elif _ia360_dir() is None:
        meta["damage"] = {"status": "unavailable", "error": "damage AI (ia360) not installed on this server"}
    else:
        meta["damage"] = {"status": "queued"}
    _write_json(meta_path, meta)
    if meta["damage"]["status"] == "queued":
        threading.Thread(target=_run_damage, args=(dest, d / f"{dest.stem}_ai", meta_path),
                         daemon=True).start()
    if meta["readable"]:
        from app.api.recon import enqueue_for_upload  # lazy: recon imports this module
        enqueue_for_upload(dest, meta_path, recon if recon in ("auto", "fresh", "off") else "auto")
    return {**meta, "id": dest.stem}


@router.get("/video/{session}/{video_id}")
def video_status(session: str, video_id: str) -> dict:
    d = _session_dir(session)
    if not _FILE_RE.fullmatch(video_id) or not video_id.startswith("video360_"):
        raise HTTPException(422, "invalid video id")
    meta = _read_json(d / f"{video_id}.json")
    if meta is None:
        raise HTTPException(404, "video not found")
    ficha = _read_json(d / f"{video_id}_ai" / "ficha.json")
    ficha_ia = _read_json(d / f"{video_id}_ai" / "ficha_ia.json")
    return {**meta, "id": video_id, "ficha": ficha,
            "ficha_ia": ficha_ia if (ficha or {}).get("modo") == "referencia" else None}


@router.get("/files/{session}/{video_id}/{sub}/{name}")
def video_file(session: str, video_id: str, sub: str, name: str):
    """Evidence images of a damage analysis (evidencias/*.jpg, hoja_contactos.jpg)."""
    d = _session_dir(session)
    if not (_FILE_RE.fullmatch(video_id) and video_id.startswith("video360_")
            and sub in ("evidencias", "root") and _FILE_RE.fullmatch(name) and name.endswith(".jpg")):
        raise HTTPException(422, "invalid path")
    base = d / f"{video_id}_ai"
    f = (base / name) if sub == "root" else (base / sub / name)
    if not f.exists():
        raise HTTPException(404, "not found")
    return FileResponse(f, media_type="image/jpeg")


_VIDEO_TYPES = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm"}


@router.get("/media/{session}/{video_id}")
def video_media(session: str, video_id: str):
    """Original uploaded 360 video (Timamfaya 3D "Veure al vídeo"); FileResponse serves HTTP Range."""
    d = _session_dir(session)
    if not _FILE_RE.fullmatch(video_id) or not video_id.startswith("video360_"):
        raise HTTPException(422, "invalid video id")
    meta = _read_json(d / f"{video_id}.json")
    if meta is None:
        raise HTTPException(404, "video not found")
    name = str(meta.get("file") or "")
    ext = Path(name).suffix.lower()
    if not _FILE_RE.fullmatch(name) or Path(name).stem != video_id or ext not in _VIDEO_TYPES:
        raise HTTPException(422, "invalid video file")
    f = d / name
    if not f.is_file():
        raise HTTPException(404, "not found")
    return FileResponse(f, media_type=_VIDEO_TYPES[ext])


def _tread_for(d: Path) -> TreadDepthResult:
    coins = {z: _read_json(d / f"coin_{z}.json") for z in ZONES}
    vals = {z: (c or {}).get("depth_mm") for z, c in coins.items()}
    if any(v is not None for v in vals.values()):
        return TreadDepthResult(inner_mm=vals["inner"], center_mm=vals["center"],
                                outer_mm=vals["outer"], method="coin_reference")
    g = _read_json(d / "grooves.json")
    if g and any(g.get(k) is not None for k in ("inner_mm", "center_mm", "outer_mm")):
        return TreadDepthResult(inner_mm=g.get("inner_mm"), center_mm=g.get("center_mm"),
                                outer_mm=g.get("outer_mm"), method="groove_reference",
                                notes=["experimental: 3 grooves of one guided photo compared with "
                                       "gauged reference tyres; review with a depth gauge"])
    ti = _read_json(d / "tread_interval.json")
    if ti and ti.get("interval"):
        iv = ti["interval"]
        return TreadDepthResult(method="interval_classifier",
                                interval_estimate={"label": iv["label"], "low_mm": iv["low_mm"],
                                                   "high_mm": iv["high_mm"], "confidence": iv["confidence"]},
                                notes=["experimental: depth interval from a free tread photo "
                                       "(Models C + D); not a measurement, check with a gauge"])
    return TreadDepthResult(method="not_measured")


@router.get("/session/{session}")
def summary(session: str) -> dict:
    d = _session_dir(session)
    tires = {}
    for t in TIRES:
        td = d / t
        a = _read_json(td / "analysis.json") if td.is_dir() else None
        tires[t] = {
            "size_ai": ((a or {}).get("sidewall") or {}).get("size_text") if a else None,
            "copied_from": (a or {}).get("copied_from"),
            "requires_review": (a or {}).get("requires_review") if a else None,
            "coin": {z: (_read_json(td / f"coin_{z}.json") or {}).get("depth_mm") for z in ZONES}
            if td.is_dir() else {},
            "truth": _read_json(td / "truth.json") if td.is_dir() else None,
        }
    videos = sorted(p.stem for p in d.glob("video360_*.json"))
    return {"session": _read_json(d / "session.json"), "tires": tires, "videos": videos}


@router.get("/report.pdf")
def report(session: str, accepted: str | None = None, confirmed: int = 0, video: str | None = None,
           plate: str | None = None, vehicle: str | None = None, color: str | None = None,
           km: str | None = None, order: str | None = None, client: str | None = None,
           center: str | None = None):
    """Rodi Motor Services style entry-inspection PDF (Catalan): damages, tyres, conformity."""
    from app.reports.inspection_report import generate_inspection_report_pdf
    from app.schemas.tire import TireAnalysis

    def clean(v):
        return re.sub(r"[\x00-\x1f]", " ", v or "").strip()[:80]

    d = _session_dir(session)
    ids = None
    if accepted is not None:
        ids = []
        for tok in accepted.split(",")[:200]:
            tok = tok.strip()
            if tok:
                if not re.fullmatch(r"[0-9]{1,5}", tok):
                    raise HTTPException(422, "accepted must be comma-separated integer ids")
                if int(tok) not in ids:
                    ids.append(int(tok))
    # the web sends the id as the AI names it ("video360_<n>"); the bare number works too
    if video is not None and not re.fullmatch(r"(video360_)?[0-9]{1,20}", video):
        raise HTTPException(422, "invalid video id")
    # Always the 4 tyres: one the mechanic did not review shows as "not measured" (the report
    # can be generated with only the 360 video, e.g. when the tyres were skipped).
    analyses = {}
    for t in TIRES:
        td = d / t
        a = _read_json(td / "analysis.json") if td.is_dir() else None
        ta = TireAnalysis.model_validate({k: v for k, v in a.items() if k != "capture"}) if a \
            else TireAnalysis(tire_id=t)
        if td.is_dir():
            ta.tread_depth = _tread_for(td)
        analyses[t] = ta
    meta = _read_json(d / "session.json") or {}
    plate_v = clean(plate) or clean(str(meta.get("vehicle") or ""))
    pdf = generate_inspection_report_pdf(
        d, analyses, session=session, plate=plate_v, vehicle=clean(vehicle), color=clean(color),
        km=clean(km), order=clean(order), client=clean(client), center=clean(center),
        accepted=ids, confirmed=bool(confirmed), video=video, ia360_dir=_ia360_dir())
    fname = re.sub(r"[^A-Za-z0-9_-]", "", plate_v.replace(" ", "-")) or session
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="rodi-{fname}.pdf"'})
