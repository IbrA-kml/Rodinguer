"""PaddleOCR baseline (pretrained PP-OCRv5 mobile, English).

Two entry points:
* ``recognize_line`` - recognition only, for an already rectified single line
  (e.g. an unwrapped sidewall strip). Fast.
* ``read`` - detection + recognition for arbitrary images (full photo fallback).

Fine-tuned recognition weights can be plugged in with ``rec_model_dir``.
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass

import numpy as np

os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
log = logging.getLogger(__name__)


@dataclass
class OcrLine:
    text: str
    score: float
    polygon: list[list[float]] | None = None


class PaddleReader:
    def __init__(self, rec_model: str = "en_PP-OCRv5_mobile_rec",
                 det_model: str = "PP-OCRv5_mobile_det",
                 rec_model_dir: str | None = None, device: str = "cpu"):
        self.rec_model = rec_model
        self.det_model = det_model
        self.rec_model_dir = rec_model_dir
        self.device = device
        self._rec = None
        self._ocr = None

    # lazy loading: importing paddle costs ~3 s and ~400 MB
    def _get_rec(self):
        if self._rec is None:
            from paddleocr import TextRecognition
            kw = {"model_name": self.rec_model, "device": self.device, "enable_mkldnn": False}
            if self.rec_model_dir:
                kw["model_dir"] = self.rec_model_dir
            self._rec = TextRecognition(**kw)
        return self._rec

    def _get_ocr(self):
        if self._ocr is None:
            from paddleocr import PaddleOCR
            kw = dict(text_detection_model_name=self.det_model,
                      text_recognition_model_name=self.rec_model,
                      use_doc_orientation_classify=False, use_doc_unwarping=False,
                      use_textline_orientation=True, device=self.device,
                      enable_mkldnn=False)
            if self.rec_model_dir:
                kw["text_recognition_model_dir"] = self.rec_model_dir
            self._ocr = PaddleOCR(**kw)
        return self._ocr

    @property
    def version(self) -> str:
        return f"paddleocr:{self.det_model}+{self.rec_model_dir or self.rec_model}"

    def recognize_line(self, img: np.ndarray) -> OcrLine:
        out = list(self._get_rec().predict(input=img))
        if not out:
            return OcrLine("", 0.0)
        return OcrLine(str(out[0]["rec_text"]), float(out[0]["rec_score"]))

    def read(self, img: np.ndarray, min_score: float = 0.3) -> list[OcrLine]:
        res = list(self._get_ocr().predict(img))
        lines: list[OcrLine] = []
        for r in res:
            for text, score, poly in zip(r["rec_texts"], r["rec_scores"], r["rec_polys"]):
                if float(score) >= min_score and str(text).strip():
                    lines.append(OcrLine(str(text), float(score), np.asarray(poly).tolist()))
        return lines
