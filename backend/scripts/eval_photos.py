"""Evalúa ``analyze_photo`` contra la verdad de ``data/rodi/eval_photos/truth.json``.

    python scripts/eval_photos.py [--dir data/rodi/eval_photos] [--only nex_] [--json out.json]

Criterios (por imagen):
* medida ``legible``: acierto si anchura, perfil, construcción, llanta (y prefijo) coinciden.
  El índice de carga y la velocidad se cuentan aparte cuando la verdad los tiene.
* medida ``partial``: vale ``None`` o la medida correcta; una medida distinta es un error (inventada).
* medida ``none``: cualquier medida devuelta es un error.
* DOT ``legible``: semana y año correctos (y el código si se ve entero). ``partial``: semana/año.
* marca: acierto si coincide; una marca distinta devuelta en cualquier imagen es un error.
Los datos son privados de Rodi: este script no copia ni sube nada.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

import cv2

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from ai.tires.photo_reader import analyze_photo  # noqa: E402

SIZE_RE = re.compile(r"^(?P<prefix>P|LT|ST|T)?(?P<w>\d{3})/(?P<a>\d{2})(?P<c>ZR|R|D|B)(?P<r>\d{2})"
                     r"(?:\s+(?P<li>\d{2,3})(?P<sp>[A-Z]))?$")


def parse_truth_size(s: str | None) -> dict | None:
    if not s:
        return None
    m = SIZE_RE.match(s.replace(" ", " ").strip())
    assert m, s
    return {"prefix": m["prefix"], "width": int(m["w"]), "aspect": int(m["a"]), "construction": m["c"],
            "rim": int(m["r"]), "load_index": int(m["li"]) if m["li"] else None, "speed": m["sp"]}


def core(s: dict | None):
    if not s:
        return None
    return (s.get("prefix") or None, s.get("width"), s.get("aspect"), s.get("construction"), s.get("rim"))


def fmt_size(s: dict | None) -> str:
    if not s:
        return "-"
    return s.get("text") or str(core(s))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=str(BACKEND / "data" / "rodi" / "eval_photos"))
    ap.add_argument("--only", default="", help="prefijo de id para filtrar")
    ap.add_argument("--tires", default="", help="lista de neumáticos (coma) para filtrar")
    ap.add_argument("--json", default="")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()
    d = Path(args.dir)
    truth = json.loads((d / "truth.json").read_text())
    if args.only:
        truth = [t for t in truth if t["id"].startswith(args.only)]
    if args.tires:
        keep = set(args.tires.split(","))
        truth = [t for t in truth if t["tire"] in keep]

    analyze_photo(cv2.imread(str(d / truth[0]["file"])))  # calentamiento (carga de modelos)
    st = {k: 0 for k in ("size_ok", "size_n", "size_bad", "svc_ok", "svc_n", "dot_ok", "dot_n", "dot_bad",
                         "brand_ok", "brand_n", "brand_bad", "kind_ok")}
    times, rows = [], []
    for t in truth:
        img = cv2.imread(str(d / t["file"]))
        t0 = time.perf_counter()
        out = analyze_photo(img)
        ms = (time.perf_counter() - t0) * 1000
        times.append(ms)
        exp = parse_truth_size(t["size"])
        got = out.get("size")
        verdict = []
        # --- medida
        if t["size_status"] == "legible":
            st["size_n"] += 1
            ok = got is not None and core(got) == core(exp)
            st["size_ok"] += ok
            if got is not None and not ok:
                st["size_bad"] += 1
            verdict.append("MEDIDA_OK" if ok else ("MEDIDA_MAL" if got else "medida_falta"))
            if exp["load_index"] is not None:
                st["svc_n"] += 1
                st["svc_ok"] += bool(got and got.get("load_index") == exp["load_index"]
                                     and got.get("speed") == exp["speed"])
        elif got is not None:
            if t["size_status"] == "partial" and exp and core(got) == core(exp):
                verdict.append("medida_ok(parcial)")
            else:
                st["size_bad"] += 1
                verdict.append("MEDIDA_INVENTADA")
        # --- DOT
        gd = out.get("dot")
        if t["dot_status"] in ("legible", "partial") and t["dot"]:
            td = t["dot"]
            okd = bool(gd and gd.get("week") == td["week"] and gd.get("year") == td["year"])
            if t["dot_status"] == "legible":
                st["dot_n"] += 1
                st["dot_ok"] += okd
                verdict.append("DOT_OK" if okd else "dot_falta")
            elif okd:
                verdict.append("dot_ok(parcial)")
            if gd and not okd and gd.get("week") is not None:
                st["dot_bad"] += 1
                verdict.append("DOT_MAL")
        elif gd and gd.get("week") is not None:
            st["dot_bad"] += 1
            verdict.append("DOT_INVENTADO")
        # --- marca
        gb = out.get("brand")
        if t["brand"]:
            st["brand_n"] += 1
            st["brand_ok"] += gb == t["brand"]
            verdict.append("MARCA_OK" if gb == t["brand"] else "marca_falta")
        if gb and gb != t["brand"] and not (t["brand"] is None and gb.lower() == t["tire"]):
            st["brand_bad"] += 1
            verdict.append("MARCA_MAL")
        st["kind_ok"] += out.get("kind") == t["kind"]
        row = dict(id=t["id"], expected=t["size"], status=t["size_status"], got=fmt_size(got),
                   dot=(gd or {}).get("raw") if gd else None, brand=gb, kind=out.get("kind"),
                   kind_expected=t["kind"], conf=out.get("confidence"), ms=round(ms), verdict=verdict)
        rows.append(row)
        if not args.quiet:
            print(f"{t['id']:28s} {t['size_status']:8s} esperado={t['size'] or '-':16s} "
                  f"obtenido={fmt_size(got):18s} dot={row['dot'] or '-':16s} marca={gb or '-':11s} "
                  f"tipo={out.get('kind'):15s} conf={out.get('confidence', 0):.2f} {ms:5.0f} ms  "
                  + " ".join(verdict))

    def pct(a, b):
        return f"{a}/{b} ({100 * a / b:.0f} %)" if b else "-"
    times.sort()
    print("\n== Resumen ==")
    print("Medida (legibles):        ", pct(st["size_ok"], st["size_n"]))
    print("Carga+velocidad (legibles):", pct(st["svc_ok"], st["svc_n"]))
    print("Medidas erróneas/inventadas:", st["size_bad"])
    print("DOT (legibles):           ", pct(st["dot_ok"], st["dot_n"]), " DOT erróneos:", st["dot_bad"])
    print("Marca (legibles):         ", pct(st["brand_ok"], st["brand_n"]), " marcas erróneas:", st["brand_bad"])
    print("Tipo de foto:             ", pct(st["kind_ok"], len(truth)))
    print(f"Tiempo por foto: mediana {times[len(times) // 2]:.0f} ms, máx {times[-1]:.0f} ms")
    if args.json:
        Path(args.json).write_text(json.dumps({"summary": st, "rows": rows}, indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
