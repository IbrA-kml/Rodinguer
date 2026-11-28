"""Reglas deterministas tras el modelo: corregir lados, deduplicar, agrupar."""

SEV_ORDEN = {"baja": 0, "media": 1, "alta": 2}


def deduplicar(danos: list[dict], ventana_s: float = 4.0) -> list[dict]:
    """Mismo daño visto en fotogramas cercanos -> uno solo con el tramo de tiempo."""
    danos = sorted(danos, key=lambda d: (d["zona"], d["t"]))
    out: list[dict] = []
    for d in danos:
        prev = out[-1] if out else None
        if (prev and prev["zona"] == d["zona"]
                and d["t"] - prev["t_video"][1] <= ventana_s
                and _compatibles(prev["tipo"], d["tipo"])):
            prev["t_video"][1] = max(prev["t_video"][1], d["t"])
            prev["vistas_frames"].append(d["frame"])
            # verlo en varios fotogramas sube un poco la confianza, sin pasar de 0.97
            prev["confianza"] = round(min(0.97, max(prev["confianza"], d["confianza"]) + 0.03), 3)
            if SEV_ORDEN[d["severidad"]] > SEV_ORDEN[prev["severidad"]]:
                prev["severidad"] = d["severidad"]
            if d["_score"] > prev["_score"]:   # quedarse con la mejor imagen
                for k in ("frame", "bbox", "descripcion", "u", "v", "t", "_score"):
                    if k in d:
                        prev[k] = d[k]
            continue
        out.append({**d, "t_video": [d["t"], d["t"]], "vistas_frames": [d["frame"]]})
    return out


def _compatibles(a, b):
    finos = {"rayada", "picotazo", "llanta_rascada", "pintura_deteriorada"}
    fuertes = {"abolladura", "golpe", "grieta", "pieza_faltante"}
    return a == b or (a in finos and b in finos) or (a in fuertes and b in fuertes)


VECINAS = {
    "paragolpes_trasero_dch": {"paragolpes_trasero_centro", "aleta_trasera_dch", "piloto_dch", "porton"},
    "paragolpes_trasero_izq": {"paragolpes_trasero_centro", "aleta_trasera_izq", "piloto_izq", "porton"},
    "paragolpes_delantero_dch": {"paragolpes_delantero_centro", "aleta_delantera_dch", "faro_dch", "capo"},
    "paragolpes_delantero_izq": {"paragolpes_delantero_centro", "aleta_delantera_izq", "faro_izq", "capo"},
}


def agrupar_siniestros(danos: list[dict]) -> list[dict]:
    """Golpes/abolladuras en piezas vecinas y casi a la vez = mismo siniestro."""
    fuertes = [d for d in danos if d["tipo"] in ("golpe", "abolladura", "grieta")]
    grupo = 0
    for i, a in enumerate(fuertes):
        for b in fuertes[i + 1:]:
            vecinas = b["zona"] in VECINAS.get(a["zona"], ()) or a["zona"] in VECINAS.get(b["zona"], ())
            hueco = max(a["t_video"][0], b["t_video"][0]) - min(a["t_video"][1], b["t_video"][1])
            cerca = hueco <= 6
            if vecinas and cerca:
                g = a.get("grupo") or b.get("grupo")
                if not g:
                    grupo += 1
                    g = f"siniestro_{chr(64 + grupo)}"
                a["grupo"] = b["grupo"] = g
    return danos


def una_por_zona(danos: list[dict]) -> list[dict]:
    """La ficha va por pieza: si una zona tiene varias detecciones se queda la más
    segura y el resto se anotan como tipos adicionales."""
    por_zona: dict[str, dict] = {}
    for d in sorted(danos, key=lambda d: -d["confianza"]):
        z = d["zona"]
        if z not in por_zona:
            por_zona[z] = {**d, "otros_tipos": []}
        else:
            prev = por_zona[z]
            if d["tipo"] != prev["tipo"] and d["tipo"] not in prev["otros_tipos"]:
                prev["otros_tipos"].append(d["tipo"])
            prev["t_video"] = [min(prev["t_video"][0], d["t_video"][0]), max(prev["t_video"][1], d["t_video"][1])]
            prev["vistas_frames"] = prev["vistas_frames"] + d["vistas_frames"]
            if SEV_ORDEN[d["severidad"]] > SEV_ORDEN[prev["severidad"]]:
                prev["severidad"] = d["severidad"]
    return list(por_zona.values())


def filtrar_juntas(danos: list[dict], juntas: dict) -> tuple[list[dict], list[dict]]:
    """Las juntas de fábrica (capó, portón, entre puertas) parecen grietas o abolladuras al detector.
    juntas = {tipo: {"zonas": [...], "min_conf": x}}: en esas zonas, ese tipo solo se queda si la
    confianza llega a min_conf. Lo quitado se devuelve aparte para revisarlo, no se pierde."""
    kept, fuera = [], []
    for d in danos:
        r = juntas.get(d["tipo"])
        if r and d["zona"] in r["zonas"] and d["confianza"] < r["min_conf"]:
            fuera.append({**d, "motivo_filtro": "probable junta de carrocería"})
        else:
            kept.append(d)
    return kept, fuera


# Piezas (sin lado) que se pueden ver desde cada vista. Si el segmentador de piezas pone una
# zona imposible para la vista (p. ej. "portón" mirando un lateral), se usa el reparto geométrico.
_DELANTE = {"capo", "luna_delantera", "paragolpes_delantero", "paragolpes_delantero_centro", "faro",
            "aleta_delantera", "retrovisor", "techo", "llanta_delantera"}
_DETRAS = {"porton", "luna_trasera", "paragolpes_trasero", "paragolpes_trasero_centro", "piloto",
           "aleta_trasera", "techo", "llanta_trasera"}
_LADO = {"aleta_delantera", "aleta_trasera", "puerta_delantera", "puerta_trasera", "estribo", "retrovisor",
         "llanta_delantera", "llanta_trasera", "techo", "paragolpes_delantero", "paragolpes_trasero", "faro", "piloto"}
PLAUSIBLES = {
    "frontal": _DELANTE,
    "frontal_izq": _DELANTE | {"puerta_delantera", "estribo"}, "frontal_dch": _DELANTE | {"puerta_delantera", "estribo"},
    "lateral_izq": _LADO, "lateral_dch": _LADO,
    "trasera_izq": _DETRAS | {"puerta_trasera", "estribo"}, "trasera_dch": _DETRAS | {"puerta_trasera", "estribo"},
    "trasera": _DETRAS,
}


def coherencia_vista(crudos: list[dict]) -> list[dict]:
    from .geometria import fallback_geometrico
    from .zonas import sin_lado
    out = []
    for d in crudos:
        ok = PLAUSIBLES.get(d.get("vista"))
        if ok is not None and sin_lado(d["zona"]) not in ok:
            x, y, w, h = d["bbox"]
            d = {**d, "zona": fallback_geometrico(d["vista"], x + w / 2, y + h / 2), "metodo_zona": "geometria_vista"}
        out.append(d)
    return out
