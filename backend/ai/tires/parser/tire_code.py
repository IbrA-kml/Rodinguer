"""Deterministic parser for tire sidewall inscriptions (Level 1).

Input is free text (typed by a person or produced by OCR). Output is a
``ParsedTireCode`` with every attribute that could be validated, plus warnings.
Nothing is invented: a field that cannot be read is ``None``.

Supported formats
-----------------
* Metric (ETRTO/P-metric/LT-metric): ``205/55 R16 91V``, ``P215/65R15 95H``,
  ``225/45ZR17 94W XL``, ``LT245/75R16 120/116S``, ``195/70 R15C 104/102R``,
  ``245/40 R18 (97Y)``, ``205/55 RF16 91V`` (run-flat construction letter).
* Metric without aspect ratio (implicit 80/82): ``185R14C 102/100Q``.
* Flotation (inches): ``31x10.50R15 LT 109Q``.
* DOT / TIN: ``DOT XJ 4L 0AH 2319`` -> week 23 of 2019.
"""

from __future__ import annotations

import difflib
import re
from dataclasses import asdict, dataclass, field
from datetime import date

from .tables import (
    CONSTRUCTION_NAMES,
    KNOWN_BRANDS,
    KNOWN_FLAGS,
    LOAD_INDEX_KG,
    SIZE_PREFIXES,
    SPEED_RATING_KMH,
    VALID_RIM_INCHES,
)


@dataclass
class DotCode:
    raw: str
    plant_code: str | None = None
    size_code: str | None = None
    option_code: str | None = None
    date_code: str | None = None
    week: int | None = None
    year: int | None = None
    age_years: float | None = None


@dataclass
class ParsedTireCode:
    raw_text: str
    normalized_text: str
    size_text: str | None = None
    size_format: str | None = None  # metric | metric_no_aspect | flotation
    tire_class: str | None = None  # passenger | light_truck | ...
    width_mm: int | None = None
    width_inches: float | None = None  # flotation sizes only
    overall_diameter_inches: float | None = None  # flotation sizes only
    aspect_ratio: int | None = None
    construction: str | None = None  # R, ZR, D, B
    construction_name: str | None = None
    run_flat_construction: bool = False
    rim_inches: float | None = None
    commercial: bool = False  # "C" suffix
    load_index: int | None = None
    load_index_dual: int | None = None
    load_kg: int | None = None
    speed_rating: str | None = None
    speed_kmh: int | None = None
    brand: str | None = None
    model: str | None = None
    dot: DotCode | None = None
    flags: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    confidence: float = 0.0

    @property
    def has_size(self) -> bool:
        return self.rim_inches is not None and (
            self.width_mm is not None or self.width_inches is not None
        )

    def to_dict(self) -> dict:
        return asdict(self)


# --------------------------------------------------------------------------
# Normalization
# --------------------------------------------------------------------------

# Characters OCR commonly confuses with digits. Applied ONLY inside tokens that
# are expected to be numeric (see _numeric()).
_DIGIT_CONFUSIONS = str.maketrans({
    "O": "0", "Q": "0", "D": "0", "U": "0",
    "I": "1", "L": "1", "|": "1", "!": "1", "J": "1", "T": "1",
    "Z": "2", "S": "5", "B": "8", "G": "6", "A": "4",
})

# Character class for something that can be read as a digit by OCR.
_D = r"[0-9OQDUILJ|!ZSBGA]"


def _numeric(token: str) -> str:
    return token.upper().translate(_DIGIT_CONFUSIONS)


def normalize_text(text: str) -> str:
    t = text.upper()
    t = t.replace("⁄", "/").replace("\\", "/").replace("∕", "/")
    t = re.sub(r"[–—_]", "-", t)
    t = re.sub(r"[^\w/\.\-\+\(\)&\s]", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


# --------------------------------------------------------------------------
# Size
# --------------------------------------------------------------------------

_METRIC_RE = re.compile(
    rf"""
    (?<![A-Z0-9])
    (?P<prefix>LT|ST|P|T)?\s?
    (?P<width>{_D}{{3}})\s?[/7]\s?(?P<aspect>{_D}{{2}})
    \s?(?P<cons>ZR|R|D|B|-)\s?(?P<rf>F)?\s?
    (?P<rim>{_D}{{2}}(?:[\.,]5)?)
    (?P<c>C)?
    (?:\s?(?P<lt>LT))?
    (?:\s?(?P<service>\(?{_D}{{2,3}}(?:/{_D}{{2,3}})?\s?(?:\(Y\)|[A-Z])\)?))?
    """,
    re.VERBOSE,
)

_NO_ASPECT_RE = re.compile(
    rf"""
    (?<![A-Z0-9/])
    (?P<width>1[2-9]5|2[0-9]5)\s?(?P<cons>R)\s?(?P<rim>1[0-9])(?P<c>C)?
    (?:\s?(?P<service>{_D}{{2,3}}(?:/{_D}{{2,3}})?\s?[A-Z]))?
    """,
    re.VERBOSE,
)

_FLOTATION_RE = re.compile(
    r"""
    (?<![0-9])
    (?P<diam>[2-4][0-9](?:\.5)?)\s?[X×]\s?(?P<width>[0-9]{1,2}(?:\.[0-9]{1,2})?)
    \s?(?P<cons>R|D|-)\s?(?P<rim>1[0-9]|2[0-6])(?:\.5)?
    (?:\s?(?P<lt>LT))?
    (?:\s?(?P<service>[0-9]{2,3}(?:/[0-9]{2,3})?\s?[A-Z]))?
    """,
    re.VERBOSE,
)

# Partial size: width cut off (e.g. close-up photo): "40R18 92Y" -> aspect, rim, service.
_PARTIAL_RE = re.compile(
    rf"(?<![0-9/])(?P<aspect>[2-9][05])\s?(?P<cons>ZR|R)\s?(?P<rim>1[2-9]|2[0-4])(?![0-9])"
    rf"(?:\s?(?P<service>{_D}{{2,3}}(?:/{_D}{{2,3}})?\s?(?:\(Y\)|[A-Z])))?"
)

_SERVICE_RE = re.compile(
    rf"\(?(?P<li>{_D}{{2,3}})(?:/(?P<li2>{_D}{{2,3}}))?\s?(?P<sr>\(Y\)|[A-Z])\)?"
)


def _parse_service(service: str, out: ParsedTireCode) -> None:
    m = _SERVICE_RE.fullmatch(service.strip())
    if not m:
        return
    sr = m.group("sr")
    li = int(_numeric(m.group("li")))
    li2 = int(_numeric(m.group("li2"))) if m.group("li2") else None
    if sr not in SPEED_RATING_KMH:
        out.warnings.append(f"unknown speed rating '{sr}' ignored")
        return
    if li not in LOAD_INDEX_KG:
        out.warnings.append(f"load index {li} outside table, ignored")
        return
    out.load_index = li
    out.load_kg = LOAD_INDEX_KG[li]
    if li2 is not None:
        if li2 in LOAD_INDEX_KG and li2 <= li:
            out.load_index_dual = li2
        else:
            out.warnings.append(f"dual load index {li2} not valid")
    out.speed_rating = sr
    out.speed_kmh = SPEED_RATING_KMH[sr]


def _validate_metric(out: ParsedTireCode) -> float:
    """Returns a plausibility score in [0, 1] and appends warnings."""
    score = 1.0
    w, a, r = out.width_mm, out.aspect_ratio, out.rim_inches
    if w is not None:
        if not 105 <= w <= 395:
            out.warnings.append(f"width {w} mm outside 105-395")
            score -= 0.7
        elif w % 10 != 5:
            out.warnings.append(f"width {w} mm does not end in 5 (unusual)")
            score -= 0.15
    if a is not None:
        if not 20 <= a <= 95:
            out.warnings.append(f"aspect ratio {a} outside 20-95")
            score -= 0.7
        elif a % 5 != 0 and a != 82:
            out.warnings.append(f"aspect ratio {a} not multiple of 5 (unusual)")
            score -= 0.15
    if r is not None and r not in VALID_RIM_INCHES:
        out.warnings.append(f"rim {r} in not a standard diameter")
        score -= 0.5
    return max(score, 0.0)


def _parse_size(text: str, out: ParsedTireCode) -> bool:
    candidates: list[tuple[float, ParsedTireCode]] = []

    for m in _METRIC_RE.finditer(text):
        c = ParsedTireCode(raw_text=out.raw_text, normalized_text=text)
        c.size_text = m.group(0).strip()
        c.size_format = "metric"
        prefix = m.group("prefix")
        if prefix:
            c.tire_class = SIZE_PREFIXES[prefix]
        c.width_mm = int(_numeric(m.group("width")))
        c.aspect_ratio = int(_numeric(m.group("aspect")))
        cons = m.group("cons")
        c.construction = cons if cons != "-" else "D"
        c.construction_name = CONSTRUCTION_NAMES[cons]
        c.run_flat_construction = bool(m.group("rf"))
        c.rim_inches = float(_numeric(m.group("rim")).replace(",", "."))
        c.commercial = bool(m.group("c"))
        if m.group("lt"):
            c.tire_class = "light_truck"
        if m.group("service"):
            _parse_service(m.group("service"), c)
        score = _validate_metric(c)
        # Prefer candidates that were read without digit substitutions.
        if re.search(r"[A-Z]", m.group("width") + m.group("aspect")):
            score -= 0.1
        if c.load_index is not None:
            score += 0.1
        candidates.append((score, c))

    for m in _NO_ASPECT_RE.finditer(text):
        c = ParsedTireCode(raw_text=out.raw_text, normalized_text=text)
        c.size_text = m.group(0).strip()
        c.size_format = "metric_no_aspect"
        c.width_mm = int(m.group("width"))
        c.construction = "R"
        c.construction_name = "radial"
        c.rim_inches = float(m.group("rim"))
        c.commercial = bool(m.group("c"))
        if m.group("service"):
            _parse_service(m.group("service"), c)
        c.warnings.append("no aspect ratio printed (implicit 80/82 series)")
        candidates.append((_validate_metric(c) - 0.2, c))

    for m in _FLOTATION_RE.finditer(text):
        c = ParsedTireCode(raw_text=out.raw_text, normalized_text=text)
        c.size_text = m.group(0).strip()
        c.size_format = "flotation"
        c.overall_diameter_inches = float(m.group("diam"))
        c.width_inches = float(m.group("width"))
        c.width_mm = round(c.width_inches * 25.4)
        c.construction = m.group("cons") if m.group("cons") != "-" else "D"
        c.construction_name = CONSTRUCTION_NAMES[m.group("cons")]
        c.rim_inches = float(m.group("rim"))
        if m.group("lt"):
            c.tire_class = "light_truck"
        if m.group("service"):
            _parse_service(m.group("service"), c)
        candidates.append((0.9 + (0.1 if c.load_index else 0), c))

    if not candidates:
        m = _PARTIAL_RE.search(text)
        if m:
            out.size_text = m.group(0).strip()
            out.size_format = "partial"
            out.aspect_ratio = int(m.group("aspect"))
            out.construction = m.group("cons")
            out.construction_name = CONSTRUCTION_NAMES[m.group("cons")]
            out.rim_inches = float(m.group("rim"))
            if m.group("service"):
                _parse_service(m.group("service"), out)
            out.warnings.append("partial size: width not read")
        return False

    score, best = max(candidates, key=lambda sc: sc[0])
    for name in (
        "size_text", "size_format", "tire_class", "width_mm", "width_inches",
        "overall_diameter_inches", "aspect_ratio", "construction",
        "construction_name", "run_flat_construction", "rim_inches",
        "commercial", "load_index", "load_index_dual", "load_kg",
        "speed_rating", "speed_kmh",
    ):
        setattr(out, name, getattr(best, name))
    out.warnings.extend(best.warnings)
    out.confidence = max(0.0, min(1.0, score))

    if out.construction == "ZR" and out.speed_rating is None:
        out.speed_kmh = 240  # ZR without service description: > 240 km/h
        out.warnings.append("ZR without service description: speed > 240 km/h")
    if len({round(s, 3) for s, _ in candidates}) < len(candidates) and len(candidates) > 1:
        sizes = {c.size_text for _, c in candidates}
        if len(sizes) > 1:
            out.warnings.append(f"multiple size candidates found: {sorted(sizes)}")
    return True


# --------------------------------------------------------------------------
# Service description standing alone (e.g. OCR splits size and "91V")
# --------------------------------------------------------------------------

_STANDALONE_SERVICE_RE = re.compile(
    r"(?<![A-Z0-9/])(?P<li>[0-9]{2,3})(?:/(?P<li2>[0-9]{2,3}))?\s?(?P<sr>\(Y\)|[HJKLMNPQRSTUVWY])(?![A-Z0-9])"
)


def _parse_standalone_service(text: str, out: ParsedTireCode) -> None:
    if out.load_index is not None or not out.size_text:
        return
    rest = text.replace(out.size_text, " ")
    for m in _STANDALONE_SERVICE_RE.finditer(rest):
        li = int(m.group("li"))
        if li in LOAD_INDEX_KG and 60 <= li <= 150:
            _parse_service(m.group(0), out)
            if out.load_index is not None:
                out.warnings.append("service description found apart from size")
                return


# --------------------------------------------------------------------------
# DOT / TIN
# --------------------------------------------------------------------------

_DOT_RE = re.compile(
    r"\bD\s?[O0]\s?T\b[\s\.:]*(?P<body>(?:[A-Z0-9]{1,4}\s?){1,5}?)\s?(?P<date>[0-9]{4})(?![0-9])"
)
_DATE_ONLY_RE = re.compile(r"(?<![0-9A-Z])(?P<date>[0-5][0-9][0-9]{2})(?![0-9A-Z])")


def _parse_date_code(code: str, today: date) -> tuple[int | None, int | None, str | None]:
    week, yy = int(code[:2]), int(code[2:])
    if not 1 <= week <= 53:
        return None, None, f"DOT week {week:02d} invalid"
    year = 2000 + yy
    if year > today.year or (year == today.year and week > int(today.strftime("%V")) + 1):
        return None, None, f"DOT date {code} is in the future"
    return week, year, None


def parse_dot(text: str, today: date | None = None) -> DotCode | None:
    today = today or date.today()
    norm = normalize_text(text)
    m = _DOT_RE.search(norm)
    if not m:
        return None
    body = m.group("body").split()
    dot = DotCode(raw=m.group(0).strip())
    if body:
        dot.plant_code = body[0][:2] if len(body[0]) >= 2 else body[0]
        joined = "".join(body)
        rest = joined[len(dot.plant_code):]
        if len(rest) >= 2:
            dot.size_code = rest[:2]
            if len(rest) > 2:
                dot.option_code = rest[2:]
    week, year, warn = _parse_date_code(m.group("date"), today)
    dot.date_code = m.group("date")
    dot.week, dot.year = week, year
    if year is not None and week is not None:
        manufactured = date.fromisocalendar(year, min(week, 52), 1)
        dot.age_years = round((today - manufactured).days / 365.25, 1)
    if warn:
        dot.raw += f" [{warn}]"
    return dot


# --------------------------------------------------------------------------
# Brand / flags
# --------------------------------------------------------------------------

_BRAND_LOOKUP: dict[str, str] = {}
for canonical, aliases in KNOWN_BRANDS.items():
    _BRAND_LOOKUP[canonical.upper()] = canonical
    for a in aliases:
        _BRAND_LOOKUP[a.upper()] = canonical


def match_brand(text: str, cutoff: float = 0.84) -> str | None:
    """Exact word match first, then fuzzy match of single tokens (>= 5 chars)."""
    norm = normalize_text(text)
    for key in sorted(_BRAND_LOOKUP, key=len, reverse=True):
        if re.search(rf"(?<![A-Z]){re.escape(key)}(?![A-Z])", norm):
            return _BRAND_LOOKUP[key]
    tokens = [t for t in re.findall(r"[A-Z]{5,}", norm)]
    best, best_r = None, cutoff
    for tok in tokens:
        for key in _BRAND_LOOKUP:
            r = difflib.SequenceMatcher(None, tok, key.replace(" ", "")).ratio()
            if r > best_r:
                best, best_r = _BRAND_LOOKUP[key], r
    return best


def _parse_flags(text: str) -> list[str]:
    found: list[str] = []
    for key, flag in KNOWN_FLAGS.items():
        if re.search(rf"(?<![A-Z0-9]){re.escape(key)}(?![A-Z0-9])", text):
            if flag not in found:
                found.append(flag)
    return found


# --------------------------------------------------------------------------
# Public API
# --------------------------------------------------------------------------


def parse_tire_text(
    text: str,
    *,
    brand_text: str | None = None,
    model_text: str | None = None,
    dot_text: str | None = None,
    today: date | None = None,
) -> ParsedTireCode:
    """Parse free sidewall text.

    ``brand_text``/``model_text``/``dot_text`` are optional texts read from
    regions a detector labelled as such. When given they take precedence over
    searching the whole text.
    """
    norm = normalize_text(text or "")
    out = ParsedTireCode(raw_text=text or "", normalized_text=norm)

    _parse_size(norm, out)
    _parse_standalone_service(norm, out)

    out.flags = _parse_flags(norm)
    if out.run_flat_construction and "run_flat" not in out.flags:
        out.flags.append("run_flat")

    out.dot = parse_dot(dot_text, today) if dot_text else None
    if out.dot is None:
        out.dot = parse_dot(norm, today)

    out.brand = match_brand(brand_text) if brand_text else None
    if out.brand is None:
        out.brand = match_brand(norm)

    if model_text:
        cleaned = normalize_text(model_text)
        if out.brand:
            cleaned = re.sub(re.escape(out.brand.upper()), "", cleaned).strip()
        out.model = cleaned.title() if cleaned else None

    if not out.has_size:
        out.warnings.append("no valid tire size found")
        out.confidence = 0.0
    return out
