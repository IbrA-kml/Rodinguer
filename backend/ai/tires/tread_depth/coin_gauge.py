"""Level 3 MVP: tread depth with a 1 EUR coin as a metric reference.

Protocol (mechanic at reception):
1. Put a 1 EUR coin upright (on its edge) into the groove, touching the groove bottom.
2. Take a photo from the front, camera roughly perpendicular to the coin face.

Geometry: the coin diameter D = 23.25 mm gives the scale. The visible part of the
coin above the tread surface is a circular segment of height h (px). With the coin
bottom on the groove floor, depth = D * (1 - h / (2r)), where r is the coin radius
in px (fitted on the visible arc, so a partly hidden coin still gives r).

The tread surface line is detected automatically as the lowest row of visible coin
pixels; the app can pass ``tread_line_y`` when the mechanic marks it by hand.
Anything implausible returns ``depth_mm=None`` with a reason (no number invented).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import cv2
import numpy as np

EURO_1_DIAMETER_MM = 23.25


@dataclass
class CoinMeasurement:
    depth_mm: float | None
    coin: tuple[float, float, float] | None = None  # cx, cy, r (px)
    tread_line_y: float | None = None
    visible_height_px: float | None = None
    mm_per_px: float | None = None
    confidence: float = 0.0
    line_source: str | None = None  # "auto" | "manual"
    warnings: list[str] = field(default_factory=list)


def _ransac_circle(pts: np.ndarray, iters: int = 300, tol: float = 2.0,
                   seed: int = 0) -> tuple[float, float, float, float] | None:
    """Robust circle fit; returns (cx, cy, r, inlier_ratio)."""
    rng = np.random.default_rng(seed)
    best = None
    n = len(pts)
    if n < 10:
        return None
    for _ in range(iters):
        a, b, c = pts[rng.choice(n, 3, replace=False)]
        d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
        if abs(d) < 1e-6:
            continue
        ux = ((a @ a) * (b[1] - c[1]) + (b @ b) * (c[1] - a[1]) + (c @ c) * (a[1] - b[1])) / d
        uy = ((a @ a) * (c[0] - b[0]) + (b @ b) * (a[0] - c[0]) + (c @ c) * (b[0] - a[0])) / d
        r = math.hypot(a[0] - ux, a[1] - uy)
        res = np.abs(np.hypot(pts[:, 0] - ux, pts[:, 1] - uy) - r)
        inl = (res < max(tol, 0.01 * r)).mean()
        if best is None or inl > best[3]:
            best = (ux, uy, r, inl)
    return best


def coin_mask(img: np.ndarray) -> np.ndarray:
    """Metal is much brighter than tire rubber: Otsu on a blurred grayscale."""
    g = cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    _, m = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, k)
    return cv2.morphologyEx(m, cv2.MORPH_CLOSE, k)


def measure_coin_depth(img: np.ndarray, tread_line_y: float | None = None,
                       coin_diameter_mm: float = EURO_1_DIAMETER_MM) -> CoinMeasurement:
    h, w = img.shape[:2]
    out = CoinMeasurement(depth_mm=None)
    mask = coin_mask(img)
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        out.warnings.append("no coin found")
        return out
    cnt = max(contours, key=cv2.contourArea)
    area = cv2.contourArea(cnt)
    if area < 0.002 * h * w:
        out.warnings.append("coin too small in the photo: get closer")
        return out
    pts = cnt[:, 0, :].astype(np.float64)
    x, y, bw, bh = cv2.boundingRect(cnt)
    # the bottom edge of the visible coin is the tread surface, not the coin rim:
    # fit the circle on the upper part of the outline only
    upper = pts[pts[:, 1] < y + bh - max(3, 0.08 * bh)]
    fit = _ransac_circle(upper if len(upper) >= 10 else pts)
    if fit is None:
        out.warnings.append("coin outline not circular")
        return out
    cx, cy, r, inl = fit
    out.coin = (float(cx), float(cy), float(r))
    if inl < 0.5 or not (bw * 0.45 < r < bw * 0.75):
        out.warnings.append("coin outline does not fit a circle well: retake the photo")
        out.confidence = float(inl) * 0.5
        return out

    if tread_line_y is not None:
        line, out.line_source = float(tread_line_y), "manual"
    else:
        line, out.line_source = float(y + bh), "auto"
    out.tread_line_y = line
    top = cy - r
    vis = line - top
    out.visible_height_px = float(vis)
    out.mm_per_px = coin_diameter_mm / (2 * r)
    frac = vis / (2 * r)
    if frac >= 0.97:
        out.warnings.append("whole coin visible: it is not inside the groove")
        return out
    if frac <= 0.25:
        out.warnings.append("less than a quarter of the coin visible: check the photo")
        return out
    depth = coin_diameter_mm * (1 - frac)
    out.depth_mm = round(float(depth), 1)
    # confidence: outline fit quality, penalised for a coin seen at an angle (ellipse)
    aspect = min(bw, 2 * r) / max(bw, 2 * r)
    out.confidence = round(float(inl * aspect), 3)
    if aspect < 0.85:
        out.warnings.append("coin seen at an angle: hold the phone parallel to the coin")
    return out


def draw_measurement(img: np.ndarray, m: CoinMeasurement) -> np.ndarray:
    vis = img.copy()
    if m.coin:
        cx, cy, r = m.coin
        cv2.circle(vis, (int(cx), int(cy)), int(r), (0, 215, 255), 2)
    if m.tread_line_y is not None:
        y = int(m.tread_line_y)
        cv2.line(vis, (0, y), (vis.shape[1], y), (0, 0, 255), 2)
    label = f"{m.depth_mm} mm" if m.depth_mm is not None else (m.warnings[0] if m.warnings else "?")
    cv2.putText(vis, label, (10, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 0), 5)
    cv2.putText(vis, label, (10, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (255, 255, 255), 2)
    return vis
