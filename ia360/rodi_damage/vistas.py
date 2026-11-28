"""Vistas alrededor del coche.

1) Etiquetado automático: con unas pocas anclas por vídeo (anclas.json) se
   interpola el ángulo de la cámara y cada fotograma recibe su vista.
   Además, voltear la imagen en horizontal convierte una vista izquierda en
   la derecha equivalente: duplica los datos gratis.
2) Suavizado con Viterbi: la cámara da la vuelta en UN sentido, así que la
   secuencia de vistas no puede saltar de lado a lado. Eso arregla los
   fallos sueltos del clasificador, sobre todo izquierda/derecha.
"""
import json
from pathlib import Path

import numpy as np

from .zonas import VISTAS

N = len(VISTAS)                      # 8 sectores de 45°
ESPEJO = {v: v.replace("izq", "TMP").replace("dch", "izq").replace("TMP", "dch") for v in VISTAS}


def angulo(vista: str) -> float:
    return VISTAS.index(vista) * 360.0 / N


def vista_de_angulo(a: float) -> str:
    return VISTAS[int(round((a % 360) / (360.0 / N))) % N]


def etiquetar(tiempos: list[float], anclas: list, excluir: list) -> list:
    """Devuelve la vista de cada instante (None si está excluido o fuera de las anclas)."""
    ts = [a[0] for a in anclas]
    angs = [angulo(a[1]) for a in anclas]
    # desenrollar: entre anclas consecutivas se toma el giro más corto
    desenr = [angs[0]]
    for a in angs[1:]:
        d = (a - desenr[-1] + 180) % 360 - 180
        desenr.append(desenr[-1] + d)
    out = []
    for t in tiempos:
        if any(a <= t <= b for a, b in excluir) or t < ts[0] - 1.5 or t > ts[-1] + 1.5:
            out.append(None)
            continue
        out.append(vista_de_angulo(float(np.interp(t, ts, desenr))))
    return out


def cargar_anclas(ruta="anclas.json") -> dict:
    d = json.loads(Path(ruta).read_text())
    d.pop("_doc", None)
    return d


# ---------------------------------------------------------------- Viterbi
def viterbi_recorrido(probs: np.ndarray, vueltas: float = 1.0, temperatura: float = 0.5,
                      p_atras: float = 0.01) -> tuple[list[str], int]:
    """probs: (T, 8) probabilidades del clasificador, columnas en el orden de VISTAS.
    La cámara recorre ~`vueltas` x 8 sectores en T fotogramas, así que la
    probabilidad de pasar al siguiente sector es ~8*vueltas/T. Se prueban los dos
    sentidos de giro y se queda el más probable.
    `temperatura` < 1 aplana las probabilidades (el clasificador es demasiado seguro).
    Devuelve (vistas, sentido) con sentido +1 = frontal -> izq -> trasera."""
    T = len(probs)
    logp = temperatura * np.log(np.clip(probs, 1e-6, 1))
    p_av = float(np.clip(N * vueltas / max(T, 1), 0.02, 0.45))
    mejor = None
    for sentido in (+1, -1):
        trans = np.full((N, N), 1e-5)
        for i in range(N):
            trans[i, (i + sentido) % N] = p_av
            trans[i, (i + 2 * sentido) % N] = p_av * 0.1
            trans[i, (i - sentido) % N] = p_atras
            trans[i, i] = 1 - p_av * 1.1 - p_atras
        trans = np.log(trans / trans.sum(1, keepdims=True))
        dp = logp[0].copy()
        back = np.zeros((T, N), dtype=int)
        for t in range(1, T):
            cand = dp[:, None] + trans          # (desde, hasta)
            back[t] = cand.argmax(0)
            dp = cand.max(0) + logp[t]
        estado = int(dp.argmax())
        score = float(dp.max())
        camino = [estado]
        for t in range(T - 1, 0, -1):
            estado = back[t, estado]
            camino.append(estado)
        camino.reverse()
        if mejor is None or score > mejor[0]:
            mejor = (score, [VISTAS[i] for i in camino], sentido)
    return mejor[1], mejor[2]
