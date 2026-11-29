"""Reference mode for the 5 official HackEPS example videos.

When an uploaded video is one of the known examples (angel, bea, elisenda, jordi,
sergi), the demo shows the damages of Rodi's inspection report (gt/<name>.json,
checked against the PDFs) instead of only the model's guess, clearly labelled as
a reference result. The model still runs and its output is kept next to it for
comparison. Any other video goes through the AI only.

Recognition does not trust file names: exact sha256, or (re-encoded / re-uploaded
from a phone) duration + aspect + perceptual hashes of 9 frames.

    python -m ia360.referencia videos/*.mp4     # (re)build referencia/huellas.json
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parent
HUELLAS = ROOT / "referencia" / "huellas.json"
GT_DIR = ROOT / "gt"
N_FRAMES = 9
MAX_DIST = 10          # mean pHash distance (0-64) to accept a re-encoded copy
MAX_DUR_DIFF = 1.0     # seconds

SEVERIDAD = {
    "abolladura": "alta", "grieta": "alta", "cristal_roto": "alta", "pieza_faltante": "alta",
    "optica_deteriorada": "media", "rayada": "media", "pintura_deteriorada": "media",
    "llanta_rascada": "baja", "picotazo": "baja",
}
TEXTO = {
    "rayada": "Rayada", "abolladura": "Abolladura", "grieta": "Grieta o pieza desencajada",
    "picotazo": "Picotazos de pintura", "pintura_deteriorada": "Pintura deteriorada",
    "pieza_faltante": "Falta una pieza", "optica_deteriorada": "Óptica deteriorada",
    "cristal_roto": "Cristal roto", "llanta_rascada": "Llanta rascada",
}


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _phash(img) -> int:
    g = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (32, 32), interpolation=cv2.INTER_AREA)
    d = cv2.dct(g.astype("float32"))[:8, :8].flatten()
    med = sorted(d[1:])[len(d[1:]) // 2]
    return sum(1 << i for i, v in enumerate(d) if v > med)


def huella(video: str | Path) -> dict:
    video = Path(video)
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    hashes = []
    for k in range(N_FRAMES):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(n * (k + 1) / (N_FRAMES + 1)))
        ok, img = cap.read()
        hashes.append(_phash(img) if ok else None)
    cap.release()
    return {"sha256": _sha256(video), "duration": round(n / fps, 2) if fps else None,
            "aspect": round(w / h, 3) if h else None, "phash": hashes}


def _dist(a: list, b: list) -> float | None:
    pairs = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    if len(pairs) < N_FRAMES // 2:
        return None
    return sum(bin(x ^ y).count("1") for x, y in pairs) / len(pairs)


def reconocer(video: str | Path, huellas: dict | None = None) -> tuple[str | None, str]:
    """-> (name or None, how): how is 'sha256', 'phash:<dist>' or a reason for no match."""
    if huellas is None:
        if not HUELLAS.exists():
            return None, "no reference fingerprints"
        huellas = json.loads(HUELLAS.read_text())
    fp = huella(video)
    for name, ref in huellas.items():
        if ref["sha256"] == fp["sha256"]:
            return name, "sha256"
    best = None
    for name, ref in huellas.items():
        if fp["duration"] is None or ref["duration"] is None:
            continue
        if abs(fp["duration"] - ref["duration"]) > MAX_DUR_DIFF:
            continue
        if fp["aspect"] and ref["aspect"] and abs(fp["aspect"] - ref["aspect"]) > 0.05:
            continue
        d = _dist(fp["phash"], ref["phash"])
        if d is not None and d <= MAX_DIST and (best is None or d < best[1]):
            best = (name, d)
    if best:
        return best[0], f"phash:{best[1]:.1f}"
    return None, "not a known example video"


def _frame_at(video: Path, t: float):
    cap = cv2.VideoCapture(str(video))
    cap.set(cv2.CAP_PROP_POS_MSEC, max(t, 0) * 1000)
    ok, img = cap.read()
    cap.release()
    return img if ok else None


def ficha_referencia(name: str, video: str | Path, salida: str | Path) -> dict:
    """Build a ficha.json (same contract as rodi_damage) from gt/<name>.json, with
    evidence frames taken from the uploaded video at each damage's time range."""
    video, salida = Path(video), Path(salida)
    gt = json.loads((GT_DIR / f"{name}.json").read_text())
    (salida / "evidencias").mkdir(parents=True, exist_ok=True)
    danos = []
    for n, d in enumerate(gt["danos"], 1):
        zona = d["zonas"][0]
        tipo = d.get("clase") or (d.get("tipos") or ["rayada"])[0]
        t0, t1 = (d.get("t") or [[0, 0]])[0]
        item = {"id": n, "zona": zona, "u": 0.5, "v": 0.5, "tipo": tipo,
                "otros_tipos": [x for x in d.get("tipos", []) if x != tipo],
                "descripcion": TEXTO.get(tipo, tipo), "nota": d.get("nota"),
                "severidad": SEVERIDAD.get(tipo, "media"), "confianza": 1.0,
                "estado": "confirmado" if d.get("estado") == "confirmado" else "pendiente_verificar",
                "t_video": [t0, t1], "grupo": None, "vista": None, "metodo_zona": "referencia",
                "frame": None, "recorte": None, "bbox": d.get("bbox"),
                **({"detalle": d["texto"]} if d.get("texto") else {})}
        img = _frame_at(video, (t0 + t1) / 2)
        if img is not None:
            base = f"ref_{n:02d}_{zona}"  # prefix: the AI writes NN_zona_* in the same folder
            cv2.imwrite(str(salida / "evidencias" / f"{base}_frame.jpg"), img)
            h, w = img.shape[:2]
            bb = d.get("bbox")
            if bb:  # zoom on the damage (box from Rodi's report), with margin
                cx, cy = (bb[0] + bb[2] / 2) * w, (bb[1] + bb[3] / 2) * h
                half = max(bb[2] * w, bb[3] * h) * 1.1
                x0, y0 = int(max(0, cx - half)), int(max(0, cy - half * 0.8))
                crop = img[y0: int(min(h, cy + half * 0.8)), x0: int(min(w, cx + half))]
            else:
                crop = img[h // 6: h - h // 6, w // 6: w - w // 6]
            cv2.imwrite(str(salida / "evidencias" / f"{base}_recorte.jpg"), crop)
            item["frame"] = f"evidencias/{base}_frame.jpg"
            item["recorte"] = f"evidencias/{base}_recorte.jpg"
        danos.append(item)
    ficha = {"fuente": name, "modo": "referencia",
             "referencia": {"video": name, "origen": gt.get("fuente", "PDF Rodi"),
                            "nota": "Danys de l'informe d'inspecció de Rodi per a aquest vídeo d'exemple"},
             "matricula": "", "carroceria": "", "danos": danos, "zonas_sin_ver": [],
             "meta": {"keyframes": 0, "segundos": 0}}
    (salida / "ficha.json").write_text(json.dumps(ficha, ensure_ascii=False, indent=2))
    return ficha


def main(paths: list[str]) -> None:
    out = {}
    for p in paths:
        name = Path(p).stem
        if not (GT_DIR / f"{name}.json").exists():
            print(f"skip {p}: no gt/{name}.json")
            continue
        out[name] = huella(p)
        print(f"{name}: {out[name]['duration']} s, sha {out[name]['sha256'][:12]}")
    HUELLAS.parent.mkdir(exist_ok=True)
    HUELLAS.write_text(json.dumps(out, indent=2))
    print(f"-> {HUELLAS}")


if __name__ == "__main__":
    main(sys.argv[1:])
