"""One-page client PDF report generator for up to 4 TireAnalysis results.

Conventions:
- Orientation is always from the driver's seated point of view looking forward
  (``front_left``, ``front_right``, ``rear_left``, ``rear_right``).
- Missing or unmeasured values are displayed explicitly as "No llegit" or
  "no mesurat" — never invented or replaced with 0.
- Wear recommendations distinguish the 1.6 mm legal minimum from the 3.0 mm
  preventive replacement threshold ONLY when real mm measurements exist.
"""

from __future__ import annotations

import io
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas

from app.schemas.tire import SidewallResult, TireAnalysis, TreadDepthResult

TIRE_POSITIONS: tuple[str, ...] = (
    "front_left",
    "front_right",
    "rear_left",
    "rear_right",
)

POSITION_LABELS: dict[str, str] = {
    "front_left": "Davanter esquerre",
    "front_right": "Davanter dret",
    "rear_left": "Darrere esquerre",
    "rear_right": "Darrere dret",
}

METHOD_LABELS: dict[str, str] = {
    "not_measured": "No mesurat (not_measured)",
    "manual_gauge": "Profundímetre manual (manual_gauge)",
    "coin_reference": "Moneda d'1 € (referència)",
    "interval_classifier": "Intervals experimental (interval_classifier)",
    "calibrated_geometry": "Geometria calibrada (calibrated_geometry)",
}

_MEASURED_METHODS: tuple[str, ...] = (
    "manual_gauge",
    "calibrated_geometry",
    "coin_reference",
)

LEGAL_MIN_MM = 1.6
PREVENTIVE_MIN_MM = 3.0

# Palette
_NAVY = colors.HexColor("#0F2744")
_AMBER_ACCENT = colors.HexColor("#F59E0B")
_SLATE_900 = colors.HexColor("#0F172A")
_SLATE_700 = colors.HexColor("#334155")
_SLATE_500 = colors.HexColor("#64748B")
_SLATE_200 = colors.HexColor("#E2E8F0")
_SLATE_100 = colors.HexColor("#F1F5F9")
_SLATE_50 = colors.HexColor("#F8FAFC")

_RED_FG = colors.HexColor("#991B1B")
_RED_BG = colors.HexColor("#FEF2F2")
_RED_BORDER = colors.HexColor("#DC2626")

_AMBER_FG = colors.HexColor("#92400E")
_AMBER_BG = colors.HexColor("#FFFBEB")
_AMBER_BORDER = colors.HexColor("#D97706")

_GREEN_FG = colors.HexColor("#166534")
_GREEN_BG = colors.HexColor("#F0FDF4")
_GREEN_BORDER = colors.HexColor("#16A34A")

_NEUTRAL_FG = colors.HexColor("#334155")
_NEUTRAL_BG = colors.HexColor("#F1F5F9")
_NEUTRAL_BORDER = colors.HexColor("#64748B")


@dataclass(frozen=True)
class Recommendation:
    status: Literal["urgent", "preventive", "ok", "unmeasured"]
    badge: str
    message: str
    min_mm: float | None = None


def evaluate_tread_recommendation(tread: TreadDepthResult | None) -> Recommendation:
    """Compute an honest wear recommendation from a TreadDepthResult.

    Legal minimum (1.6 mm) and preventive threshold (3.0 mm) are evaluated ONLY
    when calibrated/manual millimeter measurements are present.
    """
    if tread is None:
        return Recommendation(
            status="unmeasured",
            badge="PENDENT MESURA",
            message="Profunditat no mesurada — pendent de verificació amb profundímetre.",
            min_mm=None,
        )

    mm_values = [
        v
        for v in (tread.inner_mm, tread.center_mm, tread.outer_mm)
        if v is not None
    ]

    if tread.method not in _MEASURED_METHODS or not mm_values:
        if tread.method == "interval_classifier" and tread.interval_estimate is not None:
            est = tread.interval_estimate
            return Recommendation(
                status="unmeasured",
                badge="PENDENT MESURA",
                message=(
                    f"Profunditat no mesurada en mm (interval experimental: {est.label}) "
                    "— pendent de verificació amb profundímetre."
                ),
                min_mm=None,
            )
        return Recommendation(
            status="unmeasured",
            badge="PENDENT MESURA",
            message="Profunditat no mesurada — pendent de verificació amb profundímetre.",
            min_mm=None,
        )

    min_mm = min(mm_values)
    max_mm = max(mm_values)
    uneven_note = (
        " Desgast irregular detectat: revisar alineació/pressió."
        if len(mm_values) >= 2 and (max_mm - min_mm) >= 1.5
        else ""
    )

    if min_mm < LEGAL_MIN_MM:
        return Recommendation(
            status="urgent",
            badge="SUBSTITUCIÓ URGENT",
            message=(
                f"Sota el mínim legal d'1,6 mm (mínim: {min_mm:.1f} mm). "
                f"Substitució urgent obligatòria.{uneven_note}"
            ),
            min_mm=min_mm,
        )
    if min_mm < PREVENTIVE_MIN_MM:
        return Recommendation(
            status="preventive",
            badge="CANVI PREVENTIU",
            message=(
                f"Sobre el mínim legal (1,6 mm), però sota 3,0 mm (mínim: {min_mm:.1f} mm). "
                f"Canvi preventiu recomanat.{uneven_note}"
            ),
            min_mm=min_mm,
        )
    return Recommendation(
        status="ok",
        badge="ESTAT CORRECTE",
        message=(
            f"Profunditat correcta (>= 3,0 mm; mínim: {min_mm:.1f} mm).{uneven_note}"
        ),
        min_mm=min_mm,
    )


def _coerce_analysis(item: Any) -> TireAnalysis | None:
    if item is None:
        return None
    if isinstance(item, TireAnalysis):
        return item
    if isinstance(item, Mapping):
        if "analysis" in item and isinstance(item["analysis"], (Mapping, TireAnalysis)):
            return _coerce_analysis(item["analysis"])
        if "analysis" in item and item["analysis"] is None:
            return None
        try:
            return TireAnalysis.model_validate(item)
        except Exception:
            td = item.get("tread_depth")
            if isinstance(td, Mapping) and td.get("method") == "coin_reference":
                patched = dict(item)
                patched_td = dict(td)
                patched_td["method"] = "manual_gauge"
                patched["tread_depth"] = patched_td
                analysis = TireAnalysis.model_validate(patched)
                object.__setattr__(analysis.tread_depth, "method", "coin_reference")
                return analysis
            raise
    raise TypeError(f"Unsupported TireAnalysis entry: {type(item).__name__}")


def normalize_tire_analyses(
    analyses: Mapping[str, Any] | Sequence[Any],
) -> dict[str, TireAnalysis | None]:
    """Normalize dict/list/CLI inputs into a fixed 4-wheel dict keyed by TIRE_POSITIONS."""
    slots: dict[str, TireAnalysis | None] = {pos: None for pos in TIRE_POSITIONS}

    if isinstance(analyses, Mapping):
        # Accept Inspection-like payload {"tires": {"front_left": ...}}
        if "tires" in analyses and isinstance(analyses["tires"], Mapping):
            return normalize_tire_analyses(analyses["tires"])
        # Accept grade_cli.py sidewall payload {"command": "sidewall", "results": [...]}
        if "results" in analyses and isinstance(analyses["results"], list):
            return normalize_tire_analyses(analyses["results"])
        # Accept direct position dict {"front_left": ..., ...}
        if any(pos in analyses for pos in TIRE_POSITIONS):
            for pos in TIRE_POSITIONS:
                if pos in analyses and analyses[pos] is not None:
                    a = _coerce_analysis(analyses[pos])
                    if a is not None and a.tire_id is None:
                        a = a.model_copy(update={"tire_id": pos})
                    slots[pos] = a
            return slots
        # Accept a single TireAnalysis dict
        single = _coerce_analysis(analyses)
        if single is not None:
            target = single.tire_id if single.tire_id in slots else TIRE_POSITIONS[0]
            slots[target] = single
        return slots

    # Sequence of up to 4 TireAnalysis objects / dicts / grade_cli result entries
    unassigned: list[TireAnalysis] = []
    for raw in list(analyses)[:4]:
        preferred_pos = (
            raw.get("tire_id")
            if isinstance(raw, Mapping) and isinstance(raw.get("tire_id"), str)
            else None
        )
        analysis = _coerce_analysis(raw)
        if analysis is None:
            continue
        pos = preferred_pos or analysis.tire_id
        if pos in slots and slots[pos] is None:
            slots[pos] = analysis.model_copy(update={"tire_id": pos})
        else:
            unassigned.append(analysis)

    for analysis in unassigned:
        for pos in TIRE_POSITIONS:
            if slots[pos] is None:
                slots[pos] = analysis.model_copy(update={"tire_id": pos})
                break

    return slots


def load_analyses_from_json(data: Any) -> dict[str, TireAnalysis | None]:
    """Parse JSON content from dict, list, inspection, or grade_cli sidewall output."""
    if not isinstance(data, (Mapping, list)):
        raise ValueError("JSON root must be an object or a list of TireAnalysis items")
    return normalize_tire_analyses(data)


def _format_size(sw: SidewallResult | None) -> str:
    if sw is None:
        return "No llegit"
    if sw.size_text:
        return sw.size_text
    if sw.width_mm is not None and sw.rim_inches is not None:
        aspect = f"/{sw.aspect_ratio}" if sw.aspect_ratio is not None else ""
        cons = sw.construction or "R"
        rim = f"{sw.rim_inches:g}"
        return f"{sw.width_mm}{aspect} {cons}{rim}"
    return "No llegit"


def _format_brand_model(sw: SidewallResult | None) -> str:
    if sw is None or (not sw.brand and not sw.model):
        return "No llegit"
    if sw.brand and sw.model:
        return f"{sw.brand} · {sw.model}"
    return sw.brand or sw.model or "No llegit"


def _format_load_speed(sw: SidewallResult | None) -> str:
    if sw is None or (sw.load_index is None and sw.speed_rating is None):
        return "No llegit"
    li = (
        f"{sw.load_index}/{sw.load_index_dual}"
        if sw.load_index is not None and sw.load_index_dual is not None
        else (str(sw.load_index) if sw.load_index is not None else "?")
    )
    sr = sw.speed_rating or "?"
    extras = []
    if sw.load_kg is not None:
        extras.append(f"{sw.load_kg} kg")
    if sw.speed_kmh is not None:
        extras.append(f"{sw.speed_kmh} km/h")
    suffix = f" ({' / '.join(extras)})" if extras else ""
    return f"{li}{sr}{suffix}"


def _format_dot(sw: SidewallResult | None) -> str:
    if sw is None or sw.dot is None:
        return "No llegit"
    d = sw.dot
    if d.week is not None and d.year is not None:
        code = d.date_code or f"{d.week:02d}{d.year % 100:02d}"
        age = f", {d.age_years:.1f} anys" if d.age_years is not None else ""
        return f"{code} (set. {d.week:02d}/{d.year}{age})"
    return d.raw or "No llegit"


def _status_colors(status: str) -> tuple[Any, Any, Any]:
    if status == "urgent":
        return _RED_FG, _RED_BG, _RED_BORDER
    if status == "preventive":
        return _AMBER_FG, _AMBER_BG, _AMBER_BORDER
    if status == "ok":
        return _GREEN_FG, _GREEN_BG, _GREEN_BORDER
    return _NEUTRAL_FG, _NEUTRAL_BG, _NEUTRAL_BORDER


def _mm_color(val: float | None) -> Any:
    if val is None:
        return _SLATE_500
    if val < LEGAL_MIN_MM:
        return _RED_BORDER
    if val < PREVENTIVE_MIN_MM:
        return _AMBER_BORDER
    return _GREEN_BORDER


def _truncate_text(text: str, font_name: str, font_size: float, max_width: float) -> str:
    from reportlab.pdfbase.pdfmetrics import stringWidth

    if stringWidth(text, font_name, font_size) <= max_width:
        return text
    ellipsis = "..."
    lo, hi = 0, len(text)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if stringWidth(text[:mid].rstrip() + ellipsis, font_name, font_size) <= max_width:
            lo = mid
        else:
            hi = mid - 1
    return text[:lo].rstrip() + ellipsis


def _draw_wrapped_lines(
    c: canvas.Canvas,
    text: str,
    x: float,
    y_top: float,
    max_width: float,
    font_name: str,
    font_size: float,
    line_height: float,
    max_lines: int,
    color: Any,
) -> float:
    lines = simpleSplit(text, font_name, font_size, max_width)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = _truncate_text(lines[-1] + "...", font_name, font_size, max_width)
    c.setFont(font_name, font_size)
    c.setFillColor(color)
    y = y_top
    for line in lines:
        c.drawString(x, y, line)
        y -= line_height
    return y


def _draw_tire_card(
    c: canvas.Canvas,
    position: str,
    analysis: TireAnalysis | None,
    x: float,
    y: float,
    w: float,
    h: float,
) -> None:
    rec = evaluate_tread_recommendation(analysis.tread_depth if analysis else None)
    fg, bg, border = _status_colors(rec.status)

    # Card container
    c.setFillColor(colors.white)
    c.setStrokeColor(_SLATE_200)
    c.setLineWidth(1.0)
    c.roundRect(x, y, w, h, 6, stroke=1, fill=1)

    # Header bar inside card
    header_h = 28
    c.setFillColor(_SLATE_50)
    c.setStrokeColor(_SLATE_200)
    c.roundRect(x, y + h - header_h, w, header_h, 6, stroke=0, fill=1)
    # Square off bottom corners of header strip
    c.rect(x + 0.5, y + h - header_h, w - 1, 6, stroke=0, fill=1)
    c.setStrokeColor(_SLATE_200)
    c.line(x, y + h - header_h, x + w, y + h - header_h)

    # Position title
    c.setFillColor(_SLATE_900)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(x + 10, y + h - 13, POSITION_LABELS[position])
    c.setFillColor(_SLATE_500)
    c.setFont("Helvetica", 7.2)
    c.drawString(x + 10, y + h - 22.5, position)

    # Status pill on top-right
    pill_w = 96
    pill_h = 15
    pill_x = x + w - pill_w - 8
    pill_y = y + h - 21.5
    c.setFillColor(bg)
    c.setStrokeColor(border)
    c.setLineWidth(0.75)
    c.roundRect(pill_x, pill_y, pill_w, pill_h, 3, stroke=1, fill=1)
    c.setFillColor(fg)
    c.setFont("Helvetica-Bold", 6.8)
    c.drawCentredString(pill_x + pill_w / 2, pill_y + 4.8, rec.badge)

    pad = 10
    inner_w = w - 2 * pad
    cur_y = y + h - header_h - 13

    # --- Section 1: Sidewall ---
    sw = analysis.sidewall if analysis else None
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(_NAVY)
    c.drawString(x + pad, cur_y, "DADES DEL FLANC")
    if sw is not None:
        src_label = "Entrada manual" if sw.source == "manual" else "Lectura IA"
        src_bg = _AMBER_BG if sw.source == "manual" else _SLATE_100
        src_fg = _AMBER_FG if sw.source == "manual" else _SLATE_700
        tag_w = 60
        c.setFillColor(src_bg)
        c.roundRect(x + w - pad - tag_w, cur_y - 2.5, tag_w, 11, 2.5, stroke=0, fill=1)
        c.setFillColor(src_fg)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawCentredString(x + w - pad - tag_w / 2, cur_y + 0.5, src_label)

    cur_y -= 13
    rows = [
        ("Mida:", _format_size(sw)),
        ("Marca / Model:", _format_brand_model(sw)),
        ("Càrrega / Vel.:", _format_load_speed(sw)),
        ("DOT:", _format_dot(sw)),
    ]
    if sw and sw.flags:
        rows.append(("Marcatges:", ", ".join(sw.flags)))

    label_col = 64
    val_max_w = inner_w - label_col
    for label, value in rows:
        c.setFont("Helvetica-Bold", 7.8)
        c.setFillColor(_SLATE_700)
        c.drawString(x + pad, cur_y, label)
        is_missing = value == "No llegit"
        c.setFont("Helvetica-Oblique" if is_missing else "Helvetica", 8.0)
        c.setFillColor(_SLATE_500 if is_missing else _SLATE_900)
        shown = _truncate_text(
            value,
            "Helvetica-Oblique" if is_missing else "Helvetica",
            8.0,
            val_max_w,
        )
        c.drawString(x + pad + label_col, cur_y, shown)
        cur_y -= 12.5

    # Ensure consistent vertical rhythm even when no flags row is shown
    if not (sw and sw.flags):
        cur_y -= 12.5

    # Divider
    cur_y += 2
    c.setStrokeColor(_SLATE_200)
    c.setLineWidth(0.6)
    c.line(x + pad, cur_y, x + w - pad, cur_y)
    cur_y -= 12

    # --- Section 2: Tread depth ---
    tread = analysis.tread_depth if analysis else None
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(_NAVY)
    c.drawString(x + pad, cur_y, "PROFUNDITAT DEL DIBUIX")
    cur_y -= 32

    box_gap = 6
    box_w = (inner_w - 2 * box_gap) / 3
    box_h = 27
    zones = [
        ("Interior", tread.inner_mm if tread else None),
        ("Centre", tread.center_mm if tread else None),
        ("Exterior", tread.outer_mm if tread else None),
    ]
    for idx, (zlabel, zval) in enumerate(zones):
        bx = x + pad + idx * (box_w + box_gap)
        c.setFillColor(_SLATE_50)
        c.setStrokeColor(_SLATE_200)
        c.setLineWidth(0.7)
        c.roundRect(bx, cur_y, box_w, box_h, 3, stroke=1, fill=1)
        c.setFont("Helvetica", 6.8)
        c.setFillColor(_SLATE_500)
        c.drawCentredString(bx + box_w / 2, cur_y + 18, zlabel)
        if zval is not None:
            c.setFont("Helvetica-Bold", 9.0)
            c.setFillColor(_mm_color(zval))
            c.drawCentredString(bx + box_w / 2, cur_y + 6, f"{zval:.1f} mm")
        else:
            c.setFont("Helvetica-Oblique", 7.3)
            c.setFillColor(_SLATE_500)
            c.drawCentredString(bx + box_w / 2, cur_y + 6.5, "no mesurat")

    cur_y -= 12
    method_key = tread.method if tread else "not_measured"
    method_text = METHOD_LABELS.get(method_key, method_key)
    c.setFont("Helvetica-Bold", 7.3)
    c.setFillColor(_SLATE_700)
    c.drawString(x + pad, cur_y, "Mètode:")
    c.setFont("Helvetica", 7.3)
    c.setFillColor(_SLATE_900)
    c.drawString(
        x + pad + 35,
        cur_y,
        _truncate_text(method_text, "Helvetica", 7.3, inner_w - 35),
    )

    # --- Section 3: Recommendation callout ---
    cur_y -= 50
    rec_h = 43
    c.setFillColor(bg)
    c.setStrokeColor(border)
    c.setLineWidth(0.6)
    c.roundRect(x + pad, cur_y, inner_w, rec_h, 4, stroke=1, fill=1)
    # Accent bar on left
    c.setFillColor(border)
    c.rect(x + pad, cur_y, 3.2, rec_h, stroke=0, fill=1)

    c.setFont("Helvetica-Bold", 7.2)
    c.setFillColor(fg)
    c.drawString(x + pad + 8, cur_y + rec_h - 10.5, "RECOMANACIÓ")
    _draw_wrapped_lines(
        c,
        rec.message,
        x=x + pad + 8,
        y_top=cur_y + rec_h - 20.5,
        max_width=inner_w - 13,
        font_name="Helvetica",
        font_size=7.4,
        line_height=9.2,
        max_lines=3,
        color=fg,
    )

    # --- Section 4: Review status & warnings ---
    cur_y -= 13
    requires_review = True if analysis is None else analysis.requires_review
    c.setFont("Helvetica-Bold", 7.4)
    c.setFillColor(_AMBER_FG if requires_review else _GREEN_FG)
    review_str = "Revisió requerida: SÍ" if requires_review else "Revisió requerida: NO"
    c.drawString(x + pad, cur_y, review_str)

    notes: list[str] = []
    if analysis is None:
        notes.append("Sense anàlisi registrada per aquesta posició")
    else:
        for item in analysis.review_reasons:
            if item not in notes:
                notes.append(item)
        if analysis.sidewall:
            for w_msg in analysis.sidewall.warnings:
                if w_msg not in notes:
                    notes.append(w_msg)

    cur_y -= 10.5
    if notes:
        joined = " · ".join(notes)
        _draw_wrapped_lines(
            c,
            joined,
            x=x + pad,
            y_top=cur_y,
            max_width=inner_w,
            font_name="Helvetica",
            font_size=6.9,
            line_height=8.6,
            max_lines=4,
            color=_SLATE_700,
        )
    else:
        c.setFont("Helvetica", 7.0)
        c.setFillColor(_SLATE_500)
        c.drawString(x + pad, cur_y, "Sense avisos pendents.")


def generate_tire_report_pdf(
    analyses: Mapping[str, Any] | Sequence[Any],
    output_path: str | Path | None = None,
    *,
    vehicle_label: str | None = None,
    inspection_id: str | None = None,
    generated_at: datetime | None = None,
) -> bytes:
    """Render a compact 1-page Rodi Vision PDF report for up to 4 tires.

    Args:
        analyses: Dict keyed by tire position (``front_left``, ``front_right``,
            ``rear_left``, ``rear_right``), an inspection dict with ``tires``,
            a ``grade_cli.py sidewall`` output dict, or a list of up to 4
            ``TireAnalysis`` objects/dicts.
        output_path: Optional file path where the generated PDF is written.
        vehicle_label: Optional vehicle reference/description for the header.
        inspection_id: Optional inspection identifier for the header.
        generated_at: Optional timestamp (defaults to ``datetime.now()``).

    Returns:
        Raw PDF bytes (always a single A4 page starting with ``%PDF``).
    """
    slots = normalize_tire_analyses(analyses)
    ts = generated_at or datetime.now()

    buf = io.BytesIO()
    page_w, page_h = A4  # 595.27 x 841.89 pt
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle("Rodi Vision — Informe de Pneumàtics")
    c.setAuthor("Rodi Vision")

    margin = 28
    usable_w = page_w - 2 * margin

    # --- Header banner ---
    banner_h = 54
    banner_y = page_h - margin - banner_h + 8
    c.setFillColor(_NAVY)
    c.roundRect(margin, banner_y, usable_w, banner_h, 6, stroke=0, fill=1)
    c.setFillColor(_AMBER_ACCENT)
    c.rect(margin, banner_y, usable_w, 3.5, stroke=0, fill=1)

    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 15)
    c.drawString(margin + 14, banner_y + 30, "RODI VISION")
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.setFont("Helvetica", 9.5)
    c.drawString(margin + 14, banner_y + 14, "Informe d'Inspecció de Pneumàtics (Client)")

    meta_lines = [f"Data: {ts.strftime('%Y-%m-%d %H:%M')}"]
    if inspection_id:
        meta_lines.append(f"Inspecció: {inspection_id}")
    if vehicle_label:
        meta_lines.append(f"Vehicle: {vehicle_label}")
    meta_lines.append("Orientació: vista del conductor")
    c.setFillColor(colors.HexColor("#E2E8F0"))
    c.setFont("Helvetica", 7.8)
    meta_y = banner_y + banner_h - 14
    for mline in meta_lines[:4]:
        c.drawRightString(margin + usable_w - 14, meta_y, mline)
        meta_y -= 10.2

    # --- Summary strip ---
    summary_h = 34
    summary_y = banner_y - summary_h - 10
    c.setFillColor(_SLATE_100)
    c.setStrokeColor(_SLATE_200)
    c.setLineWidth(0.75)
    c.roundRect(margin, summary_y, usable_w, summary_h, 5, stroke=1, fill=1)

    recs = {pos: evaluate_tread_recommendation(slots[pos].tread_depth if slots[pos] else None) for pos in TIRE_POSITIONS}
    analyzed_count = sum(1 for a in slots.values() if a is not None)
    urgent_count = sum(1 for r in recs.values() if r.status == "urgent")
    preventive_count = sum(1 for r in recs.values() if r.status == "preventive")
    review_count = sum(
        1 for a in slots.values() if a is None or a.requires_review
    )

    kpis = [
        ("Pneumàtics registrats", f"{analyzed_count} / 4", _NAVY),
        ("Sota mínim legal (<1,6 mm)", str(urgent_count), _RED_BORDER if urgent_count else _SLATE_700),
        ("Canvi preventiu (1,6–2,9 mm)", str(preventive_count), _AMBER_BORDER if preventive_count else _SLATE_700),
        ("Pendents de revisió", str(review_count), _AMBER_FG if review_count else _GREEN_FG),
    ]
    col_w = usable_w / len(kpis)
    for idx, (k_label, k_val, k_color) in enumerate(kpis):
        kx = margin + idx * col_w
        if idx > 0:
            c.setStrokeColor(_SLATE_200)
            c.line(kx, summary_y + 6, kx, summary_y + summary_h - 6)
        c.setFont("Helvetica", 7.0)
        c.setFillColor(_SLATE_500)
        c.drawCentredString(kx + col_w / 2, summary_y + 21, k_label)
        c.setFont("Helvetica-Bold", 11.0)
        c.setFillColor(k_color)
        c.drawCentredString(kx + col_w / 2, summary_y + 7.5, k_val)

    # --- 2x2 Grid of tire cards ---
    grid_top = summary_y - 12
    footer_top = 60
    gap = 12
    card_w = (usable_w - gap) / 2
    card_h = (grid_top - footer_top - gap) / 2

    layout = [
        ("front_left", margin, footer_top + card_h + gap),
        ("front_right", margin + card_w + gap, footer_top + card_h + gap),
        ("rear_left", margin, footer_top),
        ("rear_right", margin + card_w + gap, footer_top),
    ]
    for pos, cx, cy in layout:
        _draw_tire_card(c, pos, slots[pos], cx, cy, card_w, card_h)

    # --- Footer ---
    c.setStrokeColor(_SLATE_200)
    c.setLineWidth(0.75)
    c.line(margin, footer_top - 10, margin + usable_w, footer_top - 10)
    c.setFont("Helvetica", 6.8)
    c.setFillColor(_SLATE_500)
    c.drawString(
        margin,
        footer_top - 21,
        "Referència: mínim legal 1,6 mm (Reglament General de Vehicles) · llindar preventiu recomanat: 3,0 mm.",
    )
    c.drawString(
        margin,
        footer_top - 31,
        "Honestedat de dades: els camps 'No llegit' o 'no mesurat' indiquen absència de lectura/mesura (mai 0 ni valors inventats).",
    )
    c.setFont("Helvetica-Bold", 7.0)
    c.setFillColor(_SLATE_700)
    c.drawRightString(margin + usable_w, footer_top - 31, "Rodi Vision · Pàgina 1/1")

    c.showPage()
    c.save()

    pdf_bytes = buf.getvalue()
    if output_path is not None:
        out = Path(output_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(pdf_bytes)
    return pdf_bytes
