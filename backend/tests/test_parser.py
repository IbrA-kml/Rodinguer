from datetime import date

import pytest

from ai.tires.parser.tire_code import match_brand, parse_dot, parse_tire_text

TODAY = date(2026, 11, 28)


@pytest.mark.parametrize(
    "text, width, aspect, cons, rim, li, sr",
    [
        ("205/55 R16 91V", 205, 55, "R", 16.0, 91, "V"),
        ("205/55R16 91V", 205, 55, "R", 16.0, 91, "V"),
        ("205 / 55 R 16 91 V", 205, 55, "R", 16.0, 91, "V"),
        ("P215/65R15 95H", 215, 65, "R", 15.0, 95, "H"),
        ("225/45ZR17 94W XL", 225, 45, "ZR", 17.0, 94, "W"),
        ("245/40 R18 (97Y)", 245, 40, "R", 18.0, 97, "Y"),
        ("235/35 ZR19 (91Y)", 235, 35, "ZR", 19.0, 91, "Y"),
        ("195/65r15 91t", 195, 65, "R", 15.0, 91, "T"),
        ("MICHELIN PRIMACY 4 205/55 R16 91V TUBELESS", 205, 55, "R", 16.0, 91, "V"),
    ],
)
def test_metric_sizes(text, width, aspect, cons, rim, li, sr):
    p = parse_tire_text(text, today=TODAY)
    assert p.size_format == "metric"
    assert (p.width_mm, p.aspect_ratio, p.construction, p.rim_inches) == (width, aspect, cons, rim)
    assert (p.load_index, p.speed_rating) == (li, sr)
    assert p.confidence > 0.5


def test_light_truck_dual_load():
    p = parse_tire_text("LT245/75R16 120/116S", today=TODAY)
    assert p.tire_class == "light_truck"
    assert (p.load_index, p.load_index_dual, p.speed_rating) == (120, 116, "S")
    assert p.load_kg == 1400


def test_commercial_suffix():
    p = parse_tire_text("195/70 R15C 104/102R", today=TODAY)
    assert p.commercial is True
    assert p.rim_inches == 15.0
    assert (p.load_index, p.load_index_dual) == (104, 102)


def test_runflat_construction():
    p = parse_tire_text("205/55 RF16 91V", today=TODAY)
    assert p.run_flat_construction
    assert "run_flat" in p.flags
    assert p.rim_inches == 16.0


def test_half_inch_rim():
    p = parse_tire_text("LT215/85R16.5 115Q", today=TODAY)
    assert p.rim_inches == 16.5


def test_no_aspect():
    p = parse_tire_text("185R14C 102/100Q", today=TODAY)
    assert p.size_format == "metric_no_aspect"
    assert p.width_mm == 185 and p.aspect_ratio is None and p.rim_inches == 14.0
    assert p.load_index == 102


def test_flotation():
    p = parse_tire_text("31x10.50R15 LT 109Q", today=TODAY)
    assert p.size_format == "flotation"
    assert p.overall_diameter_inches == 31.0
    assert p.width_inches == 10.5
    assert p.rim_inches == 15.0
    assert p.load_index == 109 and p.speed_rating == "Q"


def test_ocr_confusions_in_numbers():
    # O->0, I->1, S->5 inside numeric fields
    p = parse_tire_text("2O5/55 RI6 9IV", today=TODAY)
    assert (p.width_mm, p.aspect_ratio, p.rim_inches) == (205, 55, 16.0)
    assert (p.load_index, p.speed_rating) == (91, "V")


def test_service_split_from_size():
    p = parse_tire_text("205/55R16\nMICHELIN\n91V", today=TODAY)
    assert p.load_index == 91 and p.speed_rating == "V"
    assert any("apart" in w for w in p.warnings)


def test_speed_and_load_tables():
    p = parse_tire_text("205/55 R16 91V", today=TODAY)
    assert p.speed_kmh == 240
    assert p.load_kg == 615


def test_flags():
    p = parse_tire_text("225/45R17 94W XL M+S 3PMSF RFT", today=TODAY)
    assert {"extra_load", "mud_and_snow", "three_peak_mountain_snowflake", "run_flat"} <= set(p.flags)


@pytest.mark.parametrize("text", ["", "hello world", "MICHELIN", "DOT XJ4L 0AH 2319"])
def test_no_size_returns_none(text):
    p = parse_tire_text(text, today=TODAY)
    assert p.width_mm is None and p.rim_inches is None
    assert p.confidence == 0.0
    assert "no valid tire size found" in p.warnings


def test_implausible_values_are_flagged():
    p = parse_tire_text("999/55 R16 91V", today=TODAY)
    assert any("width" in w for w in p.warnings)
    assert p.confidence < 0.6
    p = parse_tire_text("205/57 R16", today=TODAY)
    assert any("aspect" in w for w in p.warnings)


def test_invalid_speed_not_invented():
    p = parse_tire_text("205/55 R16 91X", today=TODAY)
    assert p.speed_rating is None and p.load_index is None


def test_dot_full():
    d = parse_dot("DOT XJ 4L 0AH 2319", today=TODAY)
    assert d.plant_code == "XJ"
    assert d.size_code == "4L"
    assert d.option_code == "0AH"
    assert (d.week, d.year) == (23, 2019)
    assert 7.0 < d.age_years < 8.0


def test_dot_compact():
    d = parse_dot("DOT EX2C 4120", today=TODAY)
    assert (d.week, d.year) == (41, 2020)


def test_dot_invalid_week():
    d = parse_dot("DOT XJ4L 0AH 6719", today=TODAY)
    assert d is not None and d.week is None


def test_dot_future_rejected():
    d = parse_dot("DOT XJ4L 0AH 0130", today=TODAY)
    assert d.year is None


def test_brand_exact_and_fuzzy():
    assert match_brand("MICHELIN PRIMACY") == "Michelin"
    assert match_brand("good year eagle") == "Goodyear"
    assert match_brand("BRIDGESTQNE") == "Bridgestone"  # one OCR error
    assert match_brand("205/55 R16") is None


def test_full_sidewall():
    text = "CONTINENTAL ContiPremiumContact 5 205/55 R16 91V DOT A3 HL 1222 TUBELESS"
    p = parse_tire_text(text, model_text="ContiPremiumContact 5", today=TODAY)
    assert p.brand == "Continental"
    assert p.model == "Contipremiumcontact 5"
    assert p.dot.week == 12 and p.dot.year == 2022
    assert "tubeless" in p.flags


def test_partial_size_without_width():
    p = parse_tire_text("140R18 92Y", today=TODAY)
    assert p.width_mm is None and not p.has_size
    assert (p.aspect_ratio, p.rim_inches, p.load_index, p.speed_rating) == (40, 18.0, 92, "Y")
    assert p.size_format == "partial" and p.confidence == 0.0
    assert any("partial" in w for w in p.warnings)
