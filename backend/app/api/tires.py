"""HTTP endpoints of the tire AI module (to be mounted by the main backend)."""

from __future__ import annotations

from functools import lru_cache

import cv2
import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from ai.tires.parser.tire_code import parse_tire_text
from app.schemas.tire import TireAnalysis, TreadDepthResult

router = APIRouter(prefix="/tires", tags=["tires"])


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
