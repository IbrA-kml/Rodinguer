"""AI results straight to Tiger Data (TimescaleDB cloud).

Every JSON the AI backend saves under data/rodi/captures/<session>/ (sidewall reading,
coin depth, 360 damage sheet, operator truth) goes through demo._write_json, which calls
`on_write`. From there, in a background thread (the demo never waits for the database):

- the single result is appended to the `ai_result_events` hypertable;
- the whole inspection is rebuilt as ONE JSON document (contract "rodi.inspection/v1",
  `build_report`) and upserted into `ai_inspection_reports`, which the web reads
  through the API (/api/inspections).

Off unless TIGERDATA_DATABASE_URL is set (environment or backend/.env). Only results are
sent, never photos or videos. Tables: database/migrations/007_ai_inspection_reports.sql
(branch web-auth0-tigerdata).
"""

from __future__ import annotations

import json
import logging
import os
import re
import threading
from datetime import datetime, timezone
from pathlib import Path

log = logging.getLogger(__name__)

SCHEMA = "rodi.inspection/v1"
DEBOUNCE_S = 1.5
_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
_timers: dict[str, threading.Timer] = {}
_lock = threading.Lock()
_state = {"warned": False}


def _url() -> str | None:
    url = os.environ.get("TIGERDATA_DATABASE_URL")
    if url:
        return url
    if _ENV_FILE.is_file():  # minimal .env reader (no python-dotenv in the venv)
        for line in _ENV_FILE.read_text().splitlines():
            if line.strip().startswith("TIGERDATA_DATABASE_URL="):
                return line.split("=", 1)[1].strip().strip('"').strip("'") or None
    return None


def enabled() -> bool:
    return bool(_url())


def _connect():
    import psycopg
    return psycopg.connect(_url(), connect_timeout=10, autocommit=True)


# --- what one write means --------------------------------------------------------------

def classify(path: Path, captures: Path) -> tuple[str, str | None, str] | None:
    """(session, tire, kind) of a JSON written under captures/, or None if not an AI result."""
    try:
        rel = path.relative_to(captures)
    except ValueError:
        return None
    parts = rel.parts
    if len(parts) < 2:
        return None
    session, name = parts[0], parts[-1]
    tire = parts[1] if len(parts) >= 3 and parts[1] in ("front_left", "front_right", "rear_left", "rear_right") else None
    if name == "analysis.json" and tire:
        return session, tire, "sidewall"
    if name.startswith("coin_") and name.endswith(".json") and tire:
        return session, tire, "coin"
    if name == "grooves.json" and tire:
        return session, tire, "grooves"
    if name == "tread_interval.json" and tire:
        return session, tire, "tread_interval"
    if name == "tread_changed.json" and tire:
        return session, tire, "tread_changed"
    if name == "truth.json" and tire:
        return session, tire, "truth"
    # ficha_ia.json: the AI's own result next to Rodi's report (reference mode), written later
    if name in ("ficha.json", "ficha_ia.json") and len(parts) >= 3 and parts[1].startswith("video360_"):
        return session, None, "damage_360"
    if name == "session.json":
        return session, None, "session"
    return None  # scan.json, burst.json, job files, raw fichas: working state, not results


# --- the whole inspection as one JSON --------------------------------------------------

# Spanish plate, current (1234-BCD) or old provincial (B-1234-XY), with or without separators
_PLATE_RE = re.compile(r"(\d{4}[\s-]?[B-DF-HJ-NP-TV-Z]{3}|[A-Z]{1,2}[\s-]?\d{4}[\s-]?[A-Z]{1,2})", re.I)


def build_report(session_dir: Path) -> dict:
    from app.api import demo

    meta = demo._read_json(session_dir / "session.json") or {}
    tires = {}
    for t in demo.TIRES:
        td = session_dir / t
        a = demo._read_json(td / "analysis.json") if td.is_dir() else None
        coins = {z: demo._read_json(td / f"coin_{z}.json") for z in demo.ZONES} if td.is_dir() else {}
        tread = demo._tread_for(td).model_dump() if td.is_dir() else {"method": "not_measured"}
        sw = (a or {}).get("sidewall") or None
        if sw:
            sw = {k: v for k, v in sw.items() if k not in ("regions", "raw_text")}
        tires[t] = {
            "sidewall": sw,
            "tread_depth": tread,
            "coins": {z: ({k: c.get(k) for k in ("depth_mm", "confidence", "warnings")} if c else None)
                      for z, c in coins.items()},
            "copied_from": (a or {}).get("copied_from"),
            "requires_review": (a or {}).get("requires_review", True) if a else True,
            "review_reasons": (a or {}).get("review_reasons", []) if a else ["nothing captured"],
            "model_versions": (a or {}).get("model_versions") or {},
            "operator_truth": demo._read_json(td / "truth.json") if td.is_dir() else None,
        }
    videos = []
    for vj in sorted(session_dir.glob("video360_*.json")):
        v = demo._read_json(vj) or {}
        ficha = demo._read_json(session_dir / f"{vj.stem}_ai" / "ficha.json")
        # reference mode: `ficha` is Rodi's report, `ficha_ia` the damage AI on the same video
        ficha_ia = demo._read_json(session_dir / f"{vj.stem}_ai" / "ficha_ia.json") \
            if (ficha or {}).get("modo") == "referencia" else None
        videos.append({"id": vj.stem, "status": (v.get("damage") or {}).get("status"),
                       "reference": (v.get("damage") or {}).get("reference"),
                       "ficha": ficha, "ficha_ia": ficha_ia})
    plate = None
    for v in videos:
        if v["ficha"] and v["ficha"].get("matricula"):
            plate = v["ficha"]["matricula"]
            break
    label = meta.get("vehicle") or None
    if not plate and label and _PLATE_RE.fullmatch(label.strip()):
        # the web panel creates the AI session with the licence plate as the vehicle name
        plate = label.strip().upper().replace(" ", "-")
    return {
        "schema": SCHEMA,
        "session": session_dir.name,
        "created": meta.get("created"),
        "updated": datetime.now(timezone.utc).isoformat(),
        "vehicle": {"label": label, "plate": plate},
        "tires": tires,
        "damage_360": videos,
    }


# --- writing ---------------------------------------------------------------------------

def _push_event(session: str, tire: str | None, kind: str, payload) -> None:
    from psycopg.types.json import Jsonb
    mv = None
    if isinstance(payload, dict):
        mv = json.dumps(payload.get("model_versions")) if payload.get("model_versions") else None
    with _connect() as conn:
        conn.execute("INSERT INTO ai_result_events (session_id, tire_position, kind, model_version, payload) "
                     "VALUES (%s, %s, %s, %s, %s)", (session, tire, kind, mv, Jsonb(payload)))


def push_report(session_dir: Path) -> dict:
    from psycopg.types.json import Jsonb
    rep = build_report(session_dir)
    with _connect() as conn:
        conn.execute(
            """INSERT INTO ai_inspection_reports (session_id, license_plate, vehicle_label, report, schema_version)
               VALUES (%s, %s, %s, %s, %s)
               ON CONFLICT (session_id) DO UPDATE SET
                 license_plate = COALESCE(EXCLUDED.license_plate, ai_inspection_reports.license_plate),
                 vehicle_label = COALESCE(EXCLUDED.vehicle_label, ai_inspection_reports.vehicle_label),
                 report = EXCLUDED.report, schema_version = EXCLUDED.schema_version, updated_at = NOW()""",
            (rep["session"], rep["vehicle"]["plate"], rep["vehicle"]["label"], Jsonb(rep), SCHEMA))
    return rep


def _safe(fn, *a):
    try:
        fn(*a)
    except Exception as e:  # noqa: BLE001 - the database must never break the demo
        if not _state["warned"]:
            log.warning("Tiger Data sync failed (%s): %s", fn.__name__, e)
            _state["warned"] = True


def on_write(path: Path, obj, captures: Path) -> None:
    """Called after every JSON write of the demo; returns at once."""
    if not enabled():
        return
    c = classify(path, captures)
    if not c:
        return
    session, tire, kind = c
    if kind in ("sidewall", "coin", "grooves", "tread_interval", "damage_360", "truth") and not (isinstance(obj, dict) and obj.get("copied_from")):
        threading.Thread(target=_safe, args=(_push_event, session, tire, kind, obj), daemon=True).start()
    session_dir = captures / session
    with _lock:  # many writes in a row (burst, copies to 4 tires): one upsert at the end
        old = _timers.pop(session, None)
        if old:
            old.cancel()
        t = threading.Timer(DEBOUNCE_S, _safe, args=(push_report, session_dir))
        t.daemon = True
        _timers[session] = t
        t.start()
