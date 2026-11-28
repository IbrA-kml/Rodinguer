"""Compara fichas generadas con la referencia (gt/*.json, sacada de los PDFs).

  python evaluar.py out/ gt/
  python evaluar.py out/ gt/ --ignorar-lado     # para ver cuánto falla solo por izq/dch

Emparejamiento 1 a 1: una predicción acierta un daño de referencia si su zona
está entre las zonas aceptadas de ese daño. Primero se emparejan las
predicciones más confiadas.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from rodi_damage.zonas import sin_lado  # noqa: E402


def emparejar(pred, ref, ignorar_lado):
    norm = sin_lado if ignorar_lado else (lambda z: z)
    libres = list(range(len(ref)))
    aciertos = []
    for p in sorted(pred, key=lambda d: -d["confianza"]):
        for j in libres:
            if norm(p["zona"]) in {norm(z) for z in ref[j]["zonas"]}:
                aciertos.append((p, ref[j]))
                libres.remove(j)
                break
    return aciertos, [ref[j] for j in libres]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("salida")
    ap.add_argument("gt")
    ap.add_argument("--ignorar-lado", action="store_true")
    a = ap.parse_args()

    tp = fp = fn = 0
    for g in sorted(Path(a.gt).glob("*.json")):
        clave = g.stem
        cand = [c for c in Path(a.salida).glob("*/ficha.json") if c.parent.name.endswith(clave)]
        if not cand:
            print(f"{clave:10s} sin ficha generada")
            continue
        ref = json.loads(g.read_text())["danos"]
        pred = json.loads(cand[0].read_text())["danos"]
        ok, perdidos = emparejar(pred, ref, a.ignorar_lado)
        tp += len(ok)
        fp += len(pred) - len(ok)
        fn += len(perdidos)
        print(f"{clave:10s} ref={len(ref):2d} pred={len(pred):2d} aciertos={len(ok):2d}"
              + (f"  | no encontrados: {', '.join(r['nota'] for r in perdidos)}" if perdidos else ""))
    p = tp / (tp + fp) if tp + fp else 0
    r = tp / (tp + fn) if tp + fn else 0
    f1 = 2 * p * r / (p + r) if p + r else 0
    print(f"\nTOTAL  precisión={p:.2f}  recall={r:.2f}  F1={f1:.2f}  (tp={tp} fp={fp} fn={fn})")


if __name__ == "__main__":
    main()
