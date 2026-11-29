#!/usr/bin/env python
"""Offline grading and inspection CLI for Rodi Vision (Tire AI).

Runs 100% offline (no network, Auth0, or DB required) and strictly on CPU by default
to avoid interfering with GPU/MPS workloads.

Examples:
    .venv/bin/python scripts/grade_cli.py sidewall img1.jpg img2.jpg --out sidewall.json
    .venv/bin/python scripts/grade_cli.py tread --inner 5.2 --center 5.5 --outer 5.0
    .venv/bin/python scripts/grade_cli.py tread
    .venv/bin/python scripts/grade_cli.py report analyses.json --out informe.pdf
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import sys
import time
from pathlib import Path
from typing import Any

# Ensure offline-safe environment defaults before importing ML dependencies.
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
os.environ.setdefault("HF_HUB_OFFLINE", "1")

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.schemas.tire import SidewallResult, TireAnalysis, TreadDepthResult  # noqa: E402


def _build_unavailable_analysis(
    tire_id: str | None,
    reason: str,
    warning: str,
) -> TireAnalysis:
    return TireAnalysis(
        tire_id=tire_id,
        sidewall=SidewallResult(
            confidence=0.0,
            warnings=[warning],
            source="ai",
        ),
        tread_depth=TreadDepthResult(
            method="not_measured",
            notes=["requires gauge measurement or calibrated capture"],
        ),
        requires_review=True,
        review_reasons=[reason, "tire size not read", "tread depth not measured"],
        model_versions={},
        processing_ms=0,
    )


def _load_sidewall_pipeline(weights: Path, device: str) -> tuple[Any | None, dict[str, Any]]:
    from ai.tires.ocr_reader.crnn import DEFAULT_WEIGHTS as CRNN_DEFAULT_WEIGHTS
    from ai.tires.pipeline import SidewallPipeline

    models_status: dict[str, Any] = {
        "sidewall_detector": {
            "available": False,
            "weights": str(weights),
            "note": None,
        },
        "size_dot_crnn": {
            "available": False,
            "weights": str(CRNN_DEFAULT_WEIGHTS),
            "note": None,
        },
        "ocr": {
            "available": False,
            "version": None,
            "note": None,
        },
    }

    try:
        with contextlib.redirect_stdout(sys.stderr):
            pipe = SidewallPipeline.default(weights=weights, device=device)
    except Exception as exc:  # pragma: no cover - defensive fallback
        models_status["ocr"]["note"] = f"pipeline init failed: {exc}"
        return None, models_status

    if pipe.detector is not None:
        models_status["sidewall_detector"]["available"] = True
        models_status["sidewall_detector"]["version"] = pipe.detector.version
    else:
        models_status["sidewall_detector"]["note"] = (
            f"weights not found at {weights}; running OCR-only fallback"
        )

    if pipe.line_reader is not None:
        models_status["size_dot_crnn"]["available"] = True
        models_status["size_dot_crnn"]["version"] = pipe.line_reader.version
    else:
        models_status["size_dot_crnn"]["note"] = (
            f"weights not found at {CRNN_DEFAULT_WEIGHTS}; Size/DOT read with PaddleOCR"
        )

    models_status["ocr"]["available"] = True
    models_status["ocr"]["version"] = pipe.reader.version
    return pipe, models_status


def cmd_sidewall(args: argparse.Namespace) -> int:
    import cv2

    t0 = time.perf_counter()
    weights = Path(args.weights)
    device = args.device

    pipe, models_status = _load_sidewall_pipeline(weights=weights, device=device)
    tire_ids: list[str] = args.tire_ids or []
    entries: list[dict[str, Any]] = []

    for idx, img_arg in enumerate(args.images):
        tire_id = tire_ids[idx] if idx < len(tire_ids) else None
        img_path = Path(img_arg)

        if not img_path.exists():
            entries.append(
                {
                    "image": str(img_arg),
                    "tire_id": tire_id,
                    "status": "error",
                    "error": "image file not found",
                    "analysis": _build_unavailable_analysis(
                        tire_id=tire_id,
                        reason="image file not found",
                        warning=f"image file not found: {img_arg}",
                    ).model_dump(),
                }
            )
            continue

        img = cv2.imread(str(img_path))
        if img is None:
            entries.append(
                {
                    "image": str(img_arg),
                    "tire_id": tire_id,
                    "status": "error",
                    "error": "unreadable image",
                    "analysis": _build_unavailable_analysis(
                        tire_id=tire_id,
                        reason="unreadable image",
                        warning=f"could not decode image: {img_arg}",
                    ).model_dump(),
                }
            )
            continue

        if pipe is None:
            note = models_status["ocr"]["note"] or "sidewall pipeline unavailable"
            entries.append(
                {
                    "image": str(img_arg),
                    "tire_id": tire_id,
                    "status": "degraded",
                    "error": note,
                    "analysis": _build_unavailable_analysis(
                        tire_id=tire_id,
                        reason="sidewall pipeline unavailable",
                        warning=note,
                    ).model_dump(),
                }
            )
            continue

        try:
            with contextlib.redirect_stdout(sys.stderr):
                analysis = pipe.analyze(img, tire_id=tire_id)
            degraded = not models_status["sidewall_detector"]["available"]
            if degraded and "sidewall detector unavailable" not in analysis.review_reasons:
                analysis.review_reasons.append("sidewall detector unavailable")
                analysis.requires_review = True
            entries.append(
                {
                    "image": str(img_arg),
                    "tire_id": tire_id,
                    "status": "degraded" if degraded else "ok",
                    "error": None,
                    "analysis": analysis.model_dump(),
                }
            )
        except Exception as exc:
            err_msg = f"inference failed: {exc}"
            models_status["ocr"]["available"] = False
            models_status["ocr"]["note"] = err_msg
            entries.append(
                {
                    "image": str(img_arg),
                    "tire_id": tire_id,
                    "status": "degraded",
                    "error": err_msg,
                    "analysis": _build_unavailable_analysis(
                        tire_id=tire_id,
                        reason="sidewall inference failed",
                        warning=err_msg,
                    ).model_dump(),
                }
            )

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    payload = {
        "command": "sidewall",
        "device": device,
        "elapsed_ms": elapsed_ms,
        "models_status": models_status,
        "results": entries,
    }
    output_json = json.dumps(payload, indent=2, ensure_ascii=False)

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output_json + "\n", encoding="utf-8")
        print(
            f"[grade_cli] sidewall: processed {len(entries)} image(s) -> {out_path} "
            f"in {elapsed_ms / 1000:.2f}s (device={device})",
            file=sys.stderr,
        )
    else:
        print(output_json)
        print(
            f"[grade_cli] sidewall: processed {len(entries)} image(s) "
            f"in {elapsed_ms / 1000:.2f}s (device={device})",
            file=sys.stderr,
        )
    return 0


def cmd_tread(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    vals = (args.inner, args.center, args.outer)
    for name, v in zip(("inner", "center", "outer"), vals):
        if v is not None and not 0.0 <= v <= 25.0:
            print(
                f"[grade_cli] error: --{name} must be within 0-25 mm (got {v})",
                file=sys.stderr,
            )
            return 2

    if getattr(args, "image", None):
        # Level 3 from a photo: the 3 grooves of one guided photo (arc protocol, 3:4,
        # sidewall on the left) compared with gauged reference tyres. Experimental.
        import cv2
        from ai.tires.tread_depth.groove_examples import DATASET, compare

        frame = cv2.imread(str(args.image))
        if frame is None:
            print(f"[grade_cli] error: unreadable image {args.image}", file=sys.stderr)
            return 2
        try:
            est = compare(Path(args.dataset) if args.dataset else DATASET, args.tire_id, frame)["experimental_mm"]
        except ValueError as exc:
            print(f"[grade_cli] error: {exc}", file=sys.stderr)
            return 2
        got = any(v is not None for v in est.values())
        result = TreadDepthResult(
            outer_mm=est.get("left"), center_mm=est.get("middle"), inner_mm=est.get("right"),
            method="groove_reference" if got else "not_measured",
            notes=["experimental: guided groove photo vs gauged reference tyres; review with a gauge"]
            if got else ["not enough gauged reference tyres to estimate these grooves"],
        )
        vals = ()
    else:
        result = None
    measured = any(v is not None for v in vals)
    result = result or TreadDepthResult(
        inner_mm=args.inner,
        center_mm=args.center,
        outer_mm=args.outer,
        method="manual_gauge" if measured else "not_measured",
        notes=[] if measured else ["requires gauge measurement or calibrated capture"],
    )
    output_json = result.model_dump_json(indent=2)
    elapsed_ms = int((time.perf_counter() - t0) * 1000)

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output_json + "\n", encoding="utf-8")

    print(output_json)
    print(
        f"[grade_cli] tread: method={result.method} "
        f"in {elapsed_ms / 1000:.3f}s"
        + (f" -> {args.out}" if args.out else ""),
        file=sys.stderr,
    )
    return 0


def cmd_parse(args: argparse.Namespace) -> int:
    """Level 1: one JSON per transcribed text."""
    import re as _re

    from ai.tires.parser.tire_code import parse_tire_text

    out = []
    for text in args.text:
        m = _re.search(r"DOT[\s:.]*[A-Z0-9 ]*?(\d{4})\b", text.upper())
        dot_text = text[text.upper().find("DOT"):] if "DOT" in text.upper() else None
        parsed = parse_tire_text(text, dot_text=dot_text).to_dict()
        if parsed.get("dot") is None and m:
            parsed["dot_date_code"] = m.group(1)
        out.append({"input": text, **parsed})
    js = json.dumps(out if len(out) > 1 else out[0], indent=2, ensure_ascii=False, default=str)
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(js + "\n", encoding="utf-8")
    print(js)
    return 0


def cmd_report(args: argparse.Namespace) -> int:
    from app.reports.tire_report import generate_tire_report_pdf, load_analyses_from_json

    t0 = time.perf_counter()
    in_path = Path(args.analyses)
    if not in_path.exists():
        print(f"[grade_cli] error: input file not found: {in_path}", file=sys.stderr)
        return 2

    try:
        raw_data = json.loads(in_path.read_text(encoding="utf-8"))
        slots = load_analyses_from_json(raw_data)
    except Exception as exc:
        print(f"[grade_cli] error: invalid analyses JSON ({exc})", file=sys.stderr)
        return 2

    inspection_id = args.inspection_id
    vehicle_label = args.vehicle
    if isinstance(raw_data, dict):
        if not inspection_id and isinstance(raw_data.get("inspection_id"), str):
            inspection_id = raw_data["inspection_id"]
        if not vehicle_label and isinstance(raw_data.get("vehicle"), dict):
            veh = raw_data["vehicle"]
            parts = [str(veh[k]) for k in ("make", "model", "reference") if veh.get(k)]
            if parts:
                vehicle_label = " ".join(parts)

    pdf_bytes = generate_tire_report_pdf(
        slots,
        output_path=args.out,
        vehicle_label=vehicle_label,
        inspection_id=inspection_id,
    )
    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    count = sum(1 for v in slots.values() if v is not None)
    print(
        f"[grade_cli] report: generated 1-page PDF ({len(pdf_bytes)} bytes, {count}/4 tires) "
        f"-> {args.out} in {elapsed_ms / 1000:.3f}s",
        file=sys.stderr,
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    from ai.tires.sidewall_detector.detector import DEFAULT_WEIGHTS

    ap = argparse.ArgumentParser(
        prog="grade_cli.py",
        description="Rodi Vision offline grading CLI (CPU-only by default).",
    )
    sub = ap.add_subparsers(dest="command", required=True)

    p_sw = sub.add_parser(
        "sidewall",
        help="Run SidewallPipeline on one or more tire photos (CPU).",
    )
    p_sw.add_argument("images", nargs="+", help="Path(s) to tire sidewall image(s)")
    p_sw.add_argument("--out", type=Path, help="Output JSON file path")
    p_sw.add_argument(
        "--weights",
        default=str(DEFAULT_WEIGHTS),
        help="Path to YOLO sidewall detector weights (optional; falls back if missing)",
    )
    p_sw.add_argument(
        "--device",
        default="cpu",
        help="Inference device (default: cpu; keep cpu to avoid GPU/MPS contention)",
    )
    p_sw.add_argument(
        "--tire-ids",
        nargs="*",
        default=None,
        help="Optional tire positions matching input images (e.g. front_left front_right)",
    )
    p_sw.set_defaults(func=cmd_sidewall)

    p_tr = sub.add_parser(
        "tread",
        help="Build a TreadDepthResult JSON from manual depth-gauge values (or unmeasured).",
    )
    p_tr.add_argument("--inner", type=float, default=None, help="Inner groove depth in mm (0-25)")
    p_tr.add_argument("--center", type=float, default=None, help="Center groove depth in mm (0-25)")
    p_tr.add_argument("--outer", type=float, default=None, help="Outer groove depth in mm (0-25)")
    p_tr.add_argument("--out", type=Path, help="Optional output JSON file path")
    p_tr.add_argument("--image", type=Path, default=None,
                      help="Guided tread photo (3:4, sidewall on the left, arc protocol): estimate "
                           "the 3 grooves against gauged reference tyres (experimental)")
    p_tr.add_argument("--dataset", default=None, help="Reference tyres folder (default: data/private/groove_examples)")
    p_tr.add_argument("--tire-id", default=None, help="Physical tyre id to exclude from the references")
    p_tr.set_defaults(func=cmd_tread)

    p_pa = sub.add_parser(
        "parse",
        help="Level 1: interpret already transcribed sidewall text (size, load kg, speed km/h, DOT age).",
    )
    p_pa.add_argument("text", nargs="+", help='Sidewall text, e.g. "205/55 R16 91V DOT 4B2X 3423"')
    p_pa.add_argument("--out", type=Path, help="Optional output JSON file path")
    p_pa.set_defaults(func=cmd_parse)

    p_rep = sub.add_parser(
        "report",
        help="Generate a 1-page client PDF report from up to 4 TireAnalysis entries.",
    )
    p_rep.add_argument(
        "analyses",
        type=Path,
        help=(
            "JSON file: position dict {front_left: ...}, inspection dict {tires: ...}, "
            "grade_cli sidewall output {results: [...]}, or list of up to 4 TireAnalysis"
        ),
    )
    p_rep.add_argument("--out", type=Path, required=True, help="Output PDF file path")
    p_rep.add_argument("--vehicle", default=None, help="Optional vehicle label for the header")
    p_rep.add_argument("--inspection-id", default=None, help="Optional inspection ID for the header")
    p_rep.set_defaults(func=cmd_report)

    return ap


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
