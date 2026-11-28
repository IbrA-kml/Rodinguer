"""Lector de fotos de flanco (v0: contrato estable, lectura mínima).

    from ai.tires.photo_reader import analyze_photo
    out = analyze_photo(cv2.imread("foto.jpg"))

Devuelve siempre el mismo dict (ver ``empty_result``). Nunca inventa: lo que no
se ha leído es ``None``.
"""

from __future__ import annotations

import time

import numpy as np

KINDS = ("sidewall_size", "sidewall_dot", "sidewall_brand", "sidewall_other", "coin", "tread", "other")


def empty_result(kind: str = "other") -> dict:
    return {"kind": kind, "size": None, "brand": None, "dot": None, "confidence": 0.0, "ms": 0}


def _is_coin(img: np.ndarray) -> bool:
    from ..tread_depth.coin_gauge import measure_coin_depth
    m = measure_coin_depth(img)
    return m.coin is not None and m.confidence >= 0.6


def analyze_photo(img_bgr: np.ndarray) -> dict:
    t0 = time.perf_counter()
    out = empty_result()
    if img_bgr is None or img_bgr.ndim != 3 or img_bgr.size == 0:
        out["ms"] = int((time.perf_counter() - t0) * 1000)
        return out
    if _is_coin(img_bgr):
        out["kind"] = "coin"
    out["ms"] = int((time.perf_counter() - t0) * 1000)
    return out
