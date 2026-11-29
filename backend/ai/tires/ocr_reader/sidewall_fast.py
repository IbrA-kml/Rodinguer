"""Fast sidewall reader: RapidOCR (PP-OCR in ONNX) + grammar decoding.

Why: PaddleOCR mobile on Paddle was slow and misread; turning the whole photo 24 times
cost ~6 s. Here the detector runs once (or a few times), each text line is cropped
already straightened by its own rotated box, and the recognizer reads each crop both
ways up. The size and DOT are then decoded with the tyre grammar, so impossible values
("391V", "125/40 R18", week 61) never come out.

    from ai.tires.ocr_reader.sidewall_fast import SidewallReader
    r = SidewallReader()
    r.read(cv2.imread("foto.jpg"))  # {'size': '205/55R16', 'service': '91V', 'dot': '3423', ...}
"""

from __future__ import annotations

import os
import re
import time
from collections import Counter
from datetime import date

import cv2
import numpy as np

# --- grammar --------------------------------------------------------------------------

_FIX = str.maketrans({"O": "0", "o": "0", "Q": "0", "I": "1", "l": "1", "|": "1", "i": "1",
                      "S": "5", "s": "5", "B": "8", "G": "6", "Z": "2", "z": "2", "A": "4"})
SPEEDS = "LMNPQRSTUHVWY"
_SIZE = re.compile(r"(T)?\s?(\d{3})\s?[/1Il|\\7.,:\-]?\s?(\d{2})\s?(ZR|R|D|B|8)\s?F?\s?(\d{2})")
_SERVICE = re.compile(r"^[\s.,:;\-]{0,3}(\d{2,3})\s?([A-Z])")
_DOT = re.compile(r"(?<!\d)(\d{4})(?!\d)")


def _digits_fix(s: str) -> str:
    """Fix letter/digit confusions only inside runs that are mostly digits."""
    def fix(m):
        tok = m.group(0)
        nd = sum(c.isdigit() for c in tok)
        return tok.translate(_FIX) if nd >= max(2, len(tok) // 2) else tok
    return re.sub(r"[0-9OoQIl|iSsBGZzA/]{3,}", fix, s)


def plausible(width: int, aspect: int, rim: int, prefix: str = "") -> bool:
    if prefix == "T":
        return 105 <= width <= 175 and aspect in range(60, 95, 5) and 14 <= rim <= 21
    if not (135 <= width <= 355 and width % 10 == 5):
        return False
    if not (25 <= aspect <= 85 and aspect % 5 == 0):
        return False
    if not (12 <= rim <= 24):
        return False
    return not ((aspect <= 50 and width < 175) or (rim >= 18 and width < 185) or
                (aspect >= 75 and width > 255) or (rim <= 14 and width > 225))


def _load_ok(li: int, width: int) -> bool:
    lo = 60 + (width - 135) // 8  # rough: wider tyres carry more
    return max(60, lo - 15) <= li <= 125


def parse_size(text: str) -> dict | None:
    t = _digits_fix(text.upper().replace(" ", " "))
    # narrow D (diagonal) tyres are temporary spares: the T is often read as 1/I/7
    # ('1125/70D17-98' on the Mac Mini for T125/70D17 98M), or lost
    t = re.sub(r"(?<![0-9T])[1I7]\s?(1[0-7]\d\s?[/1Il|\\7.,:\-]?\s?\d{2}\s?D\s?\d{2})", r"T\1", t)
    t = re.sub(r"(?<![0-9T])(1[0-3]\d\s?/\s?\d{2}\s?D\s?\d{2})", r"T\1", t)
    for m in _SIZE.finditer(t):
        pre, w, a, c, r = m.group(1) or "", int(m.group(2)), int(m.group(3)), m.group(4), int(m.group(5))
        c = {"B": "D", "8": "R"}.get(c, c)
        if not plausible(w, a, r, pre):
            continue
        out = {"size": f"{pre}{w}/{a}{c}{r}", "width": w}
        tail = t[m.end():]
        sm = _SERVICE.match(tail)
        if sm:
            li, sp = sm.group(1), sm.group(2)
            # the oval around the load index is read as a leading 1/3/0: "391V" -> 91
            cands = [li] + ([li[1:]] if len(li) == 3 else [])
            for c2 in cands:
                if pre == "T" and sp != "M":
                    break  # temporary spares are always speed M ('98T' is a misread)
                if sp in SPEEDS and _load_ok(int(c2), w):
                    out["service"] = f"{int(c2)}{sp}"
                    break
        return out
    return None


def parse_service(text: str, width: int, spare: bool = False) -> str | None:
    t = _digits_fix(text.upper())
    m = re.fullmatch(r"\W*[0-9]?(\d{2,3})\s?([A-Z])\W*", t.replace(" ", ""))
    if not m:
        return None
    li, sp = m.group(1), m.group(2)
    if spare and sp != "M":
        return None
    for c in [li] + ([li[1:]] if len(li) == 3 else []):
        if sp in SPEEDS and _load_ok(int(c), width):
            return f"{int(c)}{sp}"
    return None


def dot_date_ok(code: str, oldest: int = 10) -> bool:
    ww, yy = int(code[:2]), int(code[2:])
    return 1 <= ww <= 53 and oldest <= yy <= date.today().year % 100


def dot_candidates(text: str) -> list[tuple[str, int]]:
    """(WWYY, weight) DOT date candidates in one OCR line.

    The date is the last 4 digits of the DOT code, usually inside an oval that the
    reader turns into parentheses: '(4723)', '0219)'. Strongest after 'DOT', then in
    an oval, then a bare 4-digit line (that one alone never decides).
    """
    t = text.upper()
    out = []
    if "DOT" in t:
        d = parse_dot(t[t.find("DOT"):])
        if d and dot_date_ok(d):
            out.append((d, 3))
    # end of the DOT code read without 'DOT': plant/size letters then the date ('KA1P2822')
    m2 = re.fullmatch(r"\W*([A-Z0-9]{3,5})(\d{4})\W*", t.replace(" ", ""))
    if m2 and re.search(r"[A-Z]", m2.group(1)) and dot_date_ok(m2.group(2)):
        out.append((m2.group(2), 2))
    m = re.fullmatch(r"\W*([0-9OIlSZB]{4,5})(\W*)", t.replace(" ", ""))
    if m:
        code = m.group(1).translate(_FIX)
        if len(code) == 5 and code[0] not in "10":
            return out  # 5 digits: only the oval read as a leading 1/0 ('14723'); '25118' is size
        code = code[-4:]
        if code.isdigit() and dot_date_ok(code):
            oval = "(" in t or ")" in t
            out.append((code, 2 if oval else 1))
    return out


def drop_size_echo(dots: dict, size: str | None, strong: set | None = None) -> dict:
    """Bare dates whose year is the rim are pieces of the size ('5R16' read '5116'/'1516'):
    dropped unless read right after 'DOT' (in `strong`)."""
    m = re.search(r"\d{2}(?:ZR|R|D)(\d{2})", size or "")
    if not m:
        return dots
    return {d: w for d, w in dots.items() if d[2:] != m.group(1) or d in (strong or set())}


def parse_dot(text: str) -> str | None:
    """DOT date: 4 digits WWYY, week 01-53, year not in the future (and not before 2000)."""
    t = _digits_fix(text.upper())
    yy_now = date.today().year % 100
    best = None
    for m in _DOT.finditer(t):
        ww, yy = int(m.group(1)[:2]), int(m.group(1)[2:])
        if 1 <= ww <= 53 and 0 <= yy <= yy_now:
            # prefer the one that follows "DOT" or ends the string (the date ends the code)
            if "DOT" in t[:m.start()] or m.end() >= len(t.rstrip()) - 1:
                return m.group(1)
            best = best or m.group(1)
    return best


# --- reader ---------------------------------------------------------------------------

def _crop(img: np.ndarray, box) -> np.ndarray:
    """Warp a detected (rotated) text box to a horizontal strip."""
    pts = np.asarray(box, np.float32).reshape(4, 2)
    w = int(max(np.linalg.norm(pts[0] - pts[1]), np.linalg.norm(pts[2] - pts[3])))
    h = int(max(np.linalg.norm(pts[0] - pts[3]), np.linalg.norm(pts[1] - pts[2])))
    if w < 4 or h < 4:
        return None
    dst = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    crop = cv2.warpPerspective(img, cv2.getPerspectiveTransform(pts, dst), (w, h),
                               borderMode=cv2.BORDER_REPLICATE, flags=cv2.INTER_CUBIC)
    if h > 1.5 * w:  # vertical text
        crop = np.rot90(crop)
    return np.ascontiguousarray(crop)


def _cross_check(small, strong):
    """One line read by both recognizers -> the read to keep, or an empty one.

    Each checks the other (eval_photos 2026-11-29): medium read the Falken spare size that
    small could not, but also misread sizes small had right (R16 -> R15, 55 -> 85) and
    invented DOT dates (3325 for 3625). So: two different sizes -> nothing; a size only
    one of them reads -> that one; a DOT date from medium only if small saw it too."""
    ts, tm = small[0], strong[0]
    ps, pm = parse_size(ts), parse_size(tm)
    if ps and pm:
        return strong if ps["size"] == pm["size"] else ("", 0.0, small[2])
    if pm:
        # a size only medium reads: small must have seen most of its digits, in order
        # ('T125/R0D17-98' fits 'T125/70D17-98'; '205/55R1' does not fit '205/55R20')
        ds = [c for c in _digits_fix(ts.upper()) if c.isdigit()]
        dm = iter(c for c in _digits_fix(tm.upper()) if c.isdigit())
        if len(ds) >= 5 and all(c in dm for c in ds):
            return strong
        return small
    if ps:
        return small
    small_dots = {d for d, _ in dot_candidates(ts)}
    if all(d in small_dots for d, _ in dot_candidates(tm)):
        return strong
    return small


class SidewallReader:
    def __init__(self, rec: str = "small", det: str = "small", version: str = "PP-OCRv6",
                 det_side: int = 960, threads: int = 0,
                 strong: str | None = os.environ.get("RODI_STRONG_REC", "medium") or None):
        from rapidocr import ModelType, OCRVersion, RapidOCR
        ver, det_t, rec_t = OCRVersion(version), ModelType(det), ModelType(rec)
        params = {
            "Global.log_level": "error", "Global.text_score": 0.0,
            "Det.ocr_version": ver, "Det.model_type": det_t,
            "Det.limit_side_len": det_side, "Det.limit_type": "max",
            "Det.box_thresh": 0.4, "Det.unclip_ratio": 1.8,
            "Rec.ocr_version": ver, "Rec.model_type": rec_t,
        }
        if threads:
            params["EngineConfig.onnxruntime.intra_op_num_threads"] = threads
        self.engine = RapidOCR(params=params)
        # Field test 2026-11-29 (Falken spare, photos at ~50 cm): the small recognizer read
        # 'T125/R0D17' (the 7 not even in its top 4), PP-OCRv6 medium 'T125/70D17-98'
        # (0.94). Medium is ~6x slower, so it only re-reads the lines with digits.
        # grammar decoding (grammar_ctc) completed digits the reader never saw (05/65R16 -> 205/65R16):
        # off unless RODI_GRAMMAR=1
        self.use_grammar = os.environ.get("RODI_GRAMMAR", "0") == "1"
        self.strong = None
        if strong:
            try:
                sp = {"Global.log_level": "error", "Rec.ocr_version": ver,
                      "Rec.model_type": ModelType(strong)}
                if threads:
                    sp["EngineConfig.onnxruntime.intra_op_num_threads"] = threads
                self.strong = RapidOCR(params=sp)
                self.strong._load_rec_model()
            except Exception as e:  # noqa: BLE001 - model not downloadable here: small only
                import logging
                logging.getLogger(__name__).warning("strong recognizer %s unavailable: %s", strong, e)
                self.strong = None
        self.det_side = det_side
        self.name = f"{version}:{det}-det+{rec}-rec" + (f"+{strong}-reread" if self.strong else "") + f"@{det_side}"

    def _detect(self, img, side=None):
        det = self.engine._load_det_model() if hasattr(self.engine, "_load_det_model") else None
        if det is not None and side:
            det.limit_side_len = side
            if getattr(det, "preprocess_op", None) is not None:
                det.preprocess_op.limit_side_len = side
        out = self.engine(img, use_det=True, use_cls=False, use_rec=False)
        return [] if out.boxes is None else list(out.boxes)

    def _recognize(self, crops, with_probs: bool = False, strong: bool = False):
        """(text, score[, probs]) per crop. probs (T x C softmax, padding cut) feed the
        grammar decoder; the text is the usual greedy CTC decoding."""
        if not crops:
            return []
        import math
        rec = (self.strong if strong and self.strong else self.engine)._load_rec_model()
        chars = rec.postprocess_op.character
        _, H, W0 = rec.rec_image_shape
        order = sorted(range(len(crops)), key=lambda i: crops[i].shape[1] / crops[i].shape[0])
        out: list = [None] * len(crops)
        for b in range(0, len(order), 6):
            ids = order[b:b + 6]
            ratio = max(W0 / H, max(crops[i].shape[1] / crops[i].shape[0] for i in ids))
            batch = np.stack([rec.resize_norm_img(crops[i], ratio) for i in ids]).astype(np.float32)
            preds = rec.session(batch)
            Wp = int(H * ratio)
            for j, i in enumerate(ids):
                pr = preds[j]
                rw = min(Wp, int(math.ceil(H * crops[i].shape[1] / crops[i].shape[0])))
                pr = pr[:max(1, int(math.ceil(pr.shape[0] * rw / Wp)))]
                idx, mx = pr.argmax(1), pr.max(1)
                keep = [t for t in range(len(idx)) if idx[t] != 0 and (t == 0 or idx[t] != idx[t - 1])]
                text = "".join(chars[idx[t]] for t in keep)
                score = float(mx[keep].mean()) if keep else 0.0
                out[i] = (text, score, pr) if with_probs else (text, score)
        return out

    def _grammar(self):
        if getattr(self, "_gdec", None) is None:
            from .grammar_ctc import GrammarDecoder
            self._gdec = GrammarDecoder(self.engine._load_rec_model().postprocess_op.character)
            if self.strong is not None:
                assert list(self.strong._load_rec_model().postprocess_op.character) == list(self._gdec.chars)
        return self._gdec

    def read_texts(self, img: np.ndarray, max_lines: int = 14, side: int | None = None) -> list[tuple[str, float, float]]:
        """(text, score, box_area) for each detected line, read both ways up (best kept)."""
        boxes = self._detect(img, side)
        # longest boxes first: the size is usually the longest line
        boxes.sort(key=lambda b: -cv2.contourArea(np.asarray(b, np.float32)))
        crops, meta = [], []
        for b in boxes[:max_lines]:
            c = _crop(img, b)
            if c is None:
                continue
            area = cv2.contourArea(np.asarray(b, np.float32))
            crops += [c, np.ascontiguousarray(np.rot90(c, 2))]
            meta.append(area)
        res = self._recognize(crops, with_probs=True)
        small_res = list(res)
        if self.strong is not None:
            # re-read with the strong recognizer the lines that may be the size or the DOT
            def numeric(t):
                return sum(ch.isdigit() for ch in t) >= 3 or "/" in t or "DOT" in t.upper()
            pick = [i for i in range(len(meta)) if any(numeric(r[0]) for r in res[2 * i:2 * i + 2])][:6]
            if pick:
                again = self._recognize([crops[2 * i + k] for i in pick for k in (0, 1)],
                                        with_probs=True, strong=True)
                for n, i in enumerate(pick):
                    for k in (0, 1):
                        res[2 * i + k] = _cross_check(res[2 * i + k], again[2 * n + k])
        texts = []
        for i, area in enumerate(meta):
            pair = res[2 * i: 2 * i + 2]
            if not pair:
                continue
            texts += [(t, float(sc), area) for t, sc, _ in pair if t]
            # lines that look like a size: decode the most likely *valid* size from the
            # character probabilities ('T125/R0DI7' greedy -> T125/70D17), added as one
            # more line so the same voting sees it
            for t, sc, pr in small_res[2 * i: 2 * i + 2]:  # grammar validated on small only
                if self.use_grammar and sum(ch.isdigit() for ch in t) >= 4 and len(t) >= 6:
                    g = self._grammar().decode_size(pr)
                    if g:
                        texts.append((g["size"] + (" " + g["service_raw"] if "service_raw" in g else ""),
                                       g["p_mean"], area))
        return texts

    def read(self, img: np.ndarray, budget_s: float = 2.0) -> dict:
        t0 = time.perf_counter()
        votes, svc_votes, dot_votes, raw = Counter(), Counter(), Counter(), []
        h, w = img.shape[:2]
        # pass 0: the photo as it is; pass 1: turned 90 deg (helps the detector with
        # vertical/strongly curved text). Stop as soon as a size is found.
        passes = [(None, self.det_side)]
        if max(h, w) > 1.6 * self.det_side:  # big photo: small text vanishes at det_side
            passes.append((None, int(self.det_side * 1.7)))
        passes.append((cv2.ROTATE_90_CLOCKWISE, self.det_side))
        for rot, side in passes:
            im = img if rot is None else cv2.rotate(img, rot)
            texts = self.read_texts(im, side=side)
            raw += [t for t, _, _ in texts]
            strings = [t for t, s, _ in texts if s >= 0.3]
            # also try neighbours joined: the size and "91V" often come as two lines
            for s in strings:  # size from one line; joins only add the load/speed
                p = parse_size(s)
                if p:
                    votes[p["size"]] += 1
                    if "service" in p:
                        svc_votes[p["service"]] += 1
                    for b in strings[:6]:
                        if b is not s:
                            pj = parse_size(s + " " + b)
                            if pj and pj["size"] == p["size"] and "service" in pj and "service" not in p:
                                svc_votes[pj["service"]] += 1
            for s in strings:
                for d, wgt in dot_candidates(s):
                    dot_votes[d] += wgt
            if votes or max(dot_votes.values(), default=0) >= 3 or time.perf_counter() - t0 > budget_s:
                break
        out = {"size": None, "service": None, "dot": None, "raw": raw}
        if votes:
            out["size"] = votes.most_common(1)[0][0]
            width = int(re.search(r"(\d{3})/", out["size"]).group(1))
            if not svc_votes:
                for s in raw:
                    sv = parse_service(s, width, out["size"].startswith("T"))
                    if sv:
                        svc_votes[sv] += 1
            if svc_votes:
                out["service"] = svc_votes.most_common(1)[0][0]
        dot_votes = Counter(drop_size_echo(dot_votes, out["size"]))
        if dot_votes and dot_votes.most_common(1)[0][1] >= 2:
            out["dot"] = dot_votes.most_common(1)[0][0]
        out["ms"] = round((time.perf_counter() - t0) * 1000)
        return out

    def read_dot(self, img: np.ndarray, budget_s: float = 3.0) -> dict:
        """DOT date from a close-up of the DOT oval: every pass is read (no early stop on the
        size) until a date is backed by 'DOT' or the oval (weight >= 3). Weight 2 (oval, or the
        same bare date in two reads) is accepted; one bare 4-digit read alone never is."""
        t0 = time.perf_counter()
        votes, raw = Counter(), []
        h, w = img.shape[:2]
        passes = [(None, self.det_side)]
        if max(h, w) > 1.6 * self.det_side:
            passes.append((None, int(self.det_side * 1.7)))
        passes.append((cv2.ROTATE_90_CLOCKWISE, self.det_side))
        for rot, side in passes:
            im = img if rot is None else cv2.rotate(img, rot)
            texts = self.read_texts(im, side=side)
            raw += [t for t, _, _ in texts]
            for t, sc, _ in texts:
                if sc >= 0.3:
                    for d, wgt in dot_candidates(t):
                        votes[d] += wgt
            if max(votes.values(), default=0) >= 3 or time.perf_counter() - t0 > budget_s:
                break
        ranked = votes.most_common()
        ok = bool(ranked) and ranked[0][1] >= 2 and (len(ranked) == 1 or ranked[0][1] > ranked[1][1])
        return {"dot": ranked[0][0] if ok else None, "candidates": ranked[:4], "raw": raw,
                "ms": round((time.perf_counter() - t0) * 1000)}

    def read_all(self, img: np.ndarray, budget_s: float = 2.5) -> dict:
        """Everything one photo of a burst gives, unvoted: the sizes it read, the load/speed,
        the DOT date candidates with their weight, and the raw lines (for the brand).
        Unlike read(), it does not stop at the size: the DOT may be in the same photo."""
        t0 = time.perf_counter()
        sizes, svcs, dots, raw, strong = Counter(), Counter(), Counter(), [], set()
        h, w = img.shape[:2]
        passes = [(None, self.det_side)]
        if max(h, w) > 1.6 * self.det_side:
            passes.append((None, int(self.det_side * 1.7)))
        passes.append((cv2.ROTATE_90_CLOCKWISE, self.det_side))
        for rot, side in passes:
            im = img if rot is None else cv2.rotate(img, rot)
            texts = self.read_texts(im, side=side)
            raw += [t for t, _, _ in texts]
            strings = [t for t, sc, _ in texts if sc >= 0.3]
            # the size must come from one line; joining lines only adds the load/speed
            # ('205/55R' + '20...' joined made a 205/55R20 no line had)
            for t in strings:
                p = parse_size(t)
                if p:
                    sizes[p["size"]] += 1
                    if "service" in p:
                        svcs[p["service"]] += 1
                    for b in strings[:6]:
                        if b is not t:
                            pj = parse_size(t + " " + b)
                            if pj and pj["size"] == p["size"] and "service" in pj and "service" not in p:
                                svcs[pj["service"]] += 1
            for t in strings:
                for d, wgt in dot_candidates(t):
                    dots[d] += wgt
                    if wgt >= 3:
                        strong.add(d)
            if (sizes and max(dots.values(), default=0) >= 3) or time.perf_counter() - t0 > budget_s:
                break
        size = sizes.most_common(1)[0][0] if sizes else None
        if size and not svcs:
            width = int(re.search(r"(\d{3})/", size).group(1))
            for t in raw:
                sv = parse_service(t, width, size.startswith("T"))
                if sv:
                    svcs[sv] += 1
        return {"size": size, "service": svcs.most_common(1)[0][0] if svcs else None,
                "dots": dict(dots), "dot_strong": sorted(strong), "raw": raw, "ms": round((time.perf_counter() - t0) * 1000)}


class FastLineReader:
    """PaddleReader-compatible facade (``read`` -> lines with .text/.score/.polygon) so the
    demo's video scan keeps working with the fast reader."""

    def __init__(self, reader: SidewallReader):
        self.r = reader
        self.version = f"rapidocr:{reader.name}"

    def read(self, img: np.ndarray, min_score: float = 0.3):
        from .paddle_reader import OcrLine
        return [OcrLine(t, s) for t, s, _ in self.r.read_texts(img, side=self.r.det_side)
                if s >= min_score and t.strip()]

    def recognize_line(self, img: np.ndarray):
        from .paddle_reader import OcrLine
        res = self.r._recognize([np.ascontiguousarray(img), np.ascontiguousarray(np.rot90(img, 2))])
        t, s = max(res, key=lambda x: x[1]) if res else ("", 0.0)
        return OcrLine(t, float(s))
