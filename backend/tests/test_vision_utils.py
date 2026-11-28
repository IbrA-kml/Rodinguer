import math

import cv2
import numpy as np
import pytest

from ai.tires.ocr_reader.char_assembler import CharBox, assemble_lines
from ai.tires.preprocessing.image_ops import Circle, fit_circle, polar_extent, unwrap_sector, box_corners
from ai.tires.tread_segmentation.segmenter import Groove, assign_zones
from ai.tires.tread_depth.interval_classifier import class_dir_name, parse_interval


def test_fit_circle_exact():
    t = np.linspace(0, 2 * np.pi, 7, endpoint=False)
    pts = np.column_stack([300 + 120 * np.cos(t), 200 + 120 * np.sin(t)])
    c = fit_circle(pts)
    assert c.cx == pytest.approx(300, abs=1e-6)
    assert c.cy == pytest.approx(200, abs=1e-6)
    assert c.r == pytest.approx(120, abs=1e-6)


def test_fit_circle_needs_three_points():
    assert fit_circle(np.array([[0, 0], [1, 1]])) is None


def test_unwrap_straightens_curved_text():
    """Text drawn along an arc must become a horizontal line after unwrapping."""
    img = np.zeros((600, 600, 3), np.uint8)
    c = Circle(300, 300, 0)
    # draw a white arc band (radius 200-230) between -60 and +60 degrees around "north"
    cv2.ellipse(img, (300, 300), (215, 215), 0, -150, -30, (255, 255, 255), 30)
    strip = unwrap_sector(img, c, 190, 240, math.radians(-150), math.radians(-30), out_h=50)
    rows_white = (strip[..., 0] > 128).mean(axis=1)
    # the band occupies the middle rows uniformly along the whole width
    assert rows_white[20:30].mean() > 0.95
    assert rows_white[:5].mean() < 0.05 and rows_white[-5:].mean() < 0.05


def test_polar_extent_wraps_across_axis():
    c = Circle(0, 0, 100)
    pts = np.array([[100, -10], [100, 10], [110, 0], [90, 0]], float)  # straddles angle 0
    r_in, r_out, t0, t1 = polar_extent(pts, c, pad=0)
    assert r_in < 91 and r_out > 109
    assert t0 < 0 < t1 and (t1 - t0) < 0.3


def test_box_corners_count():
    assert box_corners(0, 0, 10, 10, n=5).shape == (20, 2)


def test_char_assembler_tokens_and_lines():
    chars = [CharBox(c, x, 0, x + 10, 20) for c, x in
             zip("205/55", [0, 12, 24, 36, 48, 60])]
    chars += [CharBox("R", 90, 0, 100, 20), CharBox("1", 102, 0, 112, 20), CharBox("6", 114, 0, 124, 20)]
    chars += [CharBox("9", 0, 40, 10, 60), CharBox("1", 12, 40, 22, 60), CharBox("V", 24, 40, 34, 60)]
    assert assemble_lines(chars) == ["205/55 R16", "91V"]


def test_char_assembler_dedup_same_glyph():
    chars = [CharBox("0", 0, 0, 10, 20, 0.9), CharBox("O", 0, 0, 10, 20, 0.4), CharBox("5", 12, 0, 22, 20)]
    assert assemble_lines(chars) == ["05"]


def _g(x):
    return Groove(1.0, x, 10, 100)


@pytest.mark.parametrize("n, expected", [
    (4, ([0], [1, 2], [3])),
    (3, ([0], [1], [2])),
    (5, ([0], [1, 2, 3], [4])),
    (6, ([0, 1], [2, 3], [4, 5])),
])
def test_assign_zones(n, expected):
    grooves = [_g(x) for x in range(0, n * 100, 100)]
    z = assign_zones(grooves, 1000)
    assert (z.inner, z.center, z.outer) == expected


def test_assign_zones_inner_side_right():
    z = assign_zones([_g(100), _g(500), _g(900)], 1000, inner_side="right")
    assert z.inner == [2] and z.outer == [0]


def test_assign_zones_degenerate():
    assert assign_zones([], 100).notes == ["no grooves detected"]
    assert assign_zones([_g(1)], 100).center == [0]


def test_interval_labels():
    assert parse_interval("3-4 mm") == (3.0, 4.0)
    assert parse_interval("0-2 mm") == (0.0, 2.0)
    assert class_dir_name("3-4 mm") == "3_4mm"
    assert parse_interval("good") is None
