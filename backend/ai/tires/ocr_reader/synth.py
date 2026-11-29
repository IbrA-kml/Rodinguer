"""Synthetic sidewall text strips for training the CRNN recognizer.

Imitates an unwrapped sidewall strip: dark rubber, letters embossed (same
colour as the background, visible only by highlight/shadow), low resolution
(the public photos have ~10 px tall text), blur, noise and slight curvature.
"""

from __future__ import annotations

import glob
import random

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from ..parser.tables import LOAD_INDEX_KG

SPEEDS = "HVWYTSRQ"
WIDTHS = [155, 165, 175, 185, 195, 205, 215, 225, 235, 245, 255, 265, 275, 285, 295, 305, 315]
ASPECTS = [30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80]
RIMS = list(range(13, 23))
PLANT = "ABCDEFHJKLMNPTUVWXY0123456789"

FONT_GLOBS = [
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Black.ttf",
    "/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf",
    "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf",
    "/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf",
    "/System/Library/Fonts/Supplemental/Futura.ttc",
    "/System/Library/Fonts/Supplemental/Verdana Bold.ttf",
    "/System/Library/Fonts/Supplemental/Tahoma Bold.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/usr/share/fonts/**/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/**/LiberationSans-Bold.ttf",
    "/usr/share/fonts/**/*Bold*.ttf",
]


def available_fonts() -> list[str]:
    found: list[str] = []
    for pat in FONT_GLOBS:
        found += glob.glob(pat, recursive=True)
    return sorted(set(found))[:20]


def random_size_text(rng: random.Random) -> str:
    w, a, r = rng.choice(WIDTHS), rng.choice(ASPECTS), rng.choice(RIMS)
    cons = "ZR" if rng.random() < 0.1 else "R"
    sp = rng.choice([" ", " ", ""])
    s = f"{w}/{a}{sp}{cons}{rng.choice([' ', ''])}{r}"
    roll = rng.random()
    li = rng.choice([k for k in LOAD_INDEX_KG if 75 <= k <= 115])
    if roll < 0.6:
        s += f" {li}{rng.choice(SPEEDS)}"
    elif roll < 0.8:
        s += f" {rng.choice(SPEEDS)}"  # load index printed elsewhere / occluded
    if rng.random() < 0.1:
        s += " XL"
    return s


def random_dot_text(rng: random.Random) -> str:
    def blk(n):
        return "".join(rng.choice(PLANT) for _ in range(n))
    date = f"{rng.randint(1, 52):02d}{rng.randint(15, 26):02d}"
    parts = ["DOT", blk(2) + blk(2), blk(3), date]
    if rng.random() < 0.3:
        parts = parts[2:]  # only the second half is legible
    elif rng.random() < 0.3:
        parts = ["DOT", blk(2), blk(2), blk(rng.choice([3, 4])), date]
    return " ".join(parts)


def random_text(rng: random.Random) -> str:
    return random_size_text(rng) if rng.random() < 0.6 else random_dot_text(rng)


def render(text: str, rng: random.Random, fonts: list[str], out_h: int = 32) -> np.ndarray:
    """Returns a grayscale uint8 strip of height ``out_h``."""
    size = rng.randint(28, 44)
    font = ImageFont.truetype(rng.choice(fonts), size) if fonts else ImageFont.load_default()
    pad_x, pad_y = rng.randint(4, 30), rng.randint(6, 18)
    bbox = font.getbbox(text)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    W, H = tw + 2 * pad_x, th + 2 * pad_y
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).text((pad_x - bbox[0], pad_y - bbox[1]), text, font=font, fill=255)
    m = np.asarray(mask, np.float32) / 255.0

    base = rng.uniform(35, 110)
    rubber = np.full((H, W), base, np.float32)
    rubber += cv2.GaussianBlur(np.random.normal(0, rng.uniform(4, 14), (H, W)).astype(np.float32), (0, 0), 1.2)
    gx = np.linspace(-1, 1, W)[None, :] * rng.uniform(-25, 25)
    rubber += gx + np.linspace(-1, 1, H)[:, None] * rng.uniform(-15, 15)

    # emboss: light from a random direction, letters raised
    d = rng.uniform(1.0, 2.5)
    ang = rng.uniform(0, 2 * np.pi)
    dx, dy = d * np.cos(ang), d * np.sin(ang)
    M = np.float32([[1, 0, dx], [0, 1, dy]])
    shifted = cv2.warpAffine(m, M, (W, H))
    relief = (m - shifted) * rng.uniform(30, 80)
    face = m * rng.uniform(-20, 25)  # letter face slightly lighter/darker
    img = rubber + relief + face

    # slight arc (residual curvature after unwrapping)
    k = rng.uniform(-0.02, 0.02) * H
    xs = np.linspace(-1, 1, W)
    map_y = (np.arange(H)[:, None] + k * (xs[None, :] ** 2)).astype(np.float32)
    map_x = np.tile(np.arange(W, dtype=np.float32), (H, 1))
    img = cv2.remap(img, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

    # low resolution: text ends up ~8-16 px tall, then back up like the pipeline does
    small_h = rng.randint(10, 22)
    small_w = max(8, int(W * small_h / H))
    img = cv2.resize(np.clip(img, 0, 255), (small_w, small_h), interpolation=cv2.INTER_AREA)
    if rng.random() < 0.5:
        img = img + np.random.normal(0, rng.uniform(2, 8), img.shape)
    img = np.clip(img, 0, 255).astype(np.uint8)
    if rng.random() < 0.5:
        ok, enc = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, rng.randint(40, 90)])
        img = cv2.imdecode(enc, cv2.IMREAD_GRAYSCALE)
    out_w = max(8, int(img.shape[1] * out_h / img.shape[0]))
    img = cv2.resize(img, (out_w, out_h), interpolation=cv2.INTER_CUBIC)
    if rng.random() < 0.3:
        img = cv2.GaussianBlur(img, (0, 0), rng.uniform(0.5, 1.2))
    return img
