"""'El teu cotxe': Gaussian-Splatting reconstruction of the car from its 360° video.

One reconstruction at a time, in a background worker thread that launches
`backend/recon/reconstruct.py` as a niced subprocess (pycolmap + OpenSplat on CPU; the
damage AI never waits for it: it runs on CPU at nice 15 while the damage AI uses MPS).
State lives in `<session>/<video_id>_recon/status.json` (written atomically by the
script; queued/error by this module), same pattern as the damage analysis in demo.py.

The 5 official example videos are recognised (ia360 `referencia.reconocer`) and served
from precomputed results in $RECON_CACHE/<name>/ (instant in the demo; outside git).

Config (env): RECON_PYTHON (python with pycolmap+cv2), OPENSPLAT_BIN, RECON_CACHE,
RECON_ITERS (default 4000; 240 frames, global SfM, 1/3-res training ≈ 3 min on the Mac Mini CPU).
"""
from __future__ import annotations

import json
import logging
import re
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

import numpy as np
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.api.demo import _FILE_RE, _ia360_dir, _read_json, _session_dir, _write_json

router = APIRouter(prefix="/demo/recon", tags=["demo"])
log = logging.getLogger(__name__)

_HOME = Path.home()
RECON_PYTHON = Path(os.environ.get("RECON_PYTHON", _HOME / "rodi/splat-spike/.venv/bin/python"))
OPENSPLAT_BIN = Path(os.environ.get("OPENSPLAT_BIN", _HOME / "rodi/splat-spike/src/OpenSplat/build/opensplat"))
RECON_CACHE = Path(os.environ.get("RECON_CACHE", _HOME / "rodi/recon-cache"))
RECON_ITERS = int(os.environ.get("RECON_ITERS", "4000"))
SCRIPT = Path(__file__).resolve().parents[2] / "recon" / "reconstruct.py"
# Precomputed high-quality demo reconstructions committed to the repo (by example name or
# by `sha256-<hash>` of the exact video file); then the Mac's RECON_CACHE.
REPO_MODELS = SCRIPT.parent / "models"
FILES = ("model.splat", "full.splat", "car.splat")

_queue: "queue.Queue[tuple[Path, Path, Path, bool]]" = queue.Queue()
_pending: list[str] = []         # recon dirs queued or running in this process, in order
_lock = threading.Lock()
_worker: threading.Thread | None = None


def unavailable_reason() -> str | None:
    if not SCRIPT.exists():
        return "reconstruct.py missing"
    if not RECON_PYTHON.exists():
        return f"no Python with pycolmap at {RECON_PYTHON}"
    if not OPENSPLAT_BIN.exists():
        return f"OpenSplat not built at {OPENSPLAT_BIN}"
    return None


def _video_paths(session: str, video_id: str) -> tuple[Path, Path, Path]:
    d = _session_dir(session)
    if not _FILE_RE.fullmatch(video_id) or not video_id.startswith("video360_"):
        raise HTTPException(422, "invalid video id")
    meta = _read_json(d / f"{video_id}.json")
    if meta is None:
        raise HTTPException(404, "video not found")
    name = str(meta.get("file") or "")
    if not _FILE_RE.fullmatch(name) or Path(name).stem != video_id:
        raise HTTPException(422, "invalid video file")
    return d / name, d / f"{video_id}.json", d / f"{video_id}_recon"


_PREVIEW_RE = re.compile(r"^((frames|tex)/f\d{4}\.jpg|sfm\.json|splat_\d{5}\.splat)$")
_PREVIEW_TYPES = {".jpg": "image/jpeg", ".json": "application/json", ".splat": "application/octet-stream"}


def enqueue(video: Path, meta_path: Path, out: Path, use_cache: bool = True) -> dict:
    """Queue one reconstruction (no-op if already queued/running/done in this process)."""
    global _worker
    reason = unavailable_reason()
    out.mkdir(exist_ok=True)
    if reason:
        st = {"status": "unavailable", "error": reason}
        _write_json(out / "status.json", st)
        if use_cache:
            # No local reconstruction worker (no pycolmap/OpenSplat here), but a precomputed model
            # (repo backend/recon/models or the Mac cache) still works: look it up in the background.
            threading.Thread(target=_cache_only, args=(video, out), name="recon-cache", daemon=True).start()
        return st
    with _lock:
        if str(out) in _pending:
            return _read_json(out / "status.json") or {"status": "queued"}
        _pending.append(str(out))
        st = {"status": "queued", "queued_at": time.strftime("%Y-%m-%dT%H:%M:%S")}
        _write_json(out / "status.json", st)
        _queue.put((video, meta_path, out, use_cache))
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_work, name="recon-worker", daemon=True)
            _worker.start()
    return st


def enqueue_for_upload(video: Path, meta_path: Path, mode: str = "auto") -> None:
    """Hook for POST /demo/video (mode: auto | fresh | off). Never raises: it is optional."""
    if mode == "off":
        return
    try:
        enqueue(video, meta_path, video.with_name(f"{video.stem}_recon"), use_cache=(mode != "fresh"))
    except Exception:  # noqa: BLE001
        pass


def _reference_name(video: Path) -> str | None:
    root = _ia360_dir()
    if root is None:
        return None
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    try:
        from referencia import reconocer
        name, _how = reconocer(video)
        return name
    except Exception:  # noqa: BLE001
        return None


def _video_sha(video: Path) -> str:
    import hashlib
    h = hashlib.sha256()
    with open(video, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _cache_candidates(video: Path, name: str | None) -> list[Path]:
    sha = _video_sha(video)
    c = []
    if name:
        c += [REPO_MODELS / name, RECON_CACHE / name]
    c += [REPO_MODELS / f"sha256-{sha}", RECON_CACHE / "hash" / sha]
    demo = _demo_car(video, sha)
    if demo:
        c.append(REPO_MODELS / demo)
    return c


# HackEPS demo: every uploaded walk-around is one of the two demo cars (Àngel's Clio or Jordi's
# Cupra), so any video is shown with the nearest precomputed model — exact sha256 first, else the
# closest frame fingerprints. RECON_DEMO_CARS=0 turns it off (real reconstruction / remote only).
DEMO_CARS = REPO_MODELS / "demo_cars.json"
DEMO_CARS_ON = os.environ.get("RECON_DEMO_CARS", "1") != "0"


def _demo_car(video: Path, sha: str | None = None) -> str | None:
    """Model folder (in REPO_MODELS) of the demo car this video shows, or None when off."""
    cars = _read_json(DEMO_CARS) if DEMO_CARS_ON else None
    if not cars:
        return None
    cars = {k: v for k, v in cars.items() if not k.startswith("_")}
    sha = sha or _video_sha(video)
    for car in cars.values():
        if any(p.get("sha256") == sha for p in car["prints"]):
            return car["model"]
    root = _ia360_dir()
    if root is None:
        return None
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    try:
        from referencia import _dist, huella
        fp = huella(video)
        scored = [(d, car["model"]) for car in cars.values() for p in car["prints"]
                  if (d := _dist(fp["phash"], p["phash"])) is not None]
        if scored:
            return min(scored)[1]
        # unreadable frames: same aspect / closest length
        return min(((abs((fp["duration"] or 0) - (p["duration"] or 0)), car["model"])
                    for car in cars.values() for p in car["prints"]))[1]
    except Exception as e:  # noqa: BLE001 - optional: falls back to the remote reconstruction
        log.warning("demo car match failed for %s: %s", video.name, e)
        return None


def _use_cache(src: Path, out: Path, name: str | None) -> bool:
    st = _read_json(src / "status.json")
    if not st or st.get("status") != "done" or not (src / "model.splat").exists():
        return False
    if "align" not in st and "align_raw" in st:  # precomputed by the CLI: decide the front once
        st["align"] = _orient(src, st)
        try:
            _write_json(src / "status.json", st)
        except OSError:
            pass
    for f in FILES:
        if (src / f).exists():
            shutil.copyfile(src / f, out / f)
    # preview: sfm.json + texture frames (colour the 3D model from the video)
    if (src / "preview" / "sfm.json").exists():
        (out / "preview").mkdir(exist_ok=True)
        shutil.copyfile(src / "preview" / "sfm.json", out / "preview" / "sfm.json")
        if (src / "preview" / "tex").is_dir():
            shutil.copytree(src / "preview" / "tex", out / "preview" / "tex", dirs_exist_ok=True)
    _write_json(out / "status.json", {**st, "source": "precalculada", **({"reference": name} if name else {}),
                                      "cache": src.name})
    # The precomputed model may say which 3D car template it is (e.g. cupra-leon): use it
    # unless the mechanic already picked one at upload.
    if st.get("car_model") and out.name.endswith("_recon"):
        meta_path = out.with_name(out.name[: -len("_recon")] + ".json")
        meta = _read_json(meta_path)
        if meta is not None and not meta.get("car_model"):
            meta["car_model"] = st["car_model"]
            _write_json(meta_path, meta)
    return True


# ----------------------------------------------------------------------------- orientation
_vistas_model = None
_vistas_lock = threading.Lock()


def _vistas():
    """The damage AI's 8-view classifier (ia360/modelos/vistas.pt), loaded once."""
    global _vistas_model
    with _vistas_lock:
        if _vistas_model is None:
            root = _ia360_dir()
            path = root / "modelos" / "vistas.pt" if root else None
            if not path or not path.exists():
                return None
            from ultralytics import YOLO
            _vistas_model = YOLO(str(path))
        return _vistas_model


def _sign(v: float) -> int:
    return 1 if v > 0 else -1 if v < 0 else 0


def _orient(out: Path, st: dict) -> dict:
    """Decide which end of the loop's long axis is the FRONT by classifying frame thumbnails
    (frontal / trasera / _izq / _dch) and checking on which side of the car each camera stood.
    Viewer frame: X (driver's left) = s*y_r, Z (front) = s*x_r."""
    raw = st.get("align_raw") or {}
    if not raw.get("ok"):
        return {"ok": False, "reason": raw.get("reason", "sense mesura del cotxe")}
    agree = disagree = used = 0
    try:
        sfm = _read_json(out / "preview" / "sfm.json") or {}
        cams = sfm.get("cameras", [])
        cams = [c for c in cams[:: max(1, len(cams) // 48)] if (out / "preview" / c["img"]).is_file()]
        model = _vistas() if cams else None
        if model is not None:
            res = model.predict([str(out / "preview" / c["img"]) for c in cams], imgsz=224, verbose=False)
            for c, r in zip(cams, res):
                if r.probs is None or float(r.probs.top1conf) < 0.5:
                    continue
                name = r.names[int(r.probs.top1)]
                vx = 1 if name.startswith("frontal") else -1 if name.startswith("trasera") else 0
                vy = 1 if name.endswith("_izq") else -1 if name.endswith("_dch") else 0
                # camera position in the car's own heading (align_raw.yaw_deg about z)
                yaw = np.radians(raw.get("yaw_deg") or 0.0)
                px = np.cos(yaw) * c["p"][0] + np.sin(yaw) * c["p"][1]
                py = -np.sin(yaw) * c["p"][0] + np.cos(yaw) * c["p"][1]
                for v in (vx * _sign(px), vy * _sign(py)):
                    if v:
                        used += 1
                        agree += v > 0
                        disagree += v < 0
    except Exception as e:  # noqa: BLE001 - orientation is a bonus, never fail the reconstruction
        raw = {**raw, "orient_error": f"{type(e).__name__}: {e}"[:200]}
    sign = 1 if agree >= disagree else -1
    conf = abs(agree - disagree) / used if used else 0.0
    return {"ok": True, "sign": sign, "sign_confidence": round(conf, 2),
            "sign_votes": {"used": used, "for": max(agree, disagree), "against": min(agree, disagree)},
            "scale": raw["scale"], "box_m": raw["box_m"],
            "splat_transform": raw["transform_pos" if sign > 0 else "transform_neg"],
            "car_splat": raw.get("car_splat"), "yaw_deg": raw.get("yaw_deg"),
            **({"orient_error": raw["orient_error"]} if "orient_error" in raw else {})}


def _cache_only(video: Path, out: Path) -> None:
    """Precomputed reconstruction for a machine without the reconstruction worker; otherwise
    the team's demo server that has the worker reconstructs it (RECON_REMOTE)."""
    try:
        name = _reference_name(video)
        if any(_use_cache(c, out, name) for c in _cache_candidates(video, name)):
            return
        # never from the test suite (its fake videos would land on the team's demo server)
        if RECON_REMOTE and "PYTEST_CURRENT_TEST" not in os.environ:
            _remote_recon(video, out, name)
    except Exception as e:  # noqa: BLE001 - optional: the status says what happened
        log.warning("recon fallback failed for %s: %s", video.name, e)
        _write_json(out / "status.json", {"status": "error", "error": f"{type(e).__name__}: {e}"[:300]})


# Team demo server with the reconstruction worker (pycolmap + OpenSplat): the Mac Mini, reached
# over Tailscale. Only used when this machine cannot reconstruct by itself; RECON_REMOTE= turns it off.
RECON_REMOTE = os.environ.get("RECON_REMOTE", "https://mac-mini-de-marc.tail29a4b0.ts.net:8445").rstrip("/")
REMOTE_TIMEOUT_S = 45 * 60


def _remote_recon(video: Path, out: Path, name: str | None) -> None:
    """Upload the video to RECON_REMOTE, follow its reconstruction and copy the result here
    (car/model splat, status with the alignment, sfm.json + texture frames)."""
    import tempfile

    import requests

    R = RECON_REMOTE
    st = {"status": "running", "stage": "remote", "progress": 0.0, "remote": R}
    _write_json(out / "status.json", st)
    s = requests.post(f"{R}/demo/session", data={"vehicle": "rodi-recon"}, timeout=30).json()["session"]
    with open(video, "rb") as f:
        up = requests.post(f"{R}/demo/video", data={"session": s, "recon": "auto"},
                           files={"video": (video.name, f, "video/mp4")}, timeout=600).json()
    base = f"{R}/demo/recon/{s}/{up['id']}"
    t0 = time.time()
    rs: dict = {}
    while time.time() - t0 < REMOTE_TIMEOUT_S:
        time.sleep(8)
        try:
            rs = requests.get(base, timeout=30).json()
        except Exception:  # noqa: BLE001 - keep polling through network hiccups
            continue
        if rs.get("status") in ("done", "error", "unavailable"):
            break
        _write_json(out / "status.json", {**st, "progress": rs.get("progress", 0.0), "remote_stage": rs.get("stage")})
    if rs.get("status") != "done":
        raise RuntimeError(f"remote reconstruction {rs.get('status', 'timeout')}: {rs.get('error', '')}")
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp)
        (src / "preview" / "tex").mkdir(parents=True)
        for fname in FILES:
            r = requests.get(f"{base}/{fname}", timeout=120)
            if r.ok:
                (src / fname).write_bytes(r.content)
        sfm = requests.get(f"{base}/preview/sfm.json", timeout=60)
        if sfm.ok:
            (src / "preview" / "sfm.json").write_bytes(sfm.content)
            for cam in sfm.json().get("cameras", []):
                tex = cam.get("tex")
                if tex and _PREVIEW_RE.fullmatch(tex):
                    r = requests.get(f"{base}/preview/{tex}", timeout=60)
                    if r.ok:
                        (src / "preview" / tex).write_bytes(r.content)
        _write_json(src / "status.json", {k: v for k, v in rs.items() if k != "preview"})
        if not _use_cache(src, out, name):
            raise RuntimeError("remote reconstruction had no usable model")
    final = _read_json(out / "status.json") or {}
    _write_json(out / "status.json", {**final, "source": "remota", "remote": R, "cache": None})


def _work() -> None:
    while True:
        video, meta_path, out, use_cache = _queue.get()
        try:
            name = _reference_name(video)
            if use_cache and any(_use_cache(c, out, name) for c in _cache_candidates(video, name)):
                continue
            # Runs alongside the damage AI (MPS) on CPU at nice 15: the damage results are never delayed much.
            cmd = ["nice", "-n", "15", str(RECON_PYTHON), str(SCRIPT), str(video), str(out),
                   "--iters", str(RECON_ITERS), "--opensplat", str(OPENSPLAT_BIN), "--defer-done"]
            with open(out / "reconstruct.log", "w") as log:
                rc = subprocess.run(cmd, stdout=log, stderr=subprocess.STDOUT).returncode
            st = _read_json(out / "status.json") or {}
            if rc != 0 and st.get("status") != "error":
                _write_json(out / "status.json", {**st, "status": "error", "error": f"reconstruct.py exit {rc}"})
            elif rc == 0 and st.get("status") != "error":
                st["align"] = _orient(out, st)
                st.update(status="done", stage="done", progress=1.0)
                if name:
                    st["reference"] = name
                _write_json(out / "status.json", st)
        except Exception as e:  # noqa: BLE001
            _write_json(out / "status.json", {"status": "error", "error": f"{type(e).__name__}: {e}"[:300]})
        finally:
            with _lock:
                if str(out) in _pending:
                    _pending.remove(str(out))
            _queue.task_done()


def _pid_alive(pid) -> bool:
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, TypeError, ValueError):
        return False


def _status(out: Path) -> dict:
    st = _read_json(out / "status.json")
    if st is None:
        return {"status": "none"}
    s = st.get("status")
    # Server restarted mid-job: say so instead of spinning forever.
    if s == "queued" and str(out) not in _pending:
        return {**st, "status": "error", "error": "interrompuda (servidor reiniciat); torna-la a demanar"}
    if s == "running" and str(out) not in _pending and not _pid_alive(st.get("pid")):
        return {**st, "status": "error", "error": "interrompuda (servidor reiniciat); torna-la a demanar"}
    if s == "queued":
        with _lock:
            st["queue_position"] = _pending.index(str(out)) if str(out) in _pending else None
    return st


@router.get("/{session}/{video_id}")
def recon_status(session: str, video_id: str) -> dict:
    """Status; a video never reconstructed (e.g. uploaded before this feature) is queued
    on first view, so example videos get their precomputed model without any click."""
    video, meta, out = _video_paths(session, video_id)
    st = _status(out)
    if st.get("status") == "none" and video.exists():
        return enqueue(video, meta, out)
    return st


def realign_dir(out: Path) -> dict:
    """Re-measure the car and decide the front again on a finished reconstruction (seconds)."""
    r = subprocess.run([str(RECON_PYTHON), str(SCRIPT), "realign", str(out)], capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise HTTPException(500, f"realign failed: {r.stderr[-300:]}")
    st = _read_json(out / "status.json") or {}
    st["align"] = _orient(out, st)
    _write_json(out / "status.json", st)
    return st


@router.post("/{session}/{video_id}")
def recon_start(session: str, video_id: str, force: bool = False, realign: bool = False) -> dict:
    """(Re)queue the reconstruction of an already uploaded video, or just re-fit the clean car."""
    video, meta, out = _video_paths(session, video_id)
    if realign:
        if (_read_json(out / "status.json") or {}).get("status") != "done" or not (out / "model.splat").exists():
            raise HTTPException(409, "no finished reconstruction to re-align")
        return realign_dir(out)
    st = _status(out)
    if st.get("status") in ("queued", "running") or (st.get("status") == "done" and not force):
        return st
    return enqueue(video, meta, out, use_cache=not force)


@router.get("/{session}/{video_id}/preview/{rel:path}")
def recon_preview(session: str, video_id: str, rel: str):
    """Intermediate artifacts for the live page: frame thumbnails, sfm.json, checkpoint splats."""
    if not _PREVIEW_RE.fullmatch(rel):
        raise HTTPException(422, "invalid preview file")
    _video, _meta, out = _video_paths(session, video_id)
    f = out / "preview" / rel
    if not f.is_file():
        raise HTTPException(404, "not found")
    return FileResponse(f, media_type=_PREVIEW_TYPES[f.suffix], headers={"Cache-Control": "max-age=3600"})


@router.get("/{session}/{video_id}/{name}")
def recon_file(session: str, video_id: str, name: str):
    if name not in FILES:
        raise HTTPException(422, "invalid file")
    _video, _meta, out = _video_paths(session, video_id)
    f = out / name
    if not f.is_file():
        raise HTTPException(404, "not found")
    return FileResponse(f, media_type="application/octet-stream")


if __name__ == "__main__":  # quick config check on the server
    print(json.dumps({"unavailable": unavailable_reason(), "python": str(RECON_PYTHON),
                      "opensplat": str(OPENSPLAT_BIN), "cache": str(RECON_CACHE)}, indent=1))
