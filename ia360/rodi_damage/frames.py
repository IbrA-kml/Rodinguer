"""Extracción de fotogramas clave: muestreo regular + el más nítido de cada ventana."""
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np


@dataclass
class Frame:
    idx: int          # índice dentro de la lista de keyframes
    t: float          # segundo del vídeo
    img: np.ndarray   # BGR, ya rotado según metadatos
    nitidez: float


def nitidez(img: np.ndarray) -> float:
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(g, cv2.CV_64F).var())


def extraer(video: str, ventana_s: float = 1.0, candidatos_por_ventana: int = 5,
            max_lado: int = 1280, min_nitidez_rel: float = 0.25) -> list[Frame]:
    """Por cada ventana de `ventana_s` segundos se evalúan unos cuantos
    fotogramas y se queda el más nítido. Se descartan los muy borrosos."""
    cap = cv2.VideoCapture(video)
    # OpenCV >= 4.5 aplica la rotación del contenedor (los vídeos de móvil la llevan)
    cap.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    paso_ventana = max(1, int(round(fps * ventana_s)))
    paso_cand = max(1, paso_ventana // candidatos_por_ventana)

    elegidos: list[tuple[float, float, np.ndarray]] = []
    mejor = None
    i = 0
    while True:
        ok = cap.grab()
        if not ok:
            break
        if i % paso_cand == 0:
            ok, img = cap.retrieve()
            if ok:
                img = _redimensionar(img, max_lado)
                s = nitidez(img)
                if mejor is None or s > mejor[0]:
                    mejor = (s, i / fps, img)
        if (i + 1) % paso_ventana == 0 and mejor is not None:
            elegidos.append(mejor)
            mejor = None
        i += 1
    if mejor is not None:
        elegidos.append(mejor)
    cap.release()

    if not elegidos:
        raise RuntimeError(f"No se han podido leer fotogramas de {video}")
    med = float(np.median([e[0] for e in elegidos]))
    elegidos = [e for e in elegidos if e[0] >= min_nitidez_rel * med]
    return [Frame(k, round(t, 2), img, round(s, 1)) for k, (s, t, img) in enumerate(elegidos)]


def _redimensionar(img, max_lado):
    h, w = img.shape[:2]
    f = max_lado / max(h, w)
    if f < 1:
        img = cv2.resize(img, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA)
    return img


def hoja_contactos(frames: list[Frame], cols: int = 8, ancho_celda: int = 200) -> np.ndarray:
    """Una sola imagen con todas las miniaturas numeradas: sirve para que el
    modelo vea el recorrido completo de una vez y etiquete la vista de cada una."""
    celdas = []
    for f in frames:
        h, w = f.img.shape[:2]
        alto = int(h * ancho_celda / w)
        c = cv2.resize(f.img, (ancho_celda, alto), interpolation=cv2.INTER_AREA)
        cv2.rectangle(c, (0, 0), (ancho_celda, 26), (0, 0, 0), -1)
        cv2.putText(c, f"#{f.idx} {f.t:.0f}s", (4, 19), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        celdas.append(c)
    alto = max(c.shape[0] for c in celdas)
    celdas = [cv2.copyMakeBorder(c, 0, alto - c.shape[0], 0, 0, cv2.BORDER_CONSTANT) for c in celdas]
    while len(celdas) % cols:
        celdas.append(np.zeros_like(celdas[0]))
    filas = [np.hstack(celdas[i:i + cols]) for i in range(0, len(celdas), cols)]
    return np.vstack(filas)


def guardar_jpg(img: np.ndarray, ruta: Path, calidad: int = 88):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(ruta), img, [cv2.IMWRITE_JPEG_QUALITY, calidad])


def a_jpg_bytes(img: np.ndarray, calidad: int = 85) -> bytes:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, calidad])
    return buf.tobytes()
