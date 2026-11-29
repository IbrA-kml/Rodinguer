import random

import numpy as np
import torch

from ai.tires.ocr_reader.crnn import CHARSET, CRNN, ctc_greedy, encode, normalize_label, prepare
from ai.tires.ocr_reader.synth import random_dot_text, random_size_text, render


def test_normalize_and_encode():
    assert normalize_label(" 205/55  r16 91v ") == "205/55 R16 91V"
    assert all(0 < i <= len(CHARSET) for i in encode("DOT XJ4L 2319"))


def test_ctc_greedy_collapses_repeats_and_blanks():
    seq = [0, encode("2")[0], encode("2")[0], 0, encode("2")[0], encode("5")[0]]
    logits = torch.full((len(seq), 1, len(CHARSET) + 1), -10.0)
    for t, k in enumerate(seq):
        logits[t, 0, k] = 10.0
    assert ctc_greedy(logits)[0][0] == "225"


def test_model_output_shape():
    x = torch.from_numpy(prepare(np.zeros((20, 180), np.uint8)))[None, None]
    assert CRNN()(x).shape == (64, 1, len(CHARSET) + 1)


def test_synthetic_texts_are_parseable_sizes():
    from ai.tires.parser.tire_code import parse_tire_text
    rng = random.Random(1)
    for _ in range(50):
        assert parse_tire_text(random_size_text(rng)).has_size
        assert random_dot_text(rng)


def test_render_shape():
    img = render("205/55 R16 91V", random.Random(0), [])
    assert img.shape[0] == 32 and img.dtype == np.uint8
