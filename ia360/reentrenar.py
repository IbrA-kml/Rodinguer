"""Reentrenar (afinar) el detector de daños SIN fugas: dejando un vídeo de Rodi fuera.

  python reentrenar.py preparar --fuera bea --videos ~/rodi/videos360 --publico ext/alihassan \
      --negativos captura1.mov captura2.mov --salida ~/rodi/ia360eval/ds
  python reentrenar.py entrenar --fuera bea --salida ~/rodi/ia360eval/ds --epochs 20 --imgsz 768

Pliegues válidos: solo bea y elisenda. El danos.pt original ya vio fotogramas de angel, jordi y
sergi (anotaciones_rodi.json), así que afinarlo y medir en esos tres no sería una medida limpia.

Datos de cada pliegue (nunca del vídeo que se deja fuera):
  - Rodi, positivos: cajas a mano de anotaciones_rodi.json + anotaciones_eval.json de los OTROS 4 vídeos (x3).
  - Rodi, negativos: fotogramas que el PDF da sin daños ("negativos"/"limpios") de los otros 4.
  - Negativos difíciles: fotogramas cada 0,5 s de vídeos 360 grabados en directo con la demo
    (coches sanos, de noche/atardecer: reflejos, juntas, hojas). No son vídeos de evaluación.
  - Público (para no olvidar lo aprendido): alihassan-9/Automotive-Anomaly-Detection, CC BY 4.0.
  - Público, rico en abolladuras: Kaggle shubhammkumaar/car-damage-parts-detection (MIT, LabelMe), x2.
  - Control anti-fuga: se descarta cualquier imagen casi idéntica (dHash) a un fotograma del vídeo fuera.
"""
import argparse
import json
import random
import shutil
import sys
from pathlib import Path

import cv2
import yaml

R = Path(__file__).parent
sys.path.insert(0, str(R))
from importar_anotaciones import frame  # noqa: E402
from preparar_danos import cerca, dhash, hashes_videos, traducir  # noqa: E402
from rodi_damage.zonas import TIPOS  # noqa: E402

PLIEGUES_LIMPIOS = ["bea", "elisenda"]


def _anotaciones():
    out = {}
    for f in ("anotaciones_rodi.json", "anotaciones_eval.json"):
        d = json.loads((R / f).read_text())
        d.pop("_doc", None)
        for coche, items in d.items():
            o = out.setdefault(coche, {"pos": [], "neg": []})
            for t, cajas in items.items():
                if t in ("negativos", "limpios"):
                    o["neg"] += [float(x) for x in cajas]
                else:
                    o["pos"].append((float(t), cajas))
    return out


def _guardar(dst, nombre, img, lineas):
    cv2.imwrite(str(dst / "images" / f"{nombre}.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
    (dst / "labels" / f"{nombre}.txt").write_text("\n".join(lineas))


def _yolo(c, x0, y0, x1, y1):
    return f"{TIPOS.index(c)} {(x0 + x1) / 2:.4f} {(y0 + y1) / 2:.4f} {x1 - x0:.4f} {y1 - y0:.4f}"


def cmd_preparar(a):
    fuera = a.fuera
    ds = Path(a.salida) / f"pliegue_{fuera}"
    if ds.exists():
        shutil.rmtree(ds)
    for s in ("train", "val"):
        for k in ("images", "labels"):
            (ds / s / k).mkdir(parents=True)
    hs_fuera = hashes_videos([Path(a.videos) / f"{fuera}.mp4"], paso_s=0.25)
    inf = {"rodi_pos": 0, "rodi_cajas": 0, "rodi_neg": 0, "negativos_directo": 0, "publico_train": 0,
           "publico_val": 0, "descartadas_por_parecido_al_video_fuera": 0, "publico_cajas_sin_clase": 0}
    tr = ds / "train"

    def ok(img):
        if cerca(dhash(img), hs_fuera):
            inf["descartadas_por_parecido_al_video_fuera"] += 1
            return False
        return True

    # 1) Rodi: los otros 4 vídeos
    usados = []
    for coche, d in _anotaciones().items():
        if coche == fuera:
            continue
        usados.append(coche)
        video = Path(a.videos) / f"{coche}.mp4"
        for t, cajas in d["pos"]:
            img = frame(video, t)
            if not ok(img):
                continue
            for k in range(a.repetir):
                _guardar(tr, f"rodi_{coche}_{t:06.2f}_{k}", img, [_yolo(*c) for c in cajas])
            inf["rodi_pos"] += 1
            inf["rodi_cajas"] += len(cajas)
        for t in d["neg"]:
            img = frame(video, t)
            if ok(img):
                _guardar(tr, f"rodineg_{coche}_{t:06.2f}", img, [])
                inf["rodi_neg"] += 1

    # 2) Negativos difíciles: vídeos grabados en directo con la demo (coches sanos)
    for n, v in enumerate(a.negativos):
        cap = cv2.VideoCapture(str(v))
        cap.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)
        fps = cap.get(cv2.CAP_PROP_FPS) or 30
        paso, i = max(1, int(fps * a.paso_negativos)), 0
        while cap.grab():
            if i % paso == 0:
                okr, img = cap.retrieve()
                if okr and ok(img):
                    _guardar(tr, f"directo{n}_{i:05d}", img, [])
                    inf["negativos_directo"] += 1
            i += 1

    # 3) Público (alihassan, CC BY 4.0): cajas desde polígonos, clases traducidas a las nuestras
    if a.publico:
        base = next(Path(a.publico).rglob("data.yaml")).parent
        names = yaml.safe_load((base / "data.yaml").read_text())["names"]
        names = list(names.values()) if isinstance(names, dict) else names
        mapa = {i: traducir(n) for i, n in enumerate(names)}
        inf["publico_clases"] = {n: mapa[i] for i, n in enumerate(names)}
        for split, dst, clave in (("train", tr, "publico_train"), ("valid", ds / "val", "publico_val"),
                                  ("test", ds / "val", "publico_val")):
            for im in sorted((base / split / "images").glob("*")):
                lbl = base / split / "labels" / f"{im.stem}.txt"
                lineas = []
                for ln in (lbl.read_text().split("\n") if lbl.exists() else []):
                    p = ln.split()
                    if len(p) < 5:
                        continue
                    c = mapa.get(int(p[0]))
                    if c is None:
                        inf["publico_cajas_sin_clase"] += 1
                        continue
                    xy = [float(x) for x in p[1:]]
                    if len(xy) == 4:
                        cx, cy, w, h = xy
                        x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
                    else:
                        xs, ys = xy[0::2], xy[1::2]
                        x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
                    x0, y0, x1, y1 = (min(max(v, 0.0), 1.0) for v in (x0, y0, x1, y1))
                    if x1 - x0 > 0.002 and y1 - y0 > 0.002:
                        lineas.append(_yolo(c, x0, y0, x1, y1))
                img = cv2.imread(str(im))
                if img is None or not lineas or not ok(img):
                    continue
                _guardar(dst, f"pub_{split}_{im.stem[:60]}", img, lineas)
                inf[clave] += 1

    # 4) LabelMe con la imagen embebida (Kaggle shubhammkumaar/car-damage-parts-detection, MIT):
    #    "dent - front bumper" -> abolladura, "scratch - door" -> rayada... (traducir de preparar_danos)
    for d in a.labelme:
        import base64
        import numpy as np
        inf.setdefault("labelme_imagenes", 0)
        inf.setdefault("labelme_clases", {})
        for f in sorted(Path(d).rglob("*.json")):
            j = json.loads(f.read_text())
            if not j.get("imageData"):
                continue
            img = cv2.imdecode(np.frombuffer(base64.b64decode(j["imageData"]), np.uint8), cv2.IMREAD_COLOR)
            if img is None or not ok(img):
                continue
            H, W = img.shape[:2]
            lineas = []
            for sh in j.get("shapes", []):
                c = traducir(" ".join(sh["label"].split()))
                inf["labelme_clases"][" ".join(sh["label"].split())] = c
                if c is None or len(sh.get("points", [])) < 2:
                    continue
                xs, ys = [q[0] / W for q in sh["points"]], [q[1] / H for q in sh["points"]]
                x0, y0, x1, y1 = (min(max(v, 0.0), 1.0) for v in (min(xs), min(ys), max(xs), max(ys)))
                if x1 - x0 > 0.002 and y1 - y0 > 0.002:
                    lineas.append(_yolo(c, x0, y0, x1, y1))
            if lineas:
                for k in range(a.repetir_labelme):
                    _guardar(tr, f"lm_{f.stem}_{k}", img, lineas)
                inf["labelme_imagenes"] += 1

    names = {i: n for i, n in enumerate(TIPOS)}
    (ds / "data.yaml").write_text(yaml.safe_dump({"path": str(ds.resolve()), "train": "train/images",
                                                  "val": "val/images", "names": names}))
    inf.update({"video_fuera": fuera, "videos_rodi_usados": sorted(usados), "repetir_rodi": a.repetir,
                "negativos_directo_fuentes": [Path(v).name for v in a.negativos]})
    (ds / "composicion.json").write_text(json.dumps(inf, ensure_ascii=False, indent=1))
    print(json.dumps(inf, ensure_ascii=False, indent=1))


def cmd_entrenar(a):
    from ultralytics import YOLO
    ds = Path(a.salida) / f"pliegue_{a.fuera}"
    m = YOLO(str(R / "modelos" / "danos.pt"))
    res = m.train(data=str(ds / "data.yaml"), imgsz=a.imgsz, epochs=a.epochs, batch=a.batch, device=a.device,
                  seed=0, deterministic=True, project=str(Path(a.salida) / "runs"), name=f"v2_{a.fuera}",
                  exist_ok=True, freeze=a.freeze, lr0=a.lr0, lrf=0.1, warmup_epochs=1, patience=0,
                  mosaic=1.0, close_mosaic=max(1, a.epochs // 5), scale=0.5, hsv_v=0.5, fliplr=0.5,
                  workers=2, plots=False, val=True, amp=False)
    # pesos de la ÚLTIMA época (fijas de antemano): elegir por el val no mira el vídeo fuera, pero así
    # ni siquiera hay elección
    last = Path(res.save_dir) / "weights" / "last.pt"
    dst = Path(a.salida) / f"danos_v2_{a.fuera}.pt"
    shutil.copy(last, dst)
    print("pesos ->", dst)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("preparar")
    p.add_argument("--fuera", required=True, help="vídeo que NO se usa (se evalúa en él); 'ninguno' = todos")
    p.add_argument("--videos", required=True)
    p.add_argument("--publico")
    p.add_argument("--negativos", nargs="*", default=[])
    p.add_argument("--labelme", nargs="*", default=[], help="carpetas LabelMe con imageData (abolladuras)")
    p.add_argument("--repetir-labelme", type=int, default=2)
    p.add_argument("--paso-negativos", type=float, default=0.5)
    p.add_argument("--repetir", type=int, default=3)
    p.add_argument("--salida", required=True)
    e = sub.add_parser("entrenar")
    e.add_argument("--fuera", required=True)
    e.add_argument("--salida", required=True)
    e.add_argument("--epochs", type=int, default=20)
    e.add_argument("--imgsz", type=int, default=768)
    e.add_argument("--batch", type=int, default=8)
    e.add_argument("--freeze", type=int, default=10)
    e.add_argument("--lr0", type=float, default=0.002)
    e.add_argument("--device", default="mps")
    a = ap.parse_args()
    {"preparar": cmd_preparar, "entrenar": cmd_entrenar}[a.cmd](a)


if __name__ == "__main__":
    main()
