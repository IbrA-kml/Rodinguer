from fastapi.testclient import TestClient

from app.main import app
from app.schemas.tire import (
    BBox,
    DetectedRegion,
    DotInfo,
    SidewallResult,
    TireAnalysis,
    TreadDepthResult,
)

client = TestClient(app)


def test_sidewall_source_default_is_ai():
    sw = SidewallResult(size_text="205/55 R16 91V", width_mm=205, rim_inches=16.0)
    assert sw.source == "ai"


def test_correct_sidewall_valid_minimal():
    r = client.post(
        "/tires/sidewall/correct",
        json={"text": "205/55 R16 91V", "tire_id": "front_left"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["tire_id"] == "front_left"
    sw = body["sidewall"]
    assert sw["source"] == "manual"
    assert sw["width_mm"] == 205
    assert sw["aspect_ratio"] == 55
    assert sw["construction"] == "R"
    assert sw["rim_inches"] == 16.0
    assert sw["load_index"] == 91
    assert sw["load_kg"] == 615
    assert sw["speed_rating"] == "V"
    assert sw["speed_kmh"] == 240
    assert sw["confidence"] == 1.0
    assert body["tread_depth"]["method"] == "not_measured"
    assert body["requires_review"] is True
    assert "tread depth not measured" in body["review_reasons"]


def test_correct_sidewall_with_brand_model_dot():
    r = client.post(
        "/tires/sidewall/correct",
        json={
            "text": "225/45ZR17 94W XL",
            "brand": "michelin",
            "model": "Pilot Sport 5",
            "dot": "DOT XJ4L 0AH 2423",
            "tire_id": "front_right",
        },
    )
    assert r.status_code == 200
    body = r.json()
    sw = body["sidewall"]
    assert sw["source"] == "manual"
    assert sw["brand"] == "Michelin"
    assert sw["model"] == "Pilot Sport 5"
    assert "extra_load" in sw["flags"]
    assert sw["dot"]["week"] == 24
    assert sw["dot"]["year"] == 2023
    assert sw["dot"]["date_code"] == "2423"


def test_correct_sidewall_with_short_dot_date_code():
    r = client.post(
        "/tires/sidewall/correct",
        json={"text": "205/55 R16 91V", "dot": "2423"},
    )
    assert r.status_code == 200
    sw = r.json()["sidewall"]
    assert sw["dot"]["date_code"] == "2423"
    assert sw["dot"]["week"] == 24
    assert sw["dot"]["year"] == 2023
    assert sw["warnings"] == []


def test_correct_sidewall_merges_original_analysis():
    original = TireAnalysis(
        tire_id="rear_left",
        sidewall=SidewallResult(
            raw_text="unreadable ocr",
            brand="Continental",
            model="EcoContact 6",
            dot=DotInfo(raw="DOT A3HL 1222", date_code="1222", week=12, year=2022, age_years=4.5),
            confidence=0.1,
            warnings=["no valid tire size found"],
            regions=[
                DetectedRegion(
                    label="Size",
                    confidence=0.92,
                    bbox=BBox(x1=10, y1=20, x2=100, y2=50),
                    text="???",
                    text_confidence=0.15,
                    variant="unwrap_clahe",
                )
            ],
            source="ai",
        ),
        tread_depth=TreadDepthResult(
            inner_mm=5.4,
            center_mm=5.6,
            outer_mm=5.2,
            method="manual_gauge",
        ),
        requires_review=True,
        review_reasons=["tire size not read", "service description (load/speed) not read"],
        model_versions={"ocr": "paddleocr-v5", "sidewall_detector": "yolo11s"},
        processing_ms=320,
    )

    r = client.post(
        "/tires/sidewall/correct",
        json={
            "text": "205/55 R16 91V",
            "original": original.model_dump(),
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["tire_id"] == "rear_left"
    assert body["tread_depth"]["method"] == "manual_gauge"
    assert body["tread_depth"]["inner_mm"] == 5.4
    assert body["tread_depth"]["center_mm"] == 5.6
    assert body["tread_depth"]["outer_mm"] == 5.2
    assert body["sidewall"]["source"] == "manual"
    assert body["sidewall"]["brand"] == "Continental"
    assert body["sidewall"]["model"] == "EcoContact 6"
    assert body["sidewall"]["dot"]["week"] == 12
    assert len(body["sidewall"]["regions"]) == 1
    assert body["model_versions"]["ocr"] == "paddleocr-v5"
    assert body["model_versions"]["sidewall_detector"] == "yolo11s"
    assert "sidewall_parser" in body["model_versions"]
    assert body["requires_review"] is False
    assert body["review_reasons"] == []


def test_correct_sidewall_missing_service_requires_review():
    r = client.post(
        "/tires/sidewall/correct",
        json={"text": "205/55 R16"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["sidewall"]["width_mm"] == 205
    assert body["sidewall"]["load_index"] is None
    assert body["sidewall"]["speed_rating"] is None
    assert body["requires_review"] is True
    assert "service description (load/speed) not read" in body["review_reasons"]


def test_correct_sidewall_invalid_dot_warns_without_inventing():
    r = client.post(
        "/tires/sidewall/correct",
        json={"text": "205/55 R16 91V", "dot": "9923"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["sidewall"]["dot"]["week"] is None
    assert body["sidewall"]["dot"]["year"] is None
    assert any("week" in w.lower() for w in body["sidewall"]["warnings"])
    assert body["requires_review"] is True


def test_correct_sidewall_invalid_text_returns_422_with_warnings():
    for bad in ("", "   ", "hello world", "MICHELIN PRIMACY", "999/99 R99"):
        r = client.post("/tires/sidewall/correct", json={"text": bad})
        assert r.status_code == 422, f"Expected 422 for {bad!r}, got {r.status_code}"
        detail = r.json()["detail"]
        assert isinstance(detail, dict)
        assert "warnings" in detail and len(detail["warnings"]) >= 1
