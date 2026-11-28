"""HTTP endpoints of the tire AI module (to be mounted by the main backend)."""

from __future__ import annotations

import re
import time
from datetime import date
from functools import lru_cache

import cv2
import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from ai.tires.parser.tire_code import _parse_date_code, parse_tire_text
from app.schemas.tire import (
    CoinZoneResult,
    DotInfo,
    SidewallCorrectionRequest,
    SidewallResult,
    TireAnalysis,
    TreadDepthResult,
)

router = APIRouter(prefix="/tires", tags=["tires"])

_DOT_DATE_ONLY_RE = re.compile(r"^(?:DOT[\s.:]*)?([0-9]{4})$", re.IGNORECASE)


@lru_cache(maxsize=1)
def get_pipeline():
    from ai.tires.pipeline import SidewallPipeline
    return SidewallPipeline.default()


@router.post("/parse")
def parse_code(text: str = Form(...)) -> dict:
    """Level 1: interpret typed sidewall text."""
    return parse_tire_text(text).to_dict()


@router.post("/sidewall", response_model=TireAnalysis)
async def read_sidewall(image: UploadFile = File(...), tire_id: str | None = Form(None)):
    """Level 2: sidewall photo -> structured JSON."""
    data = np.frombuffer(await image.read(), np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "unreadable image")
    return get_pipeline().analyze(img, tire_id=tire_id)


@router.post("/sidewall/correct", response_model=TireAnalysis)
def correct_sidewall(req: SidewallCorrectionRequest) -> TireAnalysis:
    """Plan B: validate and merge manually typed sidewall data."""
    t0 = time.perf_counter()
    raw_text = req.text.strip()
    brand_input = req.brand.strip() if req.brand and req.brand.strip() else None
    model_input = req.model.strip() if req.model and req.model.strip() else None
    dot_input = req.dot.strip() if req.dot and req.dot.strip() else None
    dot_for_parser = (
        (dot_input if "DOT" in dot_input.upper() else f"DOT {dot_input}")
        if dot_input
        else None
    )

    parsed = parse_tire_text(
        raw_text,
        brand_text=brand_input,
        model_text=model_input,
        dot_text=dot_for_parser,
    )

    if (
        not parsed.has_size
        or parsed.width_mm is None
        or parsed.rim_inches is None
        or parsed.confidence <= 0.0
    ):
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Invalid tire sidewall text",
                "warnings": parsed.warnings or ["no valid tire size found"],
            },
        )

    warnings = list(parsed.warnings)
    orig = req.original
    orig_sw = orig.sidewall if orig else None

    brand = parsed.brand
    if brand is None and brand_input:
        brand = brand_input
        warnings.append(f"brand '{brand_input}' not in known brands table")
    elif brand is None and orig_sw and orig_sw.brand:
        brand = orig_sw.brand

    model = parsed.model
    if model is None and orig_sw and orig_sw.model:
        model = orig_sw.model

    dot: DotInfo | None = None
    if parsed.dot is not None:
        dot = DotInfo(
            raw=parsed.dot.raw,
            plant_code=parsed.dot.plant_code,
            date_code=parsed.dot.date_code,
            week=parsed.dot.week,
            year=parsed.dot.year,
            age_years=parsed.dot.age_years,
        )
        if dot.week is None or dot.year is None:
            warnings.append(f"DOT date invalid: {dot.raw}")
    elif dot_input:
        m = _DOT_DATE_ONLY_RE.fullmatch(dot_input)
        if m:
            code = m.group(1)
            today = date.today()
            week, year, warn = _parse_date_code(code, today)
            age_years = None
            if week is not None and year is not None:
                manufactured = date.fromisocalendar(year, min(week, 52), 1)
                age_years = round((today - manufactured).days / 365.25, 1)
            raw_dot = f"DOT {code}" + (f" [{warn}]" if warn else "")
            if warn:
                warnings.append(warn)
            dot = DotInfo(
                raw=raw_dot,
                date_code=code,
                week=week,
                year=year,
                age_years=age_years,
            )
        else:
            warnings.append(f"could not parse DOT '{dot_input}'")
    elif orig_sw and orig_sw.dot is not None:
        dot = orig_sw.dot.model_copy(deep=True)

    sw = SidewallResult(
        raw_text=raw_text or None,
        size_text=parsed.size_text,
        width_mm=parsed.width_mm,
        aspect_ratio=parsed.aspect_ratio,
        construction=parsed.construction,
        rim_inches=parsed.rim_inches,
        load_index=parsed.load_index,
        load_index_dual=parsed.load_index_dual,
        load_kg=parsed.load_kg,
        speed_rating=parsed.speed_rating,
        speed_kmh=parsed.speed_kmh,
        brand=brand,
        model=model,
        dot=dot,
        flags=list(parsed.flags),
        confidence=round(parsed.confidence, 4),
        warnings=warnings,
        regions=[r.model_copy(deep=True) for r in orig_sw.regions] if orig_sw else [],
        source="manual",
    )

    tread_depth = (
        orig.tread_depth.model_copy(deep=True)
        if orig is not None
        else TreadDepthResult(
            method="not_measured",
            notes=["requires gauge measurement or calibrated capture"],
        )
    )

    review_reasons: list[str] = []
    if sw.confidence < 0.7:
        review_reasons.append(f"low sidewall confidence ({sw.confidence:.2f})")
    if sw.load_index is None or sw.speed_rating is None:
        review_reasons.append("service description (load/speed) not read")
    if sw.dot is not None and (sw.dot.week is None or sw.dot.year is None):
        review_reasons.append("invalid DOT date")
    if sw.warnings:
        review_reasons.append("sidewall parser warnings present")
    has_tread_mm = (
        tread_depth.method in ("manual_gauge", "calibrated_geometry", "coin_reference")
        and any(
            v is not None
            for v in (tread_depth.inner_mm, tread_depth.center_mm, tread_depth.outer_mm)
        )
    )
    if not has_tread_mm:
        review_reasons.append("tread depth not measured")

    versions = dict(orig.model_versions) if orig is not None else {}
    versions["sidewall_parser"] = "manual-tire-code-v1"

    return TireAnalysis(
        tire_id=req.tire_id if req.tire_id is not None else (orig.tire_id if orig else None),
        sidewall=sw,
        tread_depth=tread_depth,
        requires_review=bool(review_reasons),
        review_reasons=review_reasons,
        model_versions=versions,
        processing_ms=int((time.perf_counter() - t0) * 1000),
    )


@router.post("/tread/manual", response_model=TreadDepthResult)
def manual_tread(inner_mm: float | None = Form(None), center_mm: float | None = Form(None),
                 outer_mm: float | None = Form(None)):
    """Level 3 (current): depth-gauge readings typed in by the operator."""
    for v in (inner_mm, center_mm, outer_mm):
        if v is not None and not 0 <= v <= 25:
            raise HTTPException(422, "depth must be within 0-25 mm")
    measured = any(v is not None for v in (inner_mm, center_mm, outer_mm))
    return TreadDepthResult(inner_mm=inner_mm, center_mm=center_mm, outer_mm=outer_mm,
                            method="manual_gauge" if measured else "not_measured")


@router.post("/tread/coin", response_model=CoinZoneResult)
async def coin_tread(image: UploadFile = File(...), zone: str | None = Form(None),
                     tread_line_y: float | None = Form(None)):
    """Level 3 MVP: photo of a 1 EUR coin standing in the groove -> depth in mm.

    ``tread_line_y`` (px, original image) lets the mechanic correct the tread surface
    line by tapping on the photo when the automatic one is wrong.
    """
    from ai.tires.tread_depth.coin_gauge import measure_coin_depth
    if zone not in (None, "inner", "center", "outer"):
        raise HTTPException(422, "zone must be inner, center or outer")
    img = cv2.imdecode(np.frombuffer(await image.read(), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "unreadable image")
    m = measure_coin_depth(img, tread_line_y=tread_line_y)
    return CoinZoneResult(zone=zone, depth_mm=m.depth_mm, confidence=m.confidence,
                          coin=list(m.coin) if m.coin else None, tread_line_y=m.tread_line_y,
                          line_source=m.line_source, mm_per_px=m.mm_per_px, warnings=m.warnings)
