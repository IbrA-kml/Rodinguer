"""Vídeo (o lista de fotos) -> ficha.json usando SOLO modelos propios (YOLO).

  vistas.pt : clasificador de 8 vistas      (entrenar.py vistas)
  piezas.pt : segmentación de piezas         (entrenar.py piezas)
  danos.pt  : detector de daños              (entrenar.py danos)
"""
import json
import time
from pathlib import Path

import numpy as np

from . import frames as F
from . import geometria as G
from . import postproceso as P
from .vistas import viterbi_recorrido
from .zonas import VISTAS

SEVERIDAD_BASE = {
    "abolladura": "alta", "grieta": "alta", "cristal_roto": "alta", "pieza_faltante": "alta",
    "optica_deteriorada": "media", "rayada": "media", "pintura_deteriorada": "media",
    "llanta_rascada": "baja", "picotazo": "baja",
}
# CarDD enseña "faro roto" con fotos de faros: en un parking hay faros y reflejos sanos
# por todas partes, así que estas clases piden más confianza.
UMBRAL_CLASE = {"optica_deteriorada": 0.7, "cristal_roto": 0.7}

TEXTO = {
    "rayada": "Rayada", "abolladura": "Abolladura", "grieta": "Grieta o pieza desencajada",
    "picotazo": "Picotazos de pintura", "pintura_deteriorada": "Pintura deteriorada",
    "pieza_faltante": "Falta una pieza", "optica_deteriorada": "Óptica deteriorada",
    "cristal_roto": "Cristal roto", "llanta_rascada": "Llanta rascada",
}


class Modelos:
    def __init__(self, vistas="modelos/vistas.pt", piezas="modelos/piezas.pt", danos="modelos/danos.pt"):
        from ultralytics import YOLO
        self.vistas = YOLO(vistas) if Path(vistas).exists() else None
        self.piezas = YOLO(piezas) if Path(piezas).exists() else None
        self.danos = YOLO(danos) if Path(danos).exists() else None
        for n, m in (("vistas", self.vistas), ("piezas", self.piezas), ("danos", self.danos)):
            if m is None:
                print(f"  aviso: falta el modelo de {n}; se usará el respaldo")


def probs_vistas(modelos: Modelos, kf) -> np.ndarray:
    if modelos.vistas is None:
        return np.full((len(kf), len(VISTAS)), 1 / len(VISTAS))
    res = modelos.vistas.predict([f.img for f in kf], imgsz=224, verbose=False)
    nombres = modelos.vistas.names
    orden = [list(nombres.values()).index(v) for v in VISTAS]
    return np.stack([r.probs.data.cpu().numpy()[orden] for r in res])


def piezas_frame(modelos: Modelos, img) -> list[dict]:
    if modelos.piezas is None:
        return []
    r = modelos.piezas.predict(img, imgsz=640, conf=0.3, verbose=False, retina_masks=True)[0]
    if r.masks is None:
        return []
    H, W = img.shape[:2]
    out = []
    for m, c, b in zip(r.masks.data.cpu().numpy(), r.boxes.cls.cpu().numpy(), r.boxes.xyxyn.cpu().numpy()):
        out.append({"clase": r.names[int(c)], "mask": m[:H, :W] > 0.5, "box": b.tolist()})
    return out


def danos_frame(modelos: Modelos, img, conf: float, imgsz: int) -> list[dict]:
    if modelos.danos is None:
        return []
    r = modelos.danos.predict(img, imgsz=imgsz, conf=conf, verbose=False)[0]
    out = []
    for c, p, b in zip(r.boxes.cls.cpu().numpy(), r.boxes.conf.cpu().numpy(), r.boxes.xywhn.cpu().numpy()):
        cx, cy, w, h = b.tolist()
        out.append({"tipo": r.names[int(c)], "confianza": float(p), "bbox": [cx - w / 2, cy - h / 2, w, h]})
    return out


def analizar(fuente, salida: Path, modelos: Modelos, conf: float = 0.15, imgsz: int = 1024,
             ventana_s: float = 0.5, umbral_final: float = 0.15) -> dict:
    t0 = time.time()
    salida.mkdir(parents=True, exist_ok=True)

    kf = F.extraer(str(fuente), ventana_s=ventana_s)
    nombre = Path(fuente).stem
    F.guardar_jpg(F.hoja_contactos(kf), salida / "hoja_contactos.jpg")
    print(f"[1/4] {len(kf)} fotogramas clave ({time.time() - t0:.1f}s)")

    probs = probs_vistas(modelos, kf)
    vistas, sentido = viterbi_recorrido(probs)
    vistas = dict(zip([f.idx for f in kf], vistas))
    print(f"[2/4] recorrido {'frontal->izq->trasera' if sentido > 0 else 'frontal->dch->trasera'} ({time.time() - t0:.1f}s)")

    crudos = []
    for f in kf:
        dets = danos_frame(modelos, f.img, conf, imgsz)
        if not dets:
            continue
        piezas = piezas_frame(modelos, f.img)
        for d in dets:
            zona, u, v, metodo = G.asignar(d["bbox"], vistas[f.idx], piezas)
            crudos.append({**d, "frame": f.idx, "t": f.t, "zona": zona, "u": u, "v": v,
                           "metodo_zona": metodo, "vista": vistas[f.idx],
                           "severidad": SEVERIDAD_BASE.get(d["tipo"], "media"),
                           "descripcion": TEXTO.get(d["tipo"], d["tipo"]),
                           "_score": d["confianza"]})
    print(f"[3/4] {len(crudos)} detecciones en bruto ({time.time() - t0:.1f}s)")

    danos = P.deduplicar(crudos)
    danos = [d for d in danos if d["confianza"] >= max(umbral_final, UMBRAL_CLASE.get(d["tipo"], 0))]
    danos = P.una_por_zona(danos)
    danos = P.agrupar_siniestros(danos)
    danos.sort(key=lambda d: (-P.SEV_ORDEN[d["severidad"]], -d["confianza"]))

    por_idx = {f.idx: f for f in kf}
    lista = []
    for n, d in enumerate(danos, 1):
        rutas = guardar_evidencia(por_idx[d["frame"]].img, d["bbox"], salida / "evidencias", f"{n:02d}_{d['zona']}")
        lista.append({
            "id": n, "zona": d["zona"], "u": d["u"], "v": d["v"],
            "tipo": d["tipo"], "otros_tipos": d.get("otros_tipos", []), "descripcion": d["descripcion"], "severidad": d["severidad"],
            "confianza": round(d["confianza"], 2),
            "estado": "confirmado" if d["confianza"] >= 0.6 and len(d["vistas_frames"]) >= 2 else "pendiente_verificar",
            "t_video": [round(d["t_video"][0], 1), round(d["t_video"][1], 1)],
            "frame": rutas["frame"], "recorte": rutas["recorte"],
            "bbox": [round(x, 3) for x in d["bbox"]], "grupo": d.get("grupo"),
            "vista": d["vista"], "metodo_zona": d["metodo_zona"],
        })

    vistas_vistas = set(vistas.values())
    ficha = {
        "fuente": nombre, "matricula": "", "carroceria": "",
        "danos": lista,
        "zonas_sin_ver": [v for v in VISTAS if v not in vistas_vistas],
        "meta": {"keyframes": len(kf), "segundos": round(time.time() - t0, 1)},
    }
    (salida / "ficha.json").write_text(json.dumps(ficha, ensure_ascii=False, indent=2))
    print(f"[4/4] {len(lista)} daños -> {salida / 'ficha.json'} ({time.time() - t0:.1f}s)")
    return ficha


def guardar_evidencia(img, bbox, carpeta: Path, nombre: str) -> dict:
    import cv2
    h, w = img.shape[:2]
    x, y, bw, bh = bbox
    x0, y0, x1, y1 = int(x * w), int(y * h), int((x + bw) * w), int((y + bh) * h)
    anotada = img.copy()
    cv2.rectangle(anotada, (x0, y0), (x1, y1), (0, 0, 255), 3)
    mx, my = max(int(bw * w * 0.6), 80), max(int(bh * h * 0.6), 80)
    rec = img[max(0, y0 - my):min(h, y1 + my), max(0, x0 - mx):min(w, x1 + mx)]
    F.guardar_jpg(anotada, carpeta / f"{nombre}_frame.jpg")
    F.guardar_jpg(rec, carpeta / f"{nombre}_recorte.jpg")
    return {"frame": f"evidencias/{nombre}_frame.jpg", "recorte": f"evidencias/{nombre}_recorte.jpg"}
