import base64
import json
import re
import subprocess
import sys
import zlib
from pathlib import Path

from app.reports.tire_report import (
    evaluate_tread_recommendation,
    generate_tire_report_pdf,
    normalize_tire_analyses,
)
from app.schemas.tire import (
    DepthInterval,
    DotInfo,
    SidewallResult,
    TireAnalysis,
    TreadDepthResult,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]
GRADE_CLI = BACKEND_DIR / "scripts" / "grade_cli.py"


def _extract_pdf_text_streams(pdf_bytes: bytes) -> str:
    """Decode ReportLab ASCII85+Flate streams so rendered PDF text can be asserted."""
    chunks: list[str] = []
    for match in re.finditer(rb"stream\r?\n(.*?)endstream", pdf_bytes, flags=re.S):
        raw = match.group(1).strip()
        if raw.endswith(b"~>"):
            raw = raw[:-2]
        data = raw
        try:
            data = base64.a85decode(raw)
        except ValueError:
            pass
        try:
            decoded = zlib.decompress(data).decode("cp1252", errors="ignore")
        except zlib.error:
            decoded = data.decode("cp1252", errors="ignore")
        chunks.append(decoded)
    return "\n".join(chunks)


def _assert_single_page_pdf(pdf_bytes: bytes) -> None:
    assert pdf_bytes.startswith(b"%PDF")
    assert b"%%EOF" in pdf_bytes
    counts = re.findall(rb"/Count\s+(\d+)", pdf_bytes)
    assert counts and counts[0] == b"1", f"Expected 1 page, found /Count={counts}"
    page_objs = re.findall(rb"/Type\s*/Page\b", pdf_bytes)
    assert len(page_objs) == 1, f"Expected 1 /Type /Page object, found {len(page_objs)}"


def test_evaluate_tread_recommendation_thresholds_and_null():
    rec_none = evaluate_tread_recommendation(None)
    assert rec_none.status == "unmeasured"
    assert "profund" in rec_none.message.lower()

    rec_not_meas = evaluate_tread_recommendation(TreadDepthResult(method="not_measured"))
    assert rec_not_meas.status == "unmeasured"
    assert rec_not_meas.min_mm is None

    rec_interval = evaluate_tread_recommendation(
        TreadDepthResult(
            method="interval_classifier",
            interval_estimate=DepthInterval(label="3-4 mm", low_mm=3.0, high_mm=4.0, confidence=0.72),
        )
    )
    assert rec_interval.status == "unmeasured"
    assert "3-4 mm" in rec_interval.message

    rec_urgent = evaluate_tread_recommendation(
        TreadDepthResult(inner_mm=1.2, center_mm=1.8, outer_mm=1.7, method="manual_gauge")
    )
    assert rec_urgent.status == "urgent"
    assert rec_urgent.min_mm == 1.2
    assert "1,6 mm" in rec_urgent.message

    rec_legal_boundary = evaluate_tread_recommendation(
        TreadDepthResult(inner_mm=1.6, center_mm=2.0, outer_mm=2.0, method="manual_gauge")
    )
    assert rec_legal_boundary.status == "preventive"

    rec_prev = evaluate_tread_recommendation(
        TreadDepthResult(inner_mm=2.4, center_mm=2.6, outer_mm=2.5, method="manual_gauge")
    )
    assert rec_prev.status == "preventive"
    assert rec_prev.min_mm == 2.4
    assert "3,0 mm" in rec_prev.message

    rec_ok = evaluate_tread_recommendation(
        TreadDepthResult(inner_mm=5.5, center_mm=5.7, outer_mm=5.6, method="manual_gauge")
    )
    assert rec_ok.status == "ok"
    assert rec_ok.min_mm == 5.5

    # Compatibility with coin_reference method from parallel backend module
    coin_td = TreadDepthResult(inner_mm=2.4, center_mm=2.5, outer_mm=2.6, method="manual_gauge")
    object.__setattr__(coin_td, "method", "coin_reference")
    rec_coin = evaluate_tread_recommendation(coin_td)
    assert rec_coin.status == "preventive"
    assert rec_coin.min_mm == 2.4


def _sample_four_tires_dict() -> dict:
    front_left = TireAnalysis(
        tire_id="front_left",
        sidewall=SidewallResult(
            raw_text="205/55 R16 91V",
            size_text="205/55 R16 91V",
            width_mm=205,
            aspect_ratio=55,
            construction="R",
            rim_inches=16.0,
            load_index=91,
            load_kg=615,
            speed_rating="V",
            speed_kmh=240,
            brand="Michelin",
            model="Primacy 4",
            dot=DotInfo(raw="DOT XJ4L 2423", date_code="2423", week=24, year=2023, age_years=3.4),
            confidence=0.92,
            source="ai",
        ),
        tread_depth=TreadDepthResult(
            inner_mm=1.2,
            center_mm=1.5,
            outer_mm=1.4,
            method="manual_gauge",
        ),
        requires_review=False,
        review_reasons=[],
    ).model_dump()

    # front_right uses coin_reference (2.4 mm -> preventive)
    front_right = TireAnalysis(
        tire_id="front_right",
        sidewall=SidewallResult(
            size_text="205/55 R16 91V",
            width_mm=205,
            aspect_ratio=55,
            construction="R",
            rim_inches=16.0,
            load_index=91,
            load_kg=615,
            speed_rating="V",
            speed_kmh=240,
            brand="Michelin",
            model="Primacy 4",
            confidence=0.88,
            source="ai",
        ),
        tread_depth=TreadDepthResult(
            inner_mm=2.4,
            center_mm=2.5,
            outer_mm=2.6,
            method="manual_gauge",
        ),
        requires_review=False,
        review_reasons=[],
    ).model_dump()
    front_right["tread_depth"]["method"] = "coin_reference"

    # rear_left uses manual sidewall correction + healthy 5.5 mm tread
    rear_left = TireAnalysis(
        tire_id="rear_left",
        sidewall=SidewallResult(
            raw_text="225/45ZR17 94W XL",
            size_text="225/45ZR17 94W",
            width_mm=225,
            aspect_ratio=45,
            construction="ZR",
            rim_inches=17.0,
            load_index=94,
            load_kg=670,
            speed_rating="W",
            speed_kmh=270,
            brand="Continental",
            flags=["extra_load"],
            confidence=1.0,
            source="manual",
        ),
        tread_depth=TreadDepthResult(
            inner_mm=5.5,
            center_mm=5.8,
            outer_mm=5.6,
            method="manual_gauge",
        ),
        requires_review=False,
        review_reasons=[],
    ).model_dump()

    # rear_right has null/unread sidewall and unmeasured tread
    rear_right = TireAnalysis(
        tire_id="rear_right",
        sidewall=SidewallResult(
            confidence=0.0,
            warnings=["sidewall detector not available: OCR on full image", "no valid tire size found"],
            source="ai",
        ),
        tread_depth=TreadDepthResult(method="not_measured"),
        requires_review=True,
        review_reasons=["tire size not read", "tread depth not measured"],
    ).model_dump()

    return {
        "front_left": front_left,
        "front_right": front_right,
        "rear_left": rear_left,
        "rear_right": rear_right,
    }


def test_generate_tire_report_pdf_all_cases(tmp_path):
    out_pdf = tmp_path / "informe.pdf"
    pdf_bytes = generate_tire_report_pdf(
        _sample_four_tires_dict(),
        output_path=out_pdf,
        vehicle_label="Toyota Corolla (DEMO)",
        inspection_id="insp-001",
    )
    _assert_single_page_pdf(pdf_bytes)
    assert out_pdf.exists()
    assert out_pdf.read_bytes() == pdf_bytes

    text = _extract_pdf_text_streams(pdf_bytes)
    for pos in ("front_left", "front_right", "rear_left", "rear_right"):
        assert pos in text
    assert "No llegit" in text
    assert "no mesurat" in text
    assert "Profunditat no mesurada" in text
    assert "1,6 mm" in text
    assert "3,0 mm" in text
    assert "Entrada manual" in text
    assert "Moneda d'1" in text


def test_normalize_tire_analyses_variants():
    data = _sample_four_tires_dict()

    # 1) Dict keyed by positions
    slots_dict = normalize_tire_analyses(data)
    assert set(slots_dict) == {"front_left", "front_right", "rear_left", "rear_right"}
    assert slots_dict["front_right"].tread_depth.method == "coin_reference"

    # 2) grade_cli sidewall output format
    cli_payload = {
        "command": "sidewall",
        "results": [
            {"image": "a.jpg", "tire_id": "rear_right", "analysis": data["rear_right"]},
            {"image": "b.jpg", "tire_id": None, "analysis": data["front_left"]},
        ],
    }
    slots_cli = normalize_tire_analyses(cli_payload)
    assert slots_cli["rear_right"] is not None
    assert slots_cli["front_left"] is not None
    assert slots_cli["front_right"] is None

    # 3) Plain list of TireAnalysis dicts
    slots_list = normalize_tire_analyses([data["rear_left"], data["front_left"]])
    assert slots_list["rear_left"].sidewall.brand == "Continental"
    assert slots_list["front_left"].sidewall.brand == "Michelin"


def test_grade_cli_report_dict_and_sidewall_output(tmp_path):
    # Case A: position dict JSON (including coin_reference + null + <1.6 + 2.4 + 5.5)
    dict_json = tmp_path / "tires_dict.json"
    dict_json.write_text(json.dumps(_sample_four_tires_dict(), indent=2), encoding="utf-8")
    pdf_a = tmp_path / "report_dict.pdf"

    proc_a = subprocess.run(
        [
            sys.executable,
            str(GRADE_CLI),
            "report",
            str(dict_json),
            "--out",
            str(pdf_a),
            "--vehicle",
            "SEAT Leon",
            "--inspection-id",
            "insp-cli-1",
        ],
        cwd=str(BACKEND_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc_a.returncode == 0, f"CLI report failed: {proc_a.stderr}"
    assert pdf_a.exists()
    _assert_single_page_pdf(pdf_a.read_bytes())
    assert "generated 1-page PDF" in proc_a.stderr

    # Case B: grade_cli sidewall wrapper JSON
    sidewall_json = tmp_path / "sidewall_out.json"
    sample = _sample_four_tires_dict()
    sidewall_json.write_text(
        json.dumps(
            {
                "command": "sidewall",
                "device": "cpu",
                "elapsed_ms": 120,
                "results": [
                    {"image": "fl.jpg", "tire_id": "front_left", "status": "ok", "analysis": sample["front_left"]},
                    {"image": "rr.jpg", "tire_id": "rear_right", "status": "degraded", "analysis": sample["rear_right"]},
                ],
            }
        ),
        encoding="utf-8",
    )
    pdf_b = tmp_path / "report_sidewall.pdf"
    proc_b = subprocess.run(
        [sys.executable, str(GRADE_CLI), "report", str(sidewall_json), "--out", str(pdf_b)],
        cwd=str(BACKEND_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc_b.returncode == 0, f"CLI report failed: {proc_b.stderr}"
    _assert_single_page_pdf(pdf_b.read_bytes())
    assert "2/4 tires" in proc_b.stderr


def test_grade_cli_report_missing_file_fails(tmp_path):
    proc = subprocess.run(
        [
            sys.executable,
            str(GRADE_CLI),
            "report",
            str(tmp_path / "missing.json"),
            "--out",
            str(tmp_path / "out.pdf"),
        ],
        cwd=str(BACKEND_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode != 0
    assert "not found" in proc.stderr.lower()
