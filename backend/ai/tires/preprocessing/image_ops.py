"""Image preprocessing for sidewall OCR.

Sidewall text is embossed black-on-black and curved along the tire. The main
tool here is ``unwrap_sector``: it maps an annular sector around the tire
centre to a straight horizontal strip, so the OCR sees a flat text line.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import cv2
import numpy as np


@dataclass
class Circle:
    cx: float
    cy: float
    r: float


def to_gray(img: np.ndarray) -> np.ndarray:
    return img if img.ndim == 2 else cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)


def clahe(img: np.ndarray, clip: float = 3.0, tiles: int = 8) -> np.ndarray:
    g = to_gray(img)
    return cv2.createCLAHE(clipLimit=clip, tileGridSize=(tiles, tiles)).apply(g)


def emboss_enhance(img: np.ndarray) -> np.ndarray:
    """CLAHE + unsharp mask: raises contrast of raised rubber letters."""
    g = clahe(img, 3.0, 8)
    blur = cv2.GaussianBlur(g, (0, 0), 3)
    return cv2.addWeighted(g, 1.6, blur, -0.6, 0)


def to_bgr(img: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(img, cv2.COLOR_GRAY2BGR) if img.ndim == 2 else img


def resize_to_height(img: np.ndarray, height: int) -> np.ndarray:
    h, w = img.shape[:2]
    if h == 0:
        return img
    s = height / h
    return cv2.resize(img, (max(1, int(w * s)), height),
                      interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA)


def fit_circle(points: np.ndarray) -> Circle | None:
    """Algebraic least-squares circle fit (Kasa). Needs >= 3 non-collinear points."""
    pts = np.asarray(points, dtype=np.float64)
    if len(pts) < 3:
        return None
    x, y = pts[:, 0], pts[:, 1]
    A = np.column_stack([x, y, np.ones_like(x)])
    b = -(x ** 2 + y ** 2)
    try:
        (D, E, F), *_ = np.linalg.lstsq(A, b, rcond=None)
    except np.linalg.LinAlgError:
        return None
    cx, cy = -D / 2, -E / 2
    r2 = cx ** 2 + cy ** 2 - F
    if r2 <= 0 or not np.isfinite(r2):
        return None
    return Circle(float(cx), float(cy), float(math.sqrt(r2)))


def hough_circles(img: np.ndarray, max_n: int = 6) -> list[Circle]:
    """Candidate tire contours (outer edge or rim) from a downscaled image."""
    g = to_gray(img)
    h, w = g.shape
    s = 512 / max(h, w)
    small = cv2.medianBlur(cv2.resize(g, (int(w * s), int(h * s))), 5)
    m = min(small.shape)
    out: list[Circle] = []
    for p2 in (40, 25):
        circles = cv2.HoughCircles(small, cv2.HOUGH_GRADIENT, dp=1.5, minDist=m // 8,
                                   param1=120, param2=p2, minRadius=int(m * 0.15),
                                   maxRadius=int(m * 0.6))
        if circles is not None:
            out += [Circle(cx / s, cy / s, r / s) for cx, cy, r in circles[0][:max_n]]
        if out:
            break
    return out


def detect_tire_circle(img: np.ndarray) -> Circle | None:
    """Fallback: strongest Hough circle."""
    c = hough_circles(img, 1)
    return c[0] if c else None


def circle_score(c: Circle, boxes: list[tuple[float, float, float, float]]) -> float:
    """How well ``c`` explains text regions as thin arcs around it.

    For the right centre every region is long along the arc and thin radially, so
    the median arc-length / radial-thickness ratio is high. A wrong centre makes
    regions look short and thick (squashed strips).
    """
    ratios = []
    for b in boxes:
        r_in, r_out, t0, t1 = box_polar_extent(b, c, pad=0)
        thick = max(r_out - r_in, 1.0)
        if thick > 0.8 * c.r or (t1 - t0) > np.radians(200):
            ratios.append(0.0)
            continue
        ratios.append((t1 - t0) * (r_in + r_out) / 2 / thick)
    return float(np.median(ratios)) if ratios else 0.0


def _ring_residual(c: Circle, centers: np.ndarray) -> float:
    """Relative spread of region-centre distances to ``c`` (text lies on one ring)."""
    d = np.hypot(centers[:, 0] - c.cx, centers[:, 1] - c.cy)
    return float(d.std() / max(d.mean(), 1.0))


def best_circle(img: np.ndarray, boxes: list[tuple[float, float, float, float]],
                extra_points: np.ndarray | None = None) -> Circle | None:
    """Tire centre for unwrapping.

    1. Polygon points (training export) follow the text arcs: fit them directly.
    2. With >= 4 regions spread around the tire, the fit through region centres is
       reliable (they lie on one ring); use it when the ring residual is small.
    3. Otherwise pick, among that fit and Hough candidates, the one that puts the
       region centres at the most uniform distance.
    """
    h, w = img.shape[:2]

    def plausible(c: Circle | None) -> bool:
        return (c is not None and -0.2 * w < c.cx < 1.2 * w and -0.2 * h < c.cy < 1.2 * h
                and 0.1 * min(h, w) < c.r < 1.5 * max(h, w))

    if extra_points is not None and len(extra_points) >= 3:
        c = fit_circle(extra_points)
        if plausible(c):
            return c
    centers = np.array([((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) for b in boxes]) if boxes else None
    cands: list[Circle] = []
    if centers is not None and len(centers) >= 3:
        c = fit_circle(centers)
        if plausible(c):
            if len(centers) >= 4 and _ring_residual(c, centers) < 0.08:
                return c
            cands.append(c)
    cands += [c for c in hough_circles(img) if plausible(c)]
    if not cands:
        return None
    if centers is None or len(centers) < 2:
        return cands[0]
    best = min(cands, key=lambda c: _ring_residual(c, centers))
    return best if _ring_residual(best, centers) < 0.2 else None


def unwrap_sector(img: np.ndarray, c: Circle, r_in: float, r_out: float,
                  theta0: float, theta1: float, out_h: int = 64) -> np.ndarray:
    """Map the annular sector [r_in, r_out] x [theta0, theta1] (radians, image
    coordinates, i.e. clockwise on screen) to a strip of height ``out_h``.

    Row 0 = outer radius (letter tops point outwards on most sidewalls),
    columns follow increasing angle (clockwise reading direction).
    """
    if theta1 < theta0:
        theta1 += 2 * math.pi
    r_mid = (r_in + r_out) / 2
    scale = out_h / max(r_out - r_in, 1)
    out_w = max(8, int((theta1 - theta0) * r_mid * scale))
    thetas = np.linspace(theta0, theta1, out_w, dtype=np.float32)
    radii = np.linspace(r_out, r_in, out_h, dtype=np.float32)
    rr, tt = np.meshgrid(radii, thetas, indexing="ij")
    map_x = (c.cx + rr * np.cos(tt)).astype(np.float32)
    map_y = (c.cy + rr * np.sin(tt)).astype(np.float32)
    return cv2.remap(img, map_x, map_y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def polar_extent(points: np.ndarray, c: Circle, pad: float = 0.15) -> tuple[float, float, float, float]:
    """Radial and angular extent of a set of points around circle ``c``.

    Angles are unwrapped relative to the mean direction so sectors crossing
    the +x axis work.
    """
    d = points - np.array([c.cx, c.cy])
    r = np.hypot(d[:, 0], d[:, 1])
    ang = np.arctan2(d[:, 1], d[:, 0])
    ref = math.atan2(np.sin(ang).mean(), np.cos(ang).mean())
    rel = (ang - ref + math.pi) % (2 * math.pi) - math.pi
    r_in, r_out = r.min(), r.max()
    dr = (r_out - r_in) * pad
    da = (rel.max() - rel.min()) * pad / 2
    return (max(r_in - dr, 1.0), r_out + dr, ref + rel.min() - da, ref + rel.max() + da)


def box_polar_extent(box: tuple[float, float, float, float], c: Circle,
                     pad: float = 0.15) -> tuple[float, float, float, float]:
    """Polar extent of an axis-aligned box around a text arc.

    Angles come from the box border. The radial band is where the ray from the
    tire centre through the box centre crosses the box: for a diagonal arc this
    is much tighter than the corners' radii (which include empty corners).
    """
    _, _, t0, t1 = polar_extent(box_corners(*box), c, pad=pad)
    x1, y1, x2, y2 = box
    mx, my = (x1 + x2) / 2 - c.cx, (y1 + y2) / 2 - c.cy
    n = math.hypot(mx, my) or 1.0
    ux, uy = mx / n, my / n
    lo, hi = 0.0, float("inf")
    for u, a, b0, b1 in ((ux, c.cx, x1, x2), (uy, c.cy, y1, y2)):
        if abs(u) < 1e-9:
            continue
        ta, tb = (b0 - a) / u, (b1 - a) / u
        lo, hi = max(lo, min(ta, tb)), min(hi, max(ta, tb))
    if not np.isfinite(hi) or hi <= lo:
        r_in, r_out, _, _ = polar_extent(box_corners(*box), c, pad=pad)
        return r_in, r_out, t0, t1
    dr = (hi - lo) * pad
    return max(lo - dr, 1.0), hi + dr, t0, t1


def box_corners(x1: float, y1: float, x2: float, y2: float, n: int = 5) -> np.ndarray:
    """Sample points along a box border (more robust polar extent than 4 corners)."""
    xs = np.linspace(x1, x2, n)
    ys = np.linspace(y1, y2, n)
    return np.array([(x, y1) for x in xs] + [(x, y2) for x in xs] +
                    [(x1, y) for y in ys] + [(x2, y) for y in ys], dtype=np.float64)


def crop_box(img: np.ndarray, x1: float, y1: float, x2: float, y2: float, pad: float = 0.08) -> np.ndarray:
    h, w = img.shape[:2]
    pw, ph = (x2 - x1) * pad, (y2 - y1) * pad
    a, b = max(int(x1 - pw), 0), max(int(y1 - ph), 0)
    c, d = min(int(x2 + pw), w), min(int(y2 + ph), h)
    return img[b:d, a:c].copy()


def ocr_variants(img: np.ndarray, box: tuple[float, float, float, float],
                 circle: Circle | None, line_height: int = 48,
                 points: np.ndarray | None = None) -> list[tuple[str, np.ndarray]]:
    """Candidate images for one region, best-first. ``points`` (e.g. an annotated
    polygon) gives a tighter radial band than the box."""
    variants: list[tuple[str, np.ndarray]] = []
    if circle is not None:
        if points is not None and len(points) >= 3:
            r_in, r_out, t0, t1 = polar_extent(points, circle, pad=0.12)
        else:
            r_in, r_out, t0, t1 = box_polar_extent(box, circle)
        # A box much wider than the sidewall ring means the circle is wrong.
        if r_out - r_in < circle.r * 0.8 and (t1 - t0) < math.radians(200):
            strip = unwrap_sector(img, circle, r_in, r_out, t0, t1, out_h=line_height)
            variants.append(("unwrap", strip))
            variants.append(("unwrap_enh", to_bgr(emboss_enhance(strip))))
            variants.append(("unwrap_rot180", cv2.rotate(strip, cv2.ROTATE_180)))
    x1, y1, x2, y2 = box
    bw, bh = x2 - x1, y2 - y1
    # text continues along the long side: widen the crop there (close-ups cut the first digits)
    long_pad = 0.2 * max(bw, bh)
    px, py = (0.08 * bw, long_pad) if bh > bw else (long_pad, 0.08 * bh)
    h, w = img.shape[:2]
    crop = img[max(int(y1 - py), 0):min(int(y2 + py), h), max(int(x1 - px), 0):min(int(x2 + px), w)].copy()
    if crop.size:
        if bh > 1.6 * bw:  # vertical text (close-up of a mounted wheel): read it rotated
            variants.append(("crop_rot_cw", cv2.rotate(crop, cv2.ROTATE_90_CLOCKWISE)))
            variants.append(("crop_rot_ccw", cv2.rotate(crop, cv2.ROTATE_90_COUNTERCLOCKWISE)))
        variants.append(("crop", crop))
        variants.append(("crop_enh", to_bgr(emboss_enhance(crop))))
    return variants
