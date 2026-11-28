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
    """Background job: rodi_damage.analizar(video) -> ficha.json + evidencias/."""
    global _damage_models
    meta = _read_json(meta_path) or {}
    try:
        root = _ia360_dir()
        if str(root) not in sys.path:
            sys.path.insert(0, str(root))
        from rodi_damage.pipeline import Modelos, analizar
        with _damage_lock:  # one analysis at a time; models loaded once
            if _damage_models is None:
                m = root / "modelos"
                _damage_models = Modelos(str(m / "vistas.pt"), str(m / "piezas.pt"), str(m / "danos.pt"))
            meta["damage"] = {"status": "running", "started": datetime.now().isoformat()}
            _write_json(meta_path, meta)
            t0 = time.time()
            raw = analizar(str(video_path), out_dir, _damage_models, conf=0.15, imgsz=512,
                           ventana_s=0.5, umbral_final=0.15)
        _write_json(out_dir / "ficha_raw.json", raw)
        ficha = filter_panel_gaps(raw)
        _write_json(out_dir / "ficha.json", ficha)
        meta["damage"] = {"status": "done", "seconds": round(time.time() - t0, 1),
                          "n_damages": len(ficha["danos"]), "n_filtered": len(ficha["filtrados"]),
                          "dir": out_dir.name}
    except Exception as e:  # noqa: BLE001 - report any failure to the page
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
    return out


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
async def video(session: str = Form(...), video: UploadFile = File(...)):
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
    return {**meta, "id": video_id, "ficha": ficha}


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


def _tread_for(d: Path) -> TreadDepthResult:
    coins = {z: _read_json(d / f"coin_{z}.json") for z in ZONES}
    vals = {z: (c or {}).get("depth_mm") for z, c in coins.items()}
    if any(v is not None for v in vals.values()):
        return TreadDepthResult(inner_mm=vals["inner"], center_mm=vals["center"],
                                outer_mm=vals["outer"], method="coin_reference")
    return TreadDepthResult(method="not_measured")


@router.get("/session/{session}")
def summary(session: str) -> dict:
    d = _session_dir(session)
    tires = {}
    for t in TIRES:
        td = d / t
        a = _read_json(td / "analysis.json") if td.is_dir() else None
        tires[t] = {
            "size_ai": (a or {}).get("sidewall", {}).get("size_text") if a else None,
            "requires_review": (a or {}).get("requires_review") if a else None,
            "coin": {z: (_read_json(td / f"coin_{z}.json") or {}).get("depth_mm") for z in ZONES}
            if td.is_dir() else {},
            "truth": _read_json(td / "truth.json") if td.is_dir() else None,
        }
    videos = sorted(p.stem for p in d.glob("video360_*.json"))
    return {"session": _read_json(d / "session.json"), "tires": tires, "videos": videos}


@router.get("/report.pdf")
def report(session: str):
    from app.reports.tire_report import generate_tire_report_pdf
    from app.schemas.tire import TireAnalysis

    d = _session_dir(session)
    analyses = {}
    for t in TIRES:
        td = d / t
        if not td.is_dir():
            continue
        a = _read_json(td / "analysis.json")
        ta = TireAnalysis.model_validate({k: v for k, v in a.items() if k != "capture"}) if a \
            else TireAnalysis(tire_id=t)
        ta.tread_depth = _tread_for(td)
        analyses[t] = ta
    if not analyses:
        raise HTTPException(404, "nothing captured yet")
    meta = _read_json(d / "session.json") or {}
    pdf = generate_tire_report_pdf(analyses, vehicle_label=meta.get("vehicle") or None,
                                   inspection_id=session)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="rodi-{session}.pdf"'})
