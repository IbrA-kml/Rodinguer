"""Compara las variantes con datos que NINGUNA ha visto en entrenamiento.

  python comparar.py

1. Daños, por cajas: mAP sobre el val de alihassan (Roboflow CC BY 4.0).
   El val de CarDD NO se usa para comparar: la variante A parte de pesos entrenados
   en CarDD y saldría inflada.
2. Piezas: mAP sobre el split de TEST de carparts-seg (ninguno de los dos lo usó).
3. Extremo a extremo: pipeline completo sobre bea y elisenda (coches apartados) y
   aciertos por zona contra los PDFs de Rodi (evaluar.py).
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import yaml

R = Path(__file__).parent
DANOS = {"A_cardd": R / "modelos/danos_A_cardd.pt", "B_coco": R / "modelos/danos_B_coco.pt",
         "A2_negativos": R / "modelos/danos_A2_negativos.pt", "A3_control": R / "modelos/danos_A3_control.pt"}
LIMPIOS = R / "ext/stanford_test"     # coches sanos que NO se usan en entrenamiento
PIEZAS = {"A_captiveon": R / "pesos_base/parts_captiveon.pt", "B_propio": R / "modelos/piezas_propio.pt"}
EVAL_VIDEOS = ["bea", "elisenda"]


def set_eval_alihassan():
    d = R / "datasets/eval_alihassan"
    if d.exists():
        shutil.rmtree(d)
    for s in ("images", "labels"):
        (d / s).mkdir(parents=True)
    src = R / "datasets/danos/val"
    for im in (src / "images").glob("e1_*"):
        shutil.copy(im, d / "images" / im.name)
        shutil.copy(src / "labels" / f"{im.stem}.txt", d / "labels" / f"{im.stem}.txt")
    names = yaml.safe_load((R / "datasets/danos/data.yaml").read_text())["names"]
    (d / "data.yaml").write_text(yaml.safe_dump({"path": str(d.resolve()), "train": "images", "val": "images", "names": names}))
    return d / "data.yaml"


def iou(a, b):
    x0, y0 = max(a[0], b[0]), max(a[1], b[1]); x1, y1 = min(a[2], b[2]), min(a[3], b[3])
    i = max(0, x1 - x0) * max(0, y1 - y0)
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i + 1e-9)


def eval_rodi(modelo, conf=0.15, umbral_iou=0.2):
    """Detección de daños sobre fotogramas de bea/elisenda anotados a mano (anotaciones_eval.json).
    Sin tener en cuenta el tipo (las cajas a mano son aproximadas): recall de daños y
    falsos positivos por fotograma limpio."""
    import json as _j
    sys.path.insert(0, str(R))
    from importar_anotaciones import frame
    A = _j.loads((R / "anotaciones_eval.json").read_text()); A.pop("_doc")
    enc = tot = fp_limpio = n_limpio = fp_danado = 0
    for coche, d in A.items():
        for t, cajas in d.items():
            ts = [(float(x), None) for x in cajas] if t == "limpios" else [(float(t), cajas)]
            for tt, cj in ts:
                im = frame(R / f"videos/{coche}.mp4", tt)
                r = modelo.predict(im, imgsz=512, conf=conf, verbose=False, device="cpu")[0]
                pred = r.boxes.xyxyn.cpu().numpy().tolist()
                if cj is None:
                    n_limpio += 1; fp_limpio += len(pred); continue
                usados = set()
                for c in cj:
                    tot += 1
                    m = [i for i, p in enumerate(pred) if iou(c[1:], p) >= umbral_iou and i not in usados]
                    if m:
                        enc += 1; usados.add(m[0])
                fp_danado += len(pred) - len(usados)
    return {"recall_danos": f"{enc}/{tot}", "fp_por_frame_limpio": round(fp_limpio / max(n_limpio, 1), 2),
            "fp_en_frames_con_dano": fp_danado}


def fp_limpios(modelo, umbral=0.3):
    """Falsos positivos sobre coches sanos (Stanford Cars, split de test, no usado al entrenar)."""
    from rodi_damage.pipeline import UMBRAL_CLASE
    fs = sorted(str(x) for x in LIMPIOS.glob("*.jpg"))
    n_img = n_det = 0
    for i in range(0, len(fs), 16):
        for r in modelo.predict(fs[i:i + 16], imgsz=512, conf=umbral, verbose=False, device="cpu"):
            k = sum(1 for c, p in zip(r.boxes.cls, r.boxes.conf) if float(p) >= UMBRAL_CLASE.get(r.names[int(c)], umbral))
            n_det += k; n_img += k > 0
    return {"coches_sanos_con_falso": f"{100 * n_img / max(len(fs), 1):.0f} %", "falsos_por_coche": round(n_det / max(len(fs), 1), 2)}


def main():
    from ultralytics import YOLO
    res = {"danos_cajas": {}, "danos_rodi": {}, "piezas": {}, "extremo_a_extremo": {}}

    data = set_eval_alihassan()
    for n, p in DANOS.items():
        if p.exists():
            m = YOLO(str(p)).val(data=str(data), imgsz=512, batch=8, device="cpu", verbose=False, plots=False)
            res["danos_cajas"][n] = {"mAP50": round(float(m.box.map50), 3), "mAP50-95": round(float(m.box.map), 3),
                                     "precision": round(float(m.box.mp), 3), "recall": round(float(m.box.mr), 3)}
            print("daños", n, res["danos_cajas"][n])
            res["danos_rodi"][n] = eval_rodi(YOLO(str(p)))
            res.setdefault("danos_coches_sanos", {})[n] = fp_limpios(YOLO(str(p)))
            print("coches sanos", n, res["danos_coches_sanos"][n])
            print("daños en Rodi (bea+elisenda)", n, res["danos_rodi"][n])

    solo_danos = "--solo-danos" in sys.argv
    for n, p in ({} if solo_danos else PIEZAS).items():
        if p.exists():
            m = YOLO(str(p)).val(data="carparts-seg.yaml", split="test", imgsz=416, batch=8, device="cpu", verbose=False, plots=False)
            res["piezas"][n] = {"box_mAP50": round(float(m.box.map50), 3), "mask_mAP50": round(float(m.seg.map50), 3)}
            print("piezas", n, res["piezas"][n])

    for dn, dp in DANOS.items():
        for pn, pp in ({"A_captiveon": PIEZAS["A_captiveon"]} if solo_danos else PIEZAS).items():
            if not (dp.exists() and pp.exists()):
                continue
            combo = f"danos_{dn}+piezas_{pn}"
            mod = R / "comparativa" / combo / "modelos"
            mod.mkdir(parents=True, exist_ok=True)
            for src, dst in ((R / "modelos/vistas.pt", "vistas.pt"), (dp, "danos.pt"), (pp, "piezas.pt")):
                shutil.copy(src, mod / dst)
            out = R / "comparativa" / combo / "out"
            subprocess.run([sys.executable, "-m", "rodi_damage", *[str(R / f"videos/{v}.mp4") for v in EVAL_VIDEOS],
                            "-o", str(out), "--modelos", str(mod), "--imgsz", "512"], check=True, cwd=R)
            ev = subprocess.run([sys.executable, str(R / "evaluar.py"), str(out), str(R / "gt")], capture_output=True, text=True, cwd=R).stdout
            ev_sl = subprocess.run([sys.executable, str(R / "evaluar.py"), str(out), str(R / "gt"), "--ignorar-lado"], capture_output=True, text=True, cwd=R).stdout
            res["extremo_a_extremo"][combo] = {"con_lado": ev.strip().splitlines()[-1], "sin_lado": ev_sl.strip().splitlines()[-1],
                                               "detalle": [l for l in ev.splitlines() if l.startswith(tuple(EVAL_VIDEOS))]}
            print(combo, res["extremo_a_extremo"][combo]["con_lado"])

    (R / "comparativa").mkdir(exist_ok=True)
    (R / "comparativa/resultados.json").write_text(json.dumps(res, ensure_ascii=False, indent=2))
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
