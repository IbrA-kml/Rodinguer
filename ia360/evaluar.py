"""Compara fichas generadas con la referencia (gt/*.json, sacada de los PDFs de Rodi).

  python evaluar.py out/ gt/
  python evaluar.py out/ gt/ --ignorar-lado     # para ver cuánto falla solo por izq/dch
  python evaluar.py out/ gt/ --sin-tiempo       # regla antigua (solo zona)

REGLA DE EMPAREJAMIENTO (fija; no cambiarla entre experimentos):
  Una predicción acierta un daño de referencia si
    1. su `zona` está en las `zonas` aceptadas de ese daño (con lado; izquierda = conductor), y
    2. su tramo `t_video`, ampliado TOL_S segundos por cada lado, se solapa con alguno de los
       tramos `t` del daño (sacados de las fichas .txt; `t: null` = se ve en todo el vídeo).
  Modo "zona+tipo": además el `tipo` principal de la predicción ha de estar en `tipos` del daño.
  Emparejamiento 1 a 1 de cardinalidad máxima (cada predicción cubre como mucho un daño y
  al revés). Predicciones sin pareja = falsos positivos; daños sin pareja = no encontrados.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from rodi_damage.zonas import sin_lado  # noqa: E402

TOL_S = 2.0


def compatible(p, r, por_tipo=False, ignorar_lado=False, con_tiempo=True, tol=TOL_S):
    norm = sin_lado if ignorar_lado else (lambda z: z)
    if norm(p["zona"]) not in {norm(z) for z in r["zonas"]}:
        return False
    if con_tiempo and r.get("t"):
        a, b = p["t_video"][0] - tol, p["t_video"][1] + tol
        if not any(a <= t1 and t0 <= b for t0, t1 in r["t"]):
            return False
    if por_tipo and r.get("tipos") and p["tipo"] not in r["tipos"]:
        return False
    return True


def emparejar(pred, ref, **kw):
    """Emparejamiento bipartito de cardinalidad máxima (Kuhn). Devuelve [(i_pred, j_ref)]."""
    orden = sorted(range(len(pred)), key=lambda i: -pred[i].get("confianza", 0))
    adj = {i: [j for j in range(len(ref)) if compatible(pred[i], ref[j], **kw)] for i in orden}
    dueno = {}

    def aumentar(i, vistos):
        for j in adj[i]:
            if j in vistos:
                continue
            vistos.add(j)
            if j not in dueno or aumentar(dueno[j], vistos):
                dueno[j] = i
                return True
        return False

    for i in orden:
        aumentar(i, set())
    return sorted((i, j) for j, i in dueno.items())


def evaluar_video(pred, ref, **kw):
    pares = emparejar(pred, ref, **kw)
    ip = {i for i, _ in pares}
    jr = {j for _, j in pares}
    out = {"tp": len(pares), "fp": len(pred) - len(pares), "fn": len(ref) - len(pares),
           "gt_clase": {}, "pred_clase": {},
           "perdidos": [ref[j].get("nota", "") for j in range(len(ref)) if j not in jr]}
    for j, r in enumerate(ref):
        c = out["gt_clase"].setdefault(r.get("clase", "?"), [0, 0])   # [encontrados, total]
        c[0] += j in jr
        c[1] += 1
    for i, p in enumerate(pred):
        c = out["pred_clase"].setdefault(p["tipo"], [0, 0])           # [aciertos, predichos]
        c[0] += i in ip
        c[1] += 1
    return out


def prf(tp, fp, fn):
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def cargar_gt(gt_dir):
    return {g.stem: json.loads(g.read_text())["danos"] for g in sorted(Path(gt_dir).glob("*.json"))}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("salida")
    ap.add_argument("gt")
    ap.add_argument("--ignorar-lado", action="store_true")
    ap.add_argument("--sin-tiempo", action="store_true")
    ap.add_argument("--por-tipo", action="store_true")
    a = ap.parse_args()
    kw = dict(ignorar_lado=a.ignorar_lado, con_tiempo=not a.sin_tiempo, por_tipo=a.por_tipo)

    tp = fp = fn = 0
    for clave, ref in cargar_gt(a.gt).items():
        cand = [c for c in Path(a.salida).glob("*/ficha.json") if c.parent.name.endswith(clave)]
        if not cand:
            print(f"{clave:10s} sin ficha generada")
            continue
        pred = json.loads(cand[0].read_text())["danos"]
        e = evaluar_video(pred, ref, **kw)
        tp, fp, fn = tp + e["tp"], fp + e["fp"], fn + e["fn"]
        print(f"{clave:10s} ref={len(ref):2d} pred={len(pred):2d} aciertos={e['tp']:2d}"
              + (f"  | no encontrados: {', '.join(e['perdidos'])}" if e["perdidos"] else ""))
    p, r, f1 = prf(tp, fp, fn)
    print(f"\nTOTAL  precisión={p:.2f}  recall={r:.2f}  F1={f1:.2f}  (tp={tp} fp={fp} fn={fn})")


if __name__ == "__main__":
    main()
