"""Level 2 pipeline: photo -> regions -> preprocessing -> OCR -> parser -> JSON.

    from ai.tires.pipeline import SidewallPipeline
    result = SidewallPipeline.default().analyze(cv2.imread("tire.jpg"), tire_id="front_left")
    print(result.model_dump_json(indent=2))
"""

from __future__ import annotations

import logging
import os
import time
from datetime import date
from dataclasses import dataclass

import numpy as np

from app.schemas.tire import (
    BBox, DetectedRegion, DotInfo, SidewallResult, TireAnalysis, TreadDepthResult,
)

from .ocr_reader.paddle_reader import PaddleReader
from .parser.tire_code import match_brand, parse_dot, parse_tire_text
from .preprocessing.image_ops import Circle, best_circle, ocr_variants
from .sidewall_detector.detector import DEFAULT_WEIGHTS, Detection, SidewallDetector

log = logging.getLogger(__name__)

MAX_PER_LABEL = {"Size": 2, "DOT": 2, "Brand": 2, "Model": 1}
GOOD_ENOUGH = 0.9


def _score_text(label: str, text: str, ocr_score: float) -> float:
    """How plausible ``text`` is for a region of type ``label`` (0..1)."""
    if not text.strip():
        return 0.0
    if label == "Size":
        p = parse_tire_text(text)
        return 0.75 * p.confidence + 0.25 * ocr_score if p.has_size else 0.1 * ocr_score
    if label == "DOT":
        d = parse_dot(text if "DOT" in text.upper() else f"DOT {text}")
        if d and d.week:
            return 0.7 + 0.3 * ocr_score
        return 0.3 * ocr_score
    if label == "Brand":
        return (0.7 + 0.3 * ocr_score) if match_brand(text) else 0.2 * ocr_score
    return ocr_score * min(1.0, len(text.strip()) / 4)


def _estimate_circle(img: np.ndarray, dets: list[Detection]) -> Circle | None:
    """Tire centre: best of (fit through region centres, Hough candidates)."""
    return best_circle(img, [d.box for d in dets])


@dataclass
class RegionRead:
    det: Detection
    text: str
    ocr_score: float
    score: float
    variant: str | None


class SidewallPipeline:
    def __init__(self, reader: PaddleReader, detector: SidewallDetector | None = None,
                 full_image_fallback: bool = True, line_reader=None, fast=None):
        self.reader = reader
        # fast sidewall reader (RapidOCR + tyre grammar): when present it answers first
        self.fast = fast
        self.detector = detector
        self.full_image_fallback = full_image_fallback
        # specialised recognizer for Size/DOT strips (CRNN); PaddleOCR for the rest
        self.line_reader = line_reader

    @classmethod
    def default(cls, weights=DEFAULT_WEIGHTS, device: str = "cpu") -> "SidewallPipeline":
        # RODI_READER=paddle forces the old YOLO + CRNN + PaddleOCR path
        if os.environ.get("RODI_READER", "fast") != "paddle":
            try:
                from .ocr_reader.sidewall_fast import FastLineReader, SidewallReader
                fast = SidewallReader()
                return cls(FastLineReader(fast), None, full_image_fallback=False, fast=fast)
            except ImportError as e:
                log.warning("%s - fast reader not available, using PaddleOCR", e)
        detector = None
        try:
            detector = SidewallDetector(weights, device=device)
        except FileNotFoundError as e:
            log.warning("%s - running OCR-only baseline", e)
        line_reader = None
        try:
            from .ocr_reader.crnn import CRNNReader
            line_reader = CRNNReader(device="cpu")
        except FileNotFoundError as e:
            log.warning("%s - Size/DOT read with PaddleOCR", e)
        return cls(PaddleReader(device=device), detector, line_reader=line_reader)

    # ------------------------------------------------------------------
    def _read_region(self, img: np.ndarray, det: Detection, circle: Circle | None) -> RegionRead:
        best = RegionRead(det, "", 0.0, 0.0, None)
        for name, var in ocr_variants(img, det.box, circle):
            if name.startswith("unwrap"):
                use_crnn = self.line_reader is not None and det.label in ("Size", "DOT")
                line = (self.line_reader if use_crnn else self.reader).recognize_line(var)
                name = f"{name}+crnn" if use_crnn else name
                text, s = line.text, line.score
            else:
                lines = self.reader.read(var)
                text = " ".join(l.text for l in lines)
                s = float(np.mean([l.score for l in lines])) if lines else 0.0
            sc = _score_text(det.label, text, s)
            if sc > best.score:
                best = RegionRead(det, text, s, sc, name)
            if best.score >= GOOD_ENOUGH:
                break
        return best

    def _full_image_text(self, img: np.ndarray) -> tuple[str, float]:
        lines = self.reader.read(img)
        if not lines:
            return "", 0.0
        return " ".join(l.text for l in lines), float(np.mean([l.score for l in lines]))

    def _analyze_fast(self, img: np.ndarray) -> SidewallResult:
        o = self.fast.read(img)
        text = " ".join(x for x in (o["size"], o["service"]) if x)
        parsed = parse_tire_text(text) if text else None
        warnings = ["fast reader: sidewall detector not used (RapidOCR full photo + tyre grammar)"]
        if not o["size"]:
            warnings.append("tire size not read")
        dot = None
        if o["dot"]:
            week, year = int(o["dot"][:2]), 2000 + int(o["dot"][2:])
            today = date.today()
            age = round((today - date.fromisocalendar(year, min(week, 52), 1)).days / 365.25, 1)
            dot = DotInfo(raw=f"DOT {o['dot']}", date_code=o["dot"], week=week, year=year,
                          age_years=age)
        h, w = img.shape[:2]
        raw = " | ".join(t for t in o["raw"] if len(t) > 1)[:2000] or None
        regions = [DetectedRegion(label="full_image", confidence=1.0,
                                  bbox=BBox(x1=0, y1=0, x2=w, y2=h), text=raw, variant="fast")]
        if parsed is None or not parsed.has_size:
            return SidewallResult(raw_text=raw, dot=dot, confidence=0.0,
                                  warnings=warnings, regions=regions)
        # grammar-checked and voted, but still OCR: never above 0.85 (review threshold 0.7)
        conf = 0.85 if o["service"] else 0.75
        return SidewallResult(
            raw_text=raw, size_text=parsed.size_text, width_mm=parsed.width_mm,
            aspect_ratio=parsed.aspect_ratio, construction=parsed.construction,
            rim_inches=parsed.rim_inches, load_index=parsed.load_index,
            load_index_dual=parsed.load_index_dual, load_kg=parsed.load_kg,
            speed_rating=parsed.speed_rating, speed_kmh=parsed.speed_kmh,
            brand=parsed.brand, model=parsed.model, dot=dot, flags=parsed.flags,
            confidence=conf, warnings=warnings + parsed.warnings, regions=regions)

    def analyze_sidewall(self, img: np.ndarray) -> SidewallResult:
        if self.fast is not None:
            return self._analyze_fast(img)
        reads: list[RegionRead] = []
        warnings: list[str] = []
        if self.detector is not None:
            dets = self.detector.detect(img)
            counts: dict[str, int] = {}
            kept = []
            for d in dets:
                if counts.get(d.label, 0) < MAX_PER_LABEL.get(d.label, 1):
                    counts[d.label] = counts.get(d.label, 0) + 1
                    kept.append(d)
            circle = _estimate_circle(img, kept)
            if circle is None:
                warnings.append("tire circle not found: using straight crops (no unwrapping)")
            reads = [self._read_region(img, d, circle) for d in kept]
        else:
            warnings.append("sidewall detector not available: OCR on full image")

        def best_for(label: str) -> RegionRead | None:
            cands = [r for r in reads if r.det.label == label and r.text]
            return max(cands, key=lambda r: r.score) if cands else None

        size_r, dot_r = best_for("Size"), best_for("DOT")
        brand_r, model_r = best_for("Brand"), best_for("Model")
        size_text = size_r.text if size_r else ""
        all_text = " ".join(r.text for r in reads if r.text)

        parsed = parse_tire_text(
            size_text or all_text,
            brand_text=brand_r.text if brand_r else None,
            model_text=model_r.text if model_r else None,
            dot_text=(dot_r.text if "DOT" in dot_r.text.upper() else f"DOT {dot_r.text}") if dot_r else None,
        )
        regions = [
            DetectedRegion(label=r.det.label, confidence=round(r.det.confidence, 4),
                           bbox=BBox(x1=r.det.box[0], y1=r.det.box[1], x2=r.det.box[2], y2=r.det.box[3]),
                           text=r.text or None, text_confidence=round(r.ocr_score, 4) if r.text else None,
                           variant=r.variant)
            for r in reads
        ]

        if not parsed.has_size and self.full_image_fallback:
            text, s = self._full_image_text(img)
            if text:
                fb = parse_tire_text(f"{all_text} {text}")
                h, w = img.shape[:2]
                regions.append(DetectedRegion(label="full_image", confidence=1.0,
                                              bbox=BBox(x1=0, y1=0, x2=w, y2=h), text=text,
                                              text_confidence=round(s, 4), variant="full"))
                if fb.has_size:
                    warnings.append("size read by full-image OCR fallback")
                    parsed = fb
                    parsed.confidence *= 0.85

        det_conf = size_r.det.confidence if size_r else 1.0
        # a well-formed size is not a reliable one: weight by how sure the reader was
        # size not read from the Size region (another region or full-image fallback): low trust
        from_size_region = bool(size_r and parsed.size_text and size_text)
        ocr_conf = size_r.ocr_score if from_size_region else 0.5
        dot = None
        if parsed.dot is not None:
            dot = DotInfo(raw=parsed.dot.raw, plant_code=parsed.dot.plant_code,
                          date_code=parsed.dot.date_code, week=parsed.dot.week,
                          year=parsed.dot.year, age_years=parsed.dot.age_years)
        return SidewallResult(
            raw_text=" | ".join(r.text for r in regions if r.text) or None,
            size_text=parsed.size_text, width_mm=parsed.width_mm,
            aspect_ratio=parsed.aspect_ratio, construction=parsed.construction,
            rim_inches=parsed.rim_inches, load_index=parsed.load_index,
            load_index_dual=parsed.load_index_dual, load_kg=parsed.load_kg,
            speed_rating=parsed.speed_rating, speed_kmh=parsed.speed_kmh,
            brand=parsed.brand, model=parsed.model, dot=dot, flags=parsed.flags,
            confidence=round(parsed.confidence * min(1.0, det_conf + 0.3) * ocr_conf, 4),
            warnings=warnings + parsed.warnings, regions=regions,
        )

    def analyze(self, img: np.ndarray, tire_id: str | None = None,
                review_threshold: float = 0.7) -> TireAnalysis:
        t0 = time.perf_counter()
        sw = self.analyze_sidewall(img)
        reasons = []
        if sw.width_mm is None or sw.rim_inches is None:
            reasons.append("tire size not read")
        elif sw.confidence < review_threshold:
            reasons.append(f"low sidewall confidence ({sw.confidence:.2f})")
        if sw.load_index is None or sw.speed_rating is None:
            reasons.append("service description (load/speed) not read")
        reasons.append("tread depth not measured")
        versions = {"ocr": self.reader.version}
        if self.line_reader is not None:
            versions["size_dot_reader"] = self.line_reader.version
        if self.detector:
            versions["sidewall_detector"] = self.detector.version
        return TireAnalysis(
            tire_id=tire_id, sidewall=sw,
            tread_depth=TreadDepthResult(method="not_measured",
                                         notes=["requires gauge measurement or calibrated capture"]),
            requires_review=bool(reasons), review_reasons=reasons, model_versions=versions,
            processing_ms=int((time.perf_counter() - t0) * 1000),
        )
