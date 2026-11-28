"""Junta datasets de daños (formato YOLO) en uno solo con NUESTRAS clases, con
controles contra datos envenenados o rotos.

  python preparar_danos.py \
      --externos ext/cardd_rf:900 ext/alihassan \
      --propios datasets/propios --repetir-propios 3 \
      --eval-videos videos/bea.mp4 videos/elisenda.mp4 \
      --salida datasets/danos

  fuente[:N] -> como mucho N imágenes de train de esa fuente (muestreo fijo, semilla 0)

Controles (se informa de todo lo descartado):
  - clases que no encajan en las nuestras -> fuera (p. ej. 'tire flat')
  - id de clase fuera del rango del data.yaml de la fuente -> etiqueta descartada
  - coordenadas fuera de [0,1] o cajas degeneradas (< 0,2 % del lado) -> descartadas
  - imagen de una fuente de "solo coches dañados" que se queda sin cajas -> fuera
    (una etiqueta vacía en una foto con daño enseña que el daño "no existe")
  - duplicados (hash perceptual) entre fuentes y entre train/val -> fuera
  - imágenes casi idénticas a fotogramas de los vídeos de EVALUACIÓN -> fuera
"""
import argparse
import random
import shutil
from pathlib import Path

import cv2
import numpy as np
import yaml

from rodi_damage.zonas import TIPOS

MAPA = [
    ("shatter", "cristal_roto"), ("glass", "cristal_roto"), ("windshield", "cristal_roto"),
    ("lamp", "optica_deteriorada"), ("headlight", "optica_deteriorada"), ("light", "optica_deteriorada"),
    ("tire", None), ("tyre", None),
    ("rim", "llanta_rascada"), ("wheel", "llanta_rascada"),
    ("dent", "abolladura"), ("deform", "abolladura"),
    ("crack", "grieta"), ("broken", "grieta"), ("tear", "grieta"),
    ("scratch", "rayada"), ("scrape", "rayada"), ("rayon", "rayada"), ("rayad", "rayada"),
    ("abolladura", "abolladura"),
    ("chip", "picotazo"), ("paint", "pintura_deteriorada"), ("rust", "pintura_deteriorada"),
    ("missing", "pieza_faltante"),
]


def traducir(nombre: str):
    n = str(nombre).lower().replace("_", "-")
    if n in TIPOS:
        return n
    for clave, destino in MAPA:
        if clave in n:
            return destino
    return None


def dhash(img, n=8) -> int:
    g = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (n + 1, n))
    bits = (g[:, 1:] > g[:, :-1]).flatten()
    return int("".join("1" if b else "0" for b in bits), 2)


def cerca(h, conjunto, umbral=6):
    return any(bin(h ^ o).count("1") <= umbral for o in conjunto)


def hashes_videos(videos, paso_s=0.5):
    hs = []
    for v in videos:
        cap = cv2.VideoCapture(str(v)); cap.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)
        fps = cap.get(cv2.CAP_PROP_FPS) or 30; paso = int(fps * paso_s); i = 0
        while cap.grab():
            if i % paso == 0:
                ok, im = cap.retrieve()
                if ok:
                    hs.append(dhash(im))
            i += 1
    return hs


def leer_etiquetas(lbl: Path, mapa: dict, nc: int, inf: dict):
    lineas = []
    if not lbl.exists():
        return lineas
    for ln in lbl.read_text().split("\n"):
        p = ln.split()
        if not p:
            continue
        try:
            c = int(float(p[0])); v = list(map(float, p[1:]))
        except ValueError:
            inf["linea_rota"] += 1; continue
        if c < 0 or c >= nc:
            inf["clase_fuera_rango"] += 1; continue
        if c not in mapa:
            inf["clase_descartada"] += 1; continue
        if len(v) > 4:                       # polígono -> caja
            xs, ys = v[0::2], v[1::2]
            x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
            v = [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0]
        if len(v) != 4:
            inf["linea_rota"] += 1; continue
        x, y, w, h = v
        if not (0 <= x <= 1 and 0 <= y <= 1 and 0.002 < w <= 1 and 0.002 < h <= 1):
            inf["caja_imposible"] += 1; continue
        lineas.append(f"{mapa[c]} {x:.5f} {y:.5f} {w:.5f} {h:.5f}")
    return lineas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--externos", nargs="*", default=[])
    ap.add_argument("--propios", default=None)
    ap.add_argument("--repetir-propios", type=int, default=3)
    ap.add_argument("--eval-videos", nargs="*", default=[])
    ap.add_argument("--negativos", nargs="*", default=[],
                    help="carpeta[:N] con fotos de coches SIN daños (p. ej. Stanford Cars): entran sin cajas")
    ap.add_argument("--max-val", type=int, default=250)
    ap.add_argument("--salida", default="datasets/danos")
    a = ap.parse_args()
    random.seed(0)

    out = Path(a.salida)
    if out.exists():
        shutil.rmtree(out)
    for s in ("train", "val"):
        (out / s / "images").mkdir(parents=True)
        (out / s / "labels").mkdir(parents=True)

    h_eval = hashes_videos(a.eval_videos)
    print(f"hashes de vídeos de evaluación: {len(h_eval)}")
    vistos: list[int] = []
    informe = {}

    def anadir(img_path, lineas, split, prefijo, inf, exigir_cajas):
        im = cv2.imread(str(img_path))
        if im is None:
            inf["imagen_rota"] += 1; return
        if exigir_cajas and not lineas:
            inf["sin_cajas"] += 1; return
        h = dhash(im)
        if h_eval and cerca(h, h_eval):
            inf["parecida_a_eval"] += 1; return
        if cerca(h, vistos, 3):
            inf["duplicada"] += 1; return
        vistos.append(h)
        nombre = f"{prefijo}_{img_path.stem}"[:120]
        cv2.imwrite(str(out / split / "images" / f"{nombre}.jpg"), im)
        (out / split / "labels" / f"{nombre}.txt").write_text("\n".join(lineas))
        inf[f"ok_{split}"] += 1
        inf[f"cajas_{split}"] += len(lineas)

    for k, spec in enumerate(a.externos):
        ruta, _, lim = spec.partition(":")
        ext = Path(ruta)
        cfg = yaml.safe_load((ext / "data.yaml").read_text())
        nombres = cfg["names"] if isinstance(cfg["names"], list) else [cfg["names"][i] for i in sorted(cfg["names"])]
        mapa = {}
        for i, n in enumerate(nombres):
            t = traducir(n)
            print(f"  {ext.name}: '{n}' -> {t or '(descartada)'}")
            if t:
                mapa[i] = TIPOS.index(t)
        inf = informe.setdefault(ext.name, {x: 0 for x in (
            "ok_train", "ok_val", "cajas_train", "cajas_val", "sin_cajas", "clase_descartada",
            "clase_fuera_rango", "caja_imposible", "linea_rota", "imagen_rota", "duplicada", "parecida_a_eval")})
        for split_src, split_dst in (("train", "train"), ("valid", "val"), ("test", "val")):
            d = ext / split_src / "images"
            if not d.exists():
                continue
            imgs = sorted(x for x in d.iterdir() if x.suffix.lower() in (".jpg", ".jpeg", ".png"))
            random.shuffle(imgs)
            if split_dst == "train" and lim:
                imgs = imgs[:int(lim)]
            if split_dst == "val":
                imgs = imgs[:a.max_val]
            for img in imgs:
                lineas = leer_etiquetas(ext / split_src / "labels" / f"{img.stem}.txt", mapa, len(nombres), inf)
                anadir(img, lineas, split_dst, f"e{k}", inf, exigir_cajas=True)

    for k, spec in enumerate(a.negativos):
        ruta, _, lim = spec.partition(":")
        imgs = sorted(Path(ruta).rglob("*.jpg"))
        random.shuffle(imgs)
        imgs = imgs[:int(lim)] if lim else imgs
        inf = informe.setdefault(f"negativos_{Path(ruta).name}", {x: 0 for x in (
            "ok_train", "ok_val", "cajas_train", "cajas_val", "sin_cajas", "imagen_rota", "duplicada", "parecida_a_eval")})
        for img in imgs:
            anadir(img, [], "train", f"n{k}", inf, exigir_cajas=False)

    if a.propios:
        inf = informe.setdefault("rodi_propios", {x: 0 for x in (
            "ok_train", "ok_val", "cajas_train", "cajas_val", "sin_cajas", "clase_descartada",
            "clase_fuera_rango", "caja_imposible", "linea_rota", "imagen_rota", "duplicada", "parecida_a_eval")})
        ident = {i: i for i in range(len(TIPOS))}
        for img in sorted((Path(a.propios) / "images").glob("*.jpg")):
            lineas = leer_etiquetas(Path(a.propios) / "labels" / f"{img.stem}.txt", ident, len(TIPOS), inf)
            for r in range(a.repetir_propios):   # pocos y valiosos: se repiten (las aumentaciones los varían)
                im = cv2.imread(str(img))
                nombre = f"rodi{r}_{img.stem}"
                cv2.imwrite(str(out / "train" / "images" / f"{nombre}.jpg"), im)
                (out / "train" / "labels" / f"{nombre}.txt").write_text("\n".join(lineas))
            inf["ok_train"] += 1
            inf["cajas_train"] += len(lineas)

    (out / "data.yaml").write_text(yaml.safe_dump({
        "path": str(out.resolve()), "train": "train/images", "val": "val/images",
        "names": {i: t for i, t in enumerate(TIPOS)},
    }, allow_unicode=True, sort_keys=False))

    print("\nINFORME")
    for fuente, inf in informe.items():
        print(f"  {fuente}: " + ", ".join(f"{k}={v}" for k, v in inf.items() if v))
    cont = np.zeros(len(TIPOS), int)
    for f in (out / "train" / "labels").glob("*.txt"):
        for ln in f.read_text().split("\n"):
            if ln.strip():
                cont[int(ln.split()[0])] += 1
    print("  cajas por clase (train): " + ", ".join(f"{t}={c}" for t, c in zip(TIPOS, cont)))
    print(f"-> {out / 'data.yaml'}")


if __name__ == "__main__":
    main()
