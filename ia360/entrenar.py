"""Entrenamiento de los tres modelos (todo local, sin APIs).

  python entrenar.py vistas --videos videos/ [--val bea] [--epochs 30]
  python entrenar.py piezas [--epochs 50]                  # descarga carparts-seg (140 MB)
  python entrenar.py danos --data datasets/danos/data.yaml [--epochs 80]

Los pesos finales se copian a modelos/{vistas,piezas,danos}.pt
"""
import argparse
import shutil
from pathlib import Path

import cv2

from rodi_damage.vistas import ESPEJO, cargar_anclas, etiquetar
from rodi_damage.frames import nitidez

MODELOS = Path("modelos")


def _copiar_best(res, nombre):
    best = Path(res.save_dir) / "weights" / "best.pt"
    MODELOS.mkdir(exist_ok=True)
    shutil.copy(best, MODELOS / f"{nombre}.pt")
    print(f"-> {MODELOS / f'{nombre}.pt'}")


def _buscar_video(carpeta: Path, clave: str):
    for p in carpeta.iterdir():
        if p.suffix.lower() in (".mp4", ".mov") and p.stem.split("-")[-1].lower() == clave:
            return p
    return None


# ------------------------------------------------------------------ vistas
def dataset_vistas(videos: Path, salida: Path, val: set, paso_s: float = 0.25, lado: int = 320):
    """Un fotograma cada `paso_s` segundos, etiquetado por interpolación entre anclas.
    Cada fotograma se guarda también volteado con la vista espejo (izq <-> dch)."""
    if salida.exists():
        shutil.rmtree(salida)
    anclas = cargar_anclas()
    cuenta = {}
    for clave, a in anclas.items():
        v = _buscar_video(videos, clave)
        if v is None:
            print(f"  (sin vídeo para '{clave}')")
            continue
        split = "val" if clave in val else "train"
        cap = cv2.VideoCapture(str(v))
        cap.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)
        fps = cap.get(cv2.CAP_PROP_FPS) or 30
        paso = max(1, int(round(fps * paso_s)))
        i, imgs, ts = 0, [], []
        while True:
            ok = cap.grab()
            if not ok:
                break
            if i % paso == 0:
                ok, img = cap.retrieve()
                if ok:
                    h, w = img.shape[:2]
                    f = lado / max(h, w)
                    imgs.append(cv2.resize(img, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA))
                    ts.append(i / fps)
            i += 1
        cap.release()
        etiquetas = etiquetar(ts, a["anclas"], a["excluir"])
        nits = [nitidez(x) for x in imgs]
        umbral = 0.25 * sorted(nits)[len(nits) // 2]
        for img, t, e, n in zip(imgs, ts, etiquetas, nits):
            if e is None or n < umbral:
                continue
            for im, et, suf in ((img, e, ""), (cv2.flip(img, 1), ESPEJO[e], "_flip")):
                d = salida / split / et
                d.mkdir(parents=True, exist_ok=True)
                cv2.imwrite(str(d / f"{clave}_{t:06.2f}{suf}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 90])
                cuenta[(split, et)] = cuenta.get((split, et), 0) + 1
    for s in ("train", "val"):
        print(f"  {s}: " + ", ".join(f"{k[1]}={n}" for k, n in sorted(cuenta.items()) if k[0] == s))
    return salida


def entrenar_vistas(a):
    from ultralytics import YOLO
    ds = dataset_vistas(Path(a.videos), Path("datasets/vistas"), set(a.val.split(",")))
    m = YOLO(a.base or "yolo11n-cls.pt")
    res = m.train(data=str(ds.resolve()), imgsz=a.imgsz or 224, epochs=a.epochs or 30,
                  batch=a.batch or 32, fliplr=0.0,   # ¡no voltear! cambiaría izq/dch sin cambiar la etiqueta
                  hsv_v=0.5, erasing=0.3, project="runs", name="vistas", exist_ok=True, time=a.time,
                  device=a.device, workers=a.workers, patience=10)
    _copiar_best(res, "vistas")


# ------------------------------------------------------------------ piezas
def entrenar_piezas(a):
    from ultralytics import YOLO
    m = YOLO(a.base or "yolo11n-seg.pt")
    res = m.train(data="carparts-seg.yaml", imgsz=a.imgsz or 640, epochs=a.epochs or 50,
                  batch=a.batch or 16, project="runs", name="piezas", exist_ok=True, time=a.time,
                  device=a.device, workers=a.workers, fraction=a.fraction, patience=15)
    _copiar_best(res, "piezas")


# ------------------------------------------------------------------ daños
def entrenar_danos(a):
    """--base: pesos de partida directos (p. ej. yolo26s.pt de COCO).
    --init: pesos de OTRA tarea (p. ej. un segmentador de daños) que se transfieren
            capa a capa a la arquitectura --arch; la cabeza de clases empieza de cero."""
    from ultralytics import YOLO
    if a.init:
        m = YOLO(a.arch)
        m.load(a.init)
    else:
        m = YOLO(a.base or "yolo26s.pt")
    nombre = a.nombre or "danos"
    res = m.train(data=a.data, imgsz=a.imgsz or 1024, epochs=a.epochs or 80, seed=0, deterministic=True,
                  batch=a.batch or 8, project="runs", name=nombre, exist_ok=True, time=a.time,
                  device=a.device, workers=a.workers, fraction=a.fraction, patience=20,
                  mosaic=1.0, scale=0.5, hsv_v=0.5, close_mosaic=10)
    _copiar_best(res, nombre)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("que", choices=["vistas", "piezas", "danos"])
    ap.add_argument("--videos", default="videos")
    ap.add_argument("--val", default="bea", help="vídeos de validación (coche entero fuera del train)")
    ap.add_argument("--data", default="datasets/danos/data.yaml")
    ap.add_argument("--base", default=None, help="pesos de partida (p. ej. yolo11s-cls.pt)")
    ap.add_argument("--init", default=None, help="pesos a transferir (otra tarea)")
    ap.add_argument("--arch", default="yolo26s.yaml")
    ap.add_argument("--nombre", default=None, help="nombre del run y del .pt final")
    ap.add_argument("--epochs", type=int)
    ap.add_argument("--imgsz", type=int)
    ap.add_argument("--batch", type=int)
    ap.add_argument("--fraction", type=float, default=1.0, help="usar solo parte del dataset (pruebas)")
    ap.add_argument("--device", default=None, help="0 para GPU, cpu, mps")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--time", type=float, default=None, help="horas máximas de entrenamiento")
    a = ap.parse_args()
    {"vistas": entrenar_vistas, "piezas": entrenar_piezas, "danos": entrenar_danos}[a.que](a)


if __name__ == "__main__":
    main()
