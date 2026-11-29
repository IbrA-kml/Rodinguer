"""Model B experiment: rebuild text from per-character detections (Dataset B).

A character detector returns boxes with a single-character class. On an
unwrapped (horizontal) strip, characters are sorted left-to-right and split
into tokens where the horizontal gap is large relative to character width.
"""

from __future__ import annotations

from dataclasses import dataclass
from statistics import median


@dataclass
class CharBox:
    char: str
    x1: float
    y1: float
    x2: float
    y2: float
    score: float = 1.0

    @property
    def cx(self) -> float:
        return (self.x1 + self.x2) / 2

    @property
    def cy(self) -> float:
        return (self.y1 + self.y2) / 2

    @property
    def w(self) -> float:
        return self.x2 - self.x1

    @property
    def h(self) -> float:
        return self.y2 - self.y1


def _nms_same_position(chars: list[CharBox], iou_thr: float = 0.6) -> list[CharBox]:
    """Keep the highest-score class when two classes fire on the same glyph."""
    def iou(a: CharBox, b: CharBox) -> float:
        ix = max(0, min(a.x2, b.x2) - max(a.x1, b.x1))
        iy = max(0, min(a.y2, b.y2) - max(a.y1, b.y1))
        inter = ix * iy
        return inter / (a.w * a.h + b.w * b.h - inter + 1e-9)

    kept: list[CharBox] = []
    for c in sorted(chars, key=lambda c: -c.score):
        if all(iou(c, k) < iou_thr for k in kept):
            kept.append(c)
    return kept


def assemble_lines(chars: list[CharBox], gap_factor: float = 0.6,
                   line_factor: float = 0.7) -> list[str]:
    """Group characters into lines (by y) and tokens (by x gaps)."""
    if not chars:
        return []
    chars = _nms_same_position(chars)
    mh = median(c.h for c in chars)
    lines: list[list[CharBox]] = []
    for c in sorted(chars, key=lambda c: c.cy):
        if lines and abs(c.cy - median(x.cy for x in lines[-1])) < mh * line_factor:
            lines[-1].append(c)
        else:
            lines.append([c])
    out = []
    for line in lines:
        line.sort(key=lambda c: c.cx)
        mw = median(c.w for c in line)
        s = line[0].char
        for prev, cur in zip(line, line[1:]):
            if cur.x1 - prev.x2 > mw * gap_factor:
                s += " "
            s += cur.char
        out.append(s)
    return out
