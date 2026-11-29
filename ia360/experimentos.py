"""Mide ajustes de inferencia y postproceso contra los PDFs de Rodi (gt/), sin reentrenar.

  python experimentos.py cache --videos ~/rodi/videos360 --cache ~/rodi/ia360eval/cache
  python experimentos.py barrido --cache ~/rodi/ia360eval/cache --salida comparativa/millores

1. `cache`: la parte cara (fotogramas clave, vistas, detecciones con su zona) se ejecuta UNA vez por
   vídeo y configuración de inferencia (imgsz x ventana), con conf=0.05, y se guarda en JSON.
   Las detecciones >= 0.15 son las mismas que con conf=0.15 (el NMS es por clase).
2. `barrido`: postprocesa la caché con cada combinación de ajustes y evalúa con evaluar.py
   (regla fija: zona aceptada + solape de tiempo ±2 s; y aparte zona+tipo).
   - "ajustado sobre los 5": optimista, se eligen los ajustes mirando los mismos vídeos.
   - "dejando uno fuera" (LOVO): por cada vídeo se eligen los ajustes con los otros 4 y se mide en él.
   El detector vio 20 fotogramas de angel/jordi/sergi al entrenar: solo bea y elisenda son limpios.
"""
import argparse
import itertools
import json
import sys
import time
from dataclasses import asdict
from multiprocessing import Pool
from pathlib import Path

R = Path(__file__).parent
sys.path.insert(0, str(R))
from evaluar import cargar_gt, evaluar_video, prf  # noqa: E402
from rodi_damage.pipeline import Ajustes, _entrada, postprocesar  # noqa: E402

VIDEOS = ["angel", "bea", "elisenda", "jordi", "sergi"]
LIMPIOS = ["bea", "elisenda"]          # nunca usados para entrenar daños
INFERENCIA = [(512, 0.5), (512, 0.25), (768, 0.5), (768, 0.25), (1024, 0.5), (1024, 0.25)]
CONF_CACHE = 0.05

# Filtro que la demo aplicaba DESPUÉS de una_por_zona (backend/app/api/demo.py, filter_panel_gaps)
DEMO_JUNTAS = {"zonas": {"capo", "porton"}, "min_conf": 0.8}
JUNTAS = {
    "ninguna": {},
    "demo": {"grieta": {"zonas": ["capo", "porton"], "min_conf": 0.8}},
    "ampliada": {"grieta": {"zonas": ["capo", "porton", "techo", "puerta_delantera_izq", "puerta_delantera_dch",
                                      "puerta_trasera_izq", "puerta_trasera_dch"], "min_conf": 0.8},
                 "abolladura": {"zonas": ["capo", "porton"], "min_conf": 0.5}},
}


def clave_inf(imgsz, ventana):
    return f"i{imgsz}_v{ventana}"


# ------------------------------------------------------------------------------------ cache
def cmd_cache(a):
    from rodi_damage.pipeline import Modelos, detectar
    m = R / "modelos"
    modelos = Modelos(str(m / "vistas.pt"), str(m / "piezas.pt"), a.danos or str(m / "danos.pt"))
    inferencia = [tuple(float(x) if "." in x else int(x) for x in a.inferencia.split(":"))] if a.inferencia else INFERENCIA
    for imgsz, ventana in inferencia:
        d = Path(a.cache) / clave_inf(imgsz, ventana)
        d.mkdir(parents=True, exist_ok=True)
        for v in (a.solo or VIDEOS):
            f = d / f"{v}.json"
            if f.exists():
                continue
            t0 = time.time()
            det = detectar(str(Path(a.videos) / f"{v}.mp4"), modelos, conf=CONF_CACHE, imgsz=imgsz,
                           ventana_s=ventana, log=lambda *_: None)
            seg = round(time.time() - t0, 1)
            f.write_text(json.dumps({"crudos": det["crudos"], "keyframes": len(det["kf"]), "segundos": seg,
                                     "vistas": [det["vistas"][k.idx] for k in det["kf"]],
                                     "t": [k.t for k in det["kf"]]}))
            print(f"{clave_inf(imgsz, ventana)} {v}: {len(det['kf'])} kf, {len(det['crudos'])} crudos, {seg}s", flush=True)


# ---------------------------------------------------------------------------------- barrido
def fichas(cache, aj, demo_filtro=False):
    """{video: [entradas de ficha]} postprocesando la caché con los ajustes `aj`."""
    out = {}
    for v, c in cache.items():
        danos, _ = postprocesar(c["crudos"], aj)
        lista = [_entrada(n, d) for n, d in enumerate(danos, 1)]
        if demo_filtro:
            lista = [d for d in lista if not (d["tipo"] == "grieta" and d["zona"] in DEMO_JUNTAS["zonas"]
                                              and d["confianza"] < DEMO_JUNTAS["min_conf"])]
        out[v] = lista
    return out


def medir(fs, gt, videos, mostrar=0.0):
    """Métricas por vídeo y totales. `mostrar`: solo cuentan los daños con confianza >= mostrar
    (la página enseña como "detectados" los >= 0.5)."""
    res = {"videos": {}}
    tot = {m: [0, 0, 0] for m in ("zona", "tipo")}
    clases = {"gt": {}, "pred": {}}
    for v in videos:
        pred = [d for d in fs[v] if d["confianza"] >= mostrar]
        rv = {}
        for m, kw in (("zona", {}), ("tipo", {"por_tipo": True})):
            e = evaluar_video(pred, gt[v], **kw)
            rv[m] = {k: e[k] for k in ("tp", "fp", "fn")}
            for i, k in enumerate(("tp", "fp", "fn")):
                tot[m][i] += e[k]
            if m == "zona":
                rv["perdidos"] = e["perdidos"]
                for lado, src in (("gt", e["gt_clase"]), ("pred", e["pred_clase"])):
                    for c, (x, n) in src.items():
                        acc = clases[lado].setdefault(c, [0, 0])
                        acc[0] += x
                        acc[1] += n
        res["videos"][v] = rv
    for m, (tp, fp, fn) in tot.items():
        p, r, f1 = prf(tp, fp, fn)
        res[m] = {"tp": tp, "fp": fp, "fn": fn, "precision": round(p, 3), "recall": round(r, 3), "f1": round(f1, 3)}
    res["clases"] = clases
    ab = clases["gt"].get("abolladura", [0, 0])
    res["recall_abolladura"] = f"{ab[0]}/{ab[1]}"
    res["fp_por_video"] = round(res["zona"]["fp"] / max(len(videos), 1), 2)
    return res


def rejilla():
    """Combinaciones de postproceso. Cada palanca tiene su valor de la demo original incluido."""
    for conf, umbral, (mf, salvo), uab, ugr, uopt, juntas, brillo, coh in itertools.product(
            [0.05, 0.1, 0.15], [0.15, 0.2, 0.25, 0.3, 0.4], [(1, 1.0), (2, 0.4), (2, 0.6), (3, 0.6)],
            [None, 0.1], [None, 0.3, 0.5], [0.7, 0.9, 1.01], list(JUNTAS), [1.0, 0.3, 0.15], [False, True]):
        uc = {"optica_deteriorada": uopt, "cristal_roto": uopt}
        if uab is not None:
            uc["abolladura"] = uab
        if ugr is not None:
            uc["grieta"] = ugr
        yield {"conf": conf, "umbral_final": umbral, "min_frames": mf, "min_frames_salvo": salvo,
               "umbral_clase": uc, "juntas_nombre": juntas, "max_brillo": brillo,
               "zona_coherente": coh}


def ajustes_de(p, imgsz, ventana):
    p = dict(p)
    juntas = JUNTAS[p.pop("juntas_nombre")]
    return Ajustes(imgsz=imgsz, ventana_s=ventana, juntas=juntas, **p)


def _barrer(args):
    """Worker: todas las combinaciones de postproceso para una configuración de inferencia."""
    (imgsz, ventana), cache, gt = args
    filas = []
    for p in rejilla():
        fs = fichas(cache, ajustes_de(p, imgsz, ventana))
        por_v = {}
        for v in VIDEOS:
            e = evaluar_video(fs[v], gt[v])
            et = evaluar_video(fs[v], gt[v], por_tipo=True)
            ab = e["gt_clase"].get("abolladura", [0, 0])
            por_v[v] = (e["tp"], e["fp"], e["fn"], et["tp"], ab[0], ab[1])
        filas.append({"imgsz": imgsz, "ventana": ventana, **p, "por_video": por_v})
    print(f"barrido {imgsz}/{ventana}: {len(filas)} filas", flush=True)
    return filas


def cmd_barrido(a):
    gt = cargar_gt(R / "gt")
    sal = Path(a.salida)
    sal.mkdir(parents=True, exist_ok=True)
    caches = {}
    for imgsz, ventana in INFERENCIA:
        d = Path(a.cache) / clave_inf(imgsz, ventana)
        if all((d / f"{v}.json").exists() for v in VIDEOS):
            caches[(imgsz, ventana)] = {v: json.loads((d / f"{v}.json").read_text()) for v in VIDEOS}
    tiempos = {clave_inf(*k): {v: c[v]["segundos"] for v in VIDEOS} for k, c in caches.items()}

    # 1) Baseline = demo actual: conf 0.15, 512, ventana 0.5, umbral 0.15 + filter_panel_gaps
    base_aj = Ajustes(imgsz=512, ventana_s=0.5)
    base_fs = fichas(caches[(512, 0.5)], base_aj, demo_filtro=True)
    informe = {"regla": "zona aceptada (con lado) + solape de t_video±2s con el tramo del daño; 1 a 1 cardinalidad máxima",
               "tiempos_deteccion_s": tiempos,
               "baseline": {"ajustes": "demo: conf=0.15 imgsz=512 ventana=0.5 umbral=0.15 + filter_panel_gaps",
                            "todos": medir(base_fs, gt, VIDEOS), "limpios": medir(base_fs, gt, LIMPIOS),
                            "mostrados_>=0.5": medir(base_fs, gt, VIDEOS, mostrar=0.5)}}
    (sal / "baseline_fichas.json").write_text(json.dumps(base_fs, ensure_ascii=False, indent=1))

    # 2) Barrido completo: F1 (zona) por vídeo para cada config, guardado compacto
    with Pool(min(6, len(caches))) as pool:
        filas = [f for parte in pool.map(_barrer, [(k, c, gt) for k, c in caches.items()]) for f in parte]

    def agregado(f, vids):
        tp = sum(f["por_video"][v][0] for v in vids)
        fp = sum(f["por_video"][v][1] for v in vids)
        fn = sum(f["por_video"][v][2] for v in vids)
        tpt = sum(f["por_video"][v][3] for v in vids)
        ab = sum(f["por_video"][v][4] for v in vids), sum(f["por_video"][v][5] for v in vids)
        p, r, f1 = prf(tp, fp, fn)
        _, rt, f1t = prf(tpt, tp + fp - tpt, tp + fn - tpt)
        return {"tp": tp, "fp": fp, "fn": fn, "p": round(p, 3), "r": round(r, 3), "f1": round(f1, 3),
                "f1_tipo": round(f1t, 3), "abolladura": f"{ab[0]}/{ab[1]}", "fp_video": round(fp / len(vids), 2)}

    def puntuacion(f, vids):
        g = agregado(f, vids)
        # desempate: más recall, luego menos falsos, luego ajustes más parecidos a la demo (menos cambios)
        return (g["f1"], g["r"], -g["fp"], -cambios(f))

    def cambios(f):
        d = {"imgsz": 512, "ventana": 0.5, "conf": 0.15, "umbral_final": 0.15, "min_frames": 1,
             "juntas_nombre": "demo", "max_brillo": 1.0, "zona_coherente": False}
        n = sum(f[k] != v for k, v in d.items())
        return n + (f["umbral_clase"] != {"optica_deteriorada": 0.7, "cristal_roto": 0.7})

    # 3) Ranking ajustado sobre los 5 (optimista)
    filas.sort(key=lambda f: puntuacion(f, VIDEOS), reverse=True)
    ranking = [{**{k: f[k] for k in f if k != "por_video"}, "todos": agregado(f, VIDEOS),
                "limpios": agregado(f, LIMPIOS)} for f in filas[:40]]

    # 4) Palancas una a una sobre la demo (ablación)
    def busca(**cond):
        base = {"imgsz": 512, "ventana": 0.5, "conf": 0.15, "umbral_final": 0.15, "min_frames": 1,
                "min_frames_salvo": 1.0, "juntas_nombre": "demo", "max_brillo": 1.0,
                "zona_coherente": False, "umbral_clase": {"optica_deteriorada": 0.7, "cristal_roto": 0.7}}
        base.update(cond)
        for f in filas:
            if all(f[k] == v for k, v in base.items()):
                return {**{k: f[k] for k in f if k != "por_video"}, "todos": agregado(f, VIDEOS),
                        "limpios": agregado(f, LIMPIOS)}
        return None

    def ablacion(**b):
        uc = {"optica_deteriorada": 0.7, "cristal_roto": 0.7}
        return {
            "referencia": busca(**b),
            "umbral_final 0.25": busca(**b, umbral_final=0.25),
            "umbral_final 0.3": busca(**b, umbral_final=0.3),
            "umbral_final 0.4": busca(**b, umbral_final=0.4),
            ">=2 fotogramas salvo conf>=0.4": busca(**b, min_frames=2, min_frames_salvo=0.4),
            ">=2 fotogramas salvo conf>=0.6": busca(**b, min_frames=2, min_frames_salvo=0.6),
            ">=3 fotogramas salvo conf>=0.6": busca(**b, min_frames=3, min_frames_salvo=0.6),
            "juntas ampliadas": busca(**b, juntas_nombre="ampliada"),
            "sin filtro de juntas": busca(**b, juntas_nombre="ninguna"),
            "reflejos: max_brillo 0.3": busca(**b, max_brillo=0.3),
            "reflejos: max_brillo 0.15": busca(**b, max_brillo=0.15),
            "abolladura umbral 0.1": busca(**b, umbral_clase={**uc, "abolladura": 0.1}),
            "grieta umbral 0.3": busca(**b, umbral_clase={**uc, "grieta": 0.3}),
            "óptica/cristal umbral 0.9": busca(**b, umbral_clase={"optica_deteriorada": 0.9, "cristal_roto": 0.9}),
            "conf por fotograma 0.1": busca(**b, conf=0.1),
            "zona coherente con la vista": busca(**b, zona_coherente=True),
        }

    palancas = {"sobre la demo (512, 0.5 s)": {**ablacion(), "imgsz 768": busca(imgsz=768),
                                                "imgsz 1024": busca(imgsz=1024), "ventana 0.25 s": busca(ventana=0.25),
                                                "imgsz 768 + ventana 0.25 s": busca(imgsz=768, ventana=0.25),
                                                "imgsz 1024 + ventana 0.25 s": busca(imgsz=1024, ventana=0.25)},
                "sobre 768 + 0.25 s": ablacion(imgsz=768, ventana=0.25)}

    # 5) Dejando un vídeo fuera
    lovo = {}
    tot = [0, 0, 0]
    for v in VIDEOS:
        resto = [x for x in VIDEOS if x != v]
        mejor = max(filas, key=lambda f: puntuacion(f, resto))
        g = agregado(mejor, [v])
        lovo[v] = {"ajustes": {k: mejor[k] for k in mejor if k != "por_video"}, "ajuste_4": agregado(mejor, resto),
                   "fuera": g}
        tot = [tot[0] + g["tp"], tot[1] + g["fp"], tot[2] + g["fn"]]
    p, r, f1 = prf(*tot)
    lovo["_total"] = {"tp": tot[0], "fp": tot[1], "fn": tot[2], "p": round(p, 3), "r": round(r, 3), "f1": round(f1, 3)}
    # 6) LOVO por familias pequeñas (menos opciones = menos sobreajuste al elegir)
    demo_post = {"conf": 0.15, "umbral_final": 0.15, "min_frames": 1, "juntas_nombre": "demo", "max_brillo": 1.0,
                 "zona_coherente": False, "umbral_clase": {"optica_deteriorada": 0.7, "cristal_roto": 0.7}}
    familias = {
        "solo inferencia (imgsz x ventana, 6)": lambda f: all(f[k] == v for k, v in demo_post.items()),
        "inferencia + coherencia + óptica 0.9 + conf (72)": lambda f: (
            f["umbral_final"] == 0.15 and f["min_frames"] == 1 and f["juntas_nombre"] == "demo" and f["max_brillo"] == 1.0
            and f["umbral_clase"] in ({"optica_deteriorada": 0.7, "cristal_roto": 0.7}, {"optica_deteriorada": 0.9, "cristal_roto": 0.9})),
        "rejilla completa": lambda f: True,
    }
    lovo_fam = {}
    for nombre, cond in familias.items():
        sub = [f for f in filas if cond(f)]
        tot = [0, 0, 0]
        elegidos = {}
        for v in VIDEOS:
            resto = [x for x in VIDEOS if x != v]
            mejor = max(sub, key=lambda f: puntuacion(f, resto))
            g = agregado(mejor, [v])
            tot = [tot[0] + g["tp"], tot[1] + g["fp"], tot[2] + g["fn"]]
            elegidos[v] = {"fuera": g, "ajustes": {k: mejor[k] for k in mejor if k != "por_video"}}
        p, r, f1 = prf(*tot)
        lovo_fam[nombre] = {"n": len(sub), "tp": tot[0], "fp": tot[1], "fn": tot[2], "p": round(p, 3), "r": round(r, 3),
                            "f1": round(f1, 3), "por_video": elegidos}
    informe["lovo_familias"] = lovo_fam
    informe.update({"ranking_ajustado_sobre_5": ranking, "palancas": palancas, "lovo": lovo,
                    "n_configuraciones": len(filas)})
    (sal / "barrido.json").write_text(json.dumps(informe, ensure_ascii=False, indent=1))
    print(json.dumps({"baseline": informe["baseline"]["todos"]["zona"], "top": ranking[0], "lovo": lovo["_total"]},
                     ensure_ascii=False, indent=1))


def cmd_final(a):
    """Evalúa una configuración concreta (JSON de Ajustes) con el detalle completo por vídeo y clase."""
    gt = cargar_gt(R / "gt")
    p = json.loads(a.ajustes)
    imgsz, ventana = p.pop("imgsz"), p.pop("ventana")
    d = Path(a.cache) / clave_inf(imgsz, ventana)
    vids = a.solo or VIDEOS
    cache = {v: json.loads((d / f"{v}.json").read_text()) for v in vids}
    aj = ajustes_de(p, imgsz, ventana)
    fs = fichas(cache, aj)
    limpios = [v for v in LIMPIOS if v in vids]
    out = {"ajustes": asdict(aj), "todos": medir(fs, gt, vids), "limpios": medir(fs, gt, limpios),
           "mostrados_>=0.5": medir(fs, gt, vids, mostrar=0.5)}
    Path(a.salida).mkdir(parents=True, exist_ok=True)
    (Path(a.salida) / f"{a.nombre}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    (Path(a.salida) / f"{a.nombre}_fichas.json").write_text(json.dumps(fs, ensure_ascii=False, indent=1))
    print(json.dumps({k: out[k] if k == "ajustes" else {m: out[k][m] for m in ("zona", "tipo", "recall_abolladura", "fp_por_video")}
                      for k in out}, ensure_ascii=False, indent=1))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("cache")
    c.add_argument("--videos", required=True)
    c.add_argument("--cache", required=True)
    c.add_argument("--danos", help="pesos de daños alternativos (p. ej. danos_v2_bea.pt)")
    c.add_argument("--solo", nargs="*", help="solo estos vídeos (p. ej. el que se dejó fuera al entrenar)")
    c.add_argument("--inferencia", help="imgsz:ventana, p. ej. 768:0.25")
    b = sub.add_parser("barrido")
    b.add_argument("--cache", required=True)
    b.add_argument("--salida", default=str(R / "comparativa" / "millores"))
    f = sub.add_parser("final")
    f.add_argument("--cache", required=True)
    f.add_argument("--ajustes", required=True)
    f.add_argument("--nombre", required=True)
    f.add_argument("--solo", nargs="*", help="evaluar solo estos vídeos")
    f.add_argument("--salida", default=str(R / "comparativa" / "millores"))
    a = ap.parse_args()
    {"cache": cmd_cache, "barrido": cmd_barrido, "final": cmd_final}[a.cmd](a)


if __name__ == "__main__":
    main()
