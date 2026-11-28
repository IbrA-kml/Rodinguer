"""Entrada: UN vídeo 360° del coche. Salida: carpeta con ficha.json + evidencias/.

  python -m rodi_damage videos/bea.mp4 -o out/bea
  python -m rodi_damage videos/*.mp4 -o out/        # varios: una carpeta por vídeo
"""
import argparse
import glob
from pathlib import Path

from .pipeline import Modelos, analizar


def main():
    ap = argparse.ArgumentParser(prog="rodi_damage")
    ap.add_argument("videos", nargs="+")
    ap.add_argument("-o", "--salida", default="out")
    ap.add_argument("--modelos", default="modelos")
    ap.add_argument("--conf", type=float, default=0.15, help="confianza mínima por fotograma")
    ap.add_argument("--umbral", type=float, default=0.15, help="confianza mínima del daño final")
    ap.add_argument("--imgsz", type=int, default=512)
    ap.add_argument("--ventana", type=float, default=0.5, help="segundos por fotograma clave")
    a = ap.parse_args()

    m = Path(a.modelos)
    modelos = Modelos(m / "vistas.pt", m / "piezas.pt", m / "danos.pt")
    videos = [v for e in a.videos for v in (glob.glob(e) or [e])]
    for v in videos:
        out = Path(a.salida) / (Path(v).stem if len(videos) > 1 else "")
        print(f"== {Path(v).name}")
        analizar(v, out, modelos, conf=a.conf, imgsz=a.imgsz,
                 ventana_s=a.ventana, umbral_final=a.umbral)


if __name__ == "__main__":
    main()
