"""Tests del lector de fotos que no necesitan los datos privados de Rodi."""

import numpy as np

from ai.tires.photo_reader import KINDS, analyze_photo

KEYS = {"kind", "size", "brand", "dot", "confidence", "ms"}


def test_contract_on_blank_image():
    out = analyze_photo(np.full((480, 640, 3), 40, np.uint8))
    assert set(out) == KEYS
    assert out["kind"] in KINDS
    assert out["size"] is None and out["brand"] is None and out["dot"] is None
    assert isinstance(out["ms"], int)


def test_contract_on_bad_input():
    out = analyze_photo(None)
    assert set(out) == KEYS and out["size"] is None
