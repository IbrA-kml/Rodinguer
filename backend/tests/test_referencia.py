import json
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

IA360 = Path(__file__).resolve().parents[2] / "ia360"
sys.path.insert(0, str(IA360))
referencia = pytest.importorskip("referencia")


def _video(path, seed, codec="mp4v", size=(160, 120)):
    rng = np.random.default_rng(seed)
    w = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*codec), 10, size)
    base = rng.integers(0, 255, (size[1], size[0], 3), dtype=np.uint8)
    for i in range(60):
        frame = np.roll(base, i * 2, axis=1)
        w.write(frame)
    w.release()
    return path


def test_recognizes_exact_and_reencoded_but_not_other(tmp_path):
    ref = _video(tmp_path / "bea.mp4", seed=1)
    huellas = {"bea": referencia.huella(ref)}
    assert referencia.reconocer(ref, huellas) == ("bea", "sha256")
    reenc = _video(tmp_path / "copy.avi", seed=1, codec="MJPG")
    name, how = referencia.reconocer(reenc, huellas)
    assert name == "bea" and how.startswith("phash")
    other = _video(tmp_path / "other.mp4", seed=2)
    assert referencia.reconocer(other, huellas)[0] is None


def test_ficha_referencia_from_gt(tmp_path, monkeypatch):
    gt = tmp_path / "gt"
    gt.mkdir()
    (gt / "bea.json").write_text(json.dumps({"fuente": "PDF Rodi", "danos": [
        {"zonas": ["puerta_trasera_izq"], "estado": "pendiente", "clase": "abolladura",
         "tipos": ["abolladura"], "nota": "zona baja", "t": [[1, 3]]}]}))
    monkeypatch.setattr(referencia, "GT_DIR", gt)
    v = _video(tmp_path / "bea.mp4", seed=1)
    f = referencia.ficha_referencia("bea", v, tmp_path / "out")
    d = f["danos"][0]
    assert f["modo"] == "referencia" and d["zona"] == "puerta_trasera_izq" and d["severidad"] == "alta"
    assert (tmp_path / "out" / d["recorte"]).exists() and d["recorte"].startswith("evidencias/ref_")
