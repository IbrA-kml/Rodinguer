"""Internal JSON contract of the tire AI module.

Every field is optional: partial results are normal and ``null`` means
"not measured / not readable", never "zero". The official Rodi grading schema
is produced from this one by a separate adapter.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class BBox(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float


class DetectedRegion(BaseModel):
    label: Literal["Brand", "DOT", "Model", "Size", "full_image", "annulus"]
    confidence: float = Field(ge=0, le=1)
    bbox: BBox
    text: str | None = None
    text_confidence: float | None = None
    variant: str | None = Field(None, description="preprocessing variant that produced the text")


class DotInfo(BaseModel):
    raw: str
    plant_code: str | None = None
    date_code: str | None = None
    week: int | None = None
    year: int | None = None
    age_years: float | None = None


SidewallSource = Literal["ai", "manual"]


class SidewallResult(BaseModel):
    raw_text: str | None = None
    size_text: str | None = None
    width_mm: int | None = None
    aspect_ratio: int | None = None
    construction: str | None = None
    rim_inches: float | None = None
    load_index: int | None = None
    load_index_dual: int | None = None
    load_kg: int | None = None
    speed_rating: str | None = None
    speed_kmh: int | None = None
    brand: str | None = None
    model: str | None = None
    dot: DotInfo | None = None
    flags: list[str] = []
    confidence: float = Field(0.0, ge=0, le=1)
    warnings: list[str] = []
    regions: list[DetectedRegion] = []
    source: SidewallSource = "ai"


TreadMethod = Literal[
    "not_measured",            # nothing attempted / no data
    "manual_gauge",            # typed in from a depth gauge
    "interval_classifier",     # experimental model, interval only, never mm
    "calibrated_geometry",     # measured with a calibrated setup (future)
    "coin_reference",          # 1 EUR coin in the groove as metric reference (photo)
    "groove_reference",        # 3 grooves in one guided photo vs gauged reference tyres (experimental)
]


class CoinZoneResult(BaseModel):
    """One zone measured with a 1 EUR coin photo."""
    zone: Literal["inner", "center", "outer"] | None = None
    depth_mm: float | None = None
    confidence: float = Field(0.0, ge=0, le=1)
    coin: list[float] | None = Field(None, description="cx, cy, r in px")
    tread_line_y: float | None = None
    line_source: Literal["auto", "manual"] | None = None
    mm_per_px: float | None = None
    method: TreadMethod = "coin_reference"
    warnings: list[str] = []


class DepthInterval(BaseModel):
    label: str  # e.g. "3-4 mm"
    low_mm: float
    high_mm: float
    confidence: float = Field(ge=0, le=1)


class TreadDepthResult(BaseModel):
    inner_mm: float | None = None
    center_mm: float | None = None
    outer_mm: float | None = None
    method: TreadMethod = "not_measured"
    interval_estimate: DepthInterval | None = Field(
        None, description="experimental, NOT a measurement; not to be graded as mm")
    grooves_detected: int | None = None
    notes: list[str] = []


class TireAnalysis(BaseModel):
    tire_id: str | None = None
    sidewall: SidewallResult | None = None
    tread_depth: TreadDepthResult = TreadDepthResult()
    requires_review: bool = True
    review_reasons: list[str] = []
    model_versions: dict[str, str] = {}
    processing_ms: int | None = None


class SidewallCorrectionRequest(BaseModel):
    text: str = Field(..., description="Sidewall size/text entered manually by the operator")
    brand: str | None = None
    model: str | None = None
    dot: str | None = None
    tire_id: str | None = None
    original: TireAnalysis | None = None
