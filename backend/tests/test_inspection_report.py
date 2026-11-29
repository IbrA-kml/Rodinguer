import json
import re

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.reports.inspection_report import generate_inspection_report_pdf, zone_name


def _pages(pdf: bytes) -> int:
    return len(re.findall(rb"/Type\s*/Page(?![s\w])", pdf))


def _frame(path, seed):
    rng = np.random.default_rng(seed)
    img = rng.integers(40, 200, (240, 135, 3), dtype=np.uint8)
    cv2.imwrite(str(path), img)


@pytest.fixture
def session(tmp_path):
    sd = tmp_path / "20260101-000000-abcdef"
    ai = sd / "video360_5_ai"
    (ai / "evidencias").mkdir(parents=True)
    (sd / "video360_5.json").write_text("{}")
    danos = []
    for i, bbox in enumerate([[0.3, 0.4, 0.2, 0.1], [0.6, 0.7, 0.15, 0.1], None], 1):
        _frame(ai / "evidencias" / f"f{i}.jpg", i)
        danos.append({"id": i, "zona": "capo" if i == 1 else "paragolpes_delantero_izq", "tipo": "rayada",
                      "nota": "Nota", "confianza": 0.9, "estado": "pendiente_verificar",
                      "frame": f"evidencias/f{i}.jpg", "recorte": f"evidencias/f{i}.jpg", "bbox": bbox})
    (ai / "ficha.json").write_text(json.dumps({"danos": danos, "zonas_sin_ver": ["techo"]}))
    return sd


def test_pdf_with_damages(session):
    pdf = generate_inspection_report_pdf(session, {}, plate="1234-ABC", vehicle="Test", confirmed=True)
    assert pdf.startswith(b"%PDF")
    assert _pages(pdf) >= 3
    assert _pages(pdf) == 1 + 2 + 1 + 1  # summary, 3 damages -> 2 detail pages, tyres, conformity


def test_accepted_ids_and_no_damages(session):
    pdf = generate_inspection_report_pdf(session, {}, accepted=[2])
    assert _pages(pdf) == 4
    pdf = generate_inspection_report_pdf(session, {}, accepted=[])
    assert _pages(pdf) == 3


def test_zone_name_fallback():
    assert zone_name("paragolpes_delantero_izq") == "Para-xocs davanter, esquerra"
    assert zone_name("foo_bar") == "Foo bar"


def test_endpoint_without_tyres(tmp_path, monkeypatch):
    import app.api.demo as demo
    monkeypatch.setattr(demo, "CAPTURES", tmp_path / "captures")
    from app.main import app
    c = TestClient(app)
    sid = c.post("/demo/session", data={"vehicle": "1111-AAA"}).json()["session"]
    r = c.get(f"/demo/report.pdf?session={sid}&plate=9999-ZZZ&accepted=1,1001")
    assert r.status_code == 200 and r.content.startswith(b"%PDF") and _pages(r.content) >= 3
    assert "rodi-9999-ZZZ.pdf" in r.headers["content-disposition"]
    assert c.get(f"/demo/report.pdf?session={sid}&accepted=x").status_code == 422
