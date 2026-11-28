"""Level 3 research line: absolute tread depth by laser-line triangulation.

Why: a single RGB photo has no metric depth. Monocular "depth" networks give
relative depth only and cannot reach 0.5 mm. A projected line laser gives a
geometric, verifiable measurement with a phone camera:

    camera looks perpendicular to the tread; a line laser hits the tread at a
    known oblique angle across the grooves. Where the laser falls into a
    groove, the line shifts sideways by  d_px = depth * k  (k in px/mm),
    where k depends on the laser angle and the image scale.

``k`` is NOT assumed: it is fitted from captures of a calibration block with
known steps (e.g. 2, 4, 6, 8 mm, verified with the depth gauge), taken with the
same rig. Every measurement is rejected (None) when the line cannot be
extracted cleanly or when the calibration does not apply.

This module is the measurement core; its accuracy must be validated against
depth-gauge readings on physical tires (see docs/level3_data_plan.md) before
any number is shown to a user.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


@dataclass
class Calibration:
    px_per_mm: float
    intercept_px: float
    residual_mm: float  # RMS error on the calibration steps
    n_points: int
    rig_id: str = "unknown"

    def to_mm(self, shift_px: float) -> float:
        return (shift_px - self.intercept_px) / self.px_per_mm


def fit_calibration(shifts_px: list[float], depths_mm: list[float], rig_id: str = "unknown",
                    max_residual_mm: float = 0.2) -> Calibration:
    """Least-squares line shift_px = k * depth_mm + b from gauge-verified steps."""
    x = np.asarray(depths_mm, float)
    y = np.asarray(shifts_px, float)
    if len(x) < 3 or np.ptp(x) < 2:
        raise ValueError("need >= 3 calibration steps spanning >= 2 mm")
    k, b = np.polyfit(x, y, 1)
    if k <= 0:
        raise ValueError("non-positive slope: laser geometry or extraction is wrong")
    res = np.sqrt(np.mean(((y - b) / k - x) ** 2))
    if res > max_residual_mm:
        raise ValueError(f"calibration residual {res:.3f} mm > {max_residual_mm} mm")
    return Calibration(float(k), float(b), float(res), len(x), rig_id)


def extract_laser_line(img_bgr: np.ndarray, min_contrast: float = 40.0) -> np.ndarray:
    """Sub-pixel row of the laser line for each column (NaN where not found).

    Uses red-dominance (R - max(G,B)) and an intensity-weighted centroid around
    the per-column peak.
    """
    img = img_bgr.astype(np.float32)
    red = img[..., 2] - np.maximum(img[..., 0], img[..., 1])
    h, w = red.shape
    rows = np.full(w, np.nan, np.float32)
    peak = red.argmax(axis=0)
    peak_val = red[peak, np.arange(w)]
    med = np.median(red, axis=0)
    for x in range(w):
        if peak_val[x] - med[x] < min_contrast:
            continue
        a, b = max(peak[x] - 4, 0), min(peak[x] + 5, h)
        wts = np.clip(red[a:b, x] - med[x], 0, None)
        if wts.sum() > 0:
            rows[x] = float((np.arange(a, b) * wts).sum() / wts.sum())
    return rows


@dataclass
class GrooveDepth:
    x_start: int
    x_end: int
    shift_px: float
    depth_mm: float | None
    reason: str | None = None


@dataclass
class ProfileResult:
    grooves: list[GrooveDepth]
    valid_fraction: float
    notes: list[str] = field(default_factory=list)


def measure_profile(rows: np.ndarray, cal: Calibration, min_valid: float = 0.7,
                    min_groove_px: int = 4, min_shift_px: float | None = None) -> ProfileResult:
    """Find groove segments (line shifted away from the tread surface baseline)
    and convert their shift to mm with the calibration."""
    valid = ~np.isnan(rows)
    vf = float(valid.mean())
    if vf < min_valid:
        return ProfileResult([], vf, [f"laser line visible in only {vf:.0%} of columns"])
    xs = np.arange(len(rows))
    # Tread surface baseline: robust line fit on the upper half of the samples
    # (the surface is the dominant level; grooves are a minority).
    base = np.polyfit(xs[valid], rows[valid], 1)
    resid = rows - np.polyval(base, xs)
    keep = valid & (np.abs(resid) < np.nanpercentile(np.abs(resid), 60))
    base = np.polyfit(xs[keep], rows[keep], 1)
    shift = rows - np.polyval(base, xs)
    thr = min_shift_px if min_shift_px is not None else max(cal.px_per_mm * 0.5, 2.0)
    in_groove = valid & (shift > thr)
    grooves: list[GrooveDepth] = []
    x = 0
    while x < len(rows):
        if not in_groove[x]:
            x += 1
            continue
        s = x
        while x < len(rows) and in_groove[x]:
            x += 1
        if x - s >= min_groove_px:
            seg = shift[s:x]
            # Groove bottom: robust high percentile of the shift inside the segment.
            sp = float(np.percentile(seg, 80))
            missing = float(np.isnan(rows[max(s - 2, 0):min(x + 2, len(rows))]).mean())
            if missing > 0.3:
                grooves.append(GrooveDepth(s, x, sp, None, "laser occluded at groove walls"))
            else:
                grooves.append(GrooveDepth(s, x, sp, round(cal.to_mm(sp), 2)))
    return ProfileResult(grooves, vf)
