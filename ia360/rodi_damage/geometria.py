"""Daño (bbox) + vista + máscaras de piezas -> zona de la lista cerrada, u, v.

Las clases de carparts-seg traen izquierda/derecha, pero no está claro desde qué
punto de vista están etiquetadas. Por eso solo se usa la PIEZA base y el lado
se decide aquí, con la vista (que ya ha pasado por Viterbi).
"""
import numpy as np

# carparts-seg -> pieza base (sin lado)
PIEZA_BASE = {
    "back_bumper": "paragolpes_trasero", "front_bumper": "paragolpes_delantero",
    "back_door": "puerta_trasera", "back_left_door": "puerta_trasera", "back_right_door": "puerta_trasera",
    "front_door": "puerta_delantera", "front_left_door": "puerta_delantera", "front_right_door": "puerta_delantera",
    "back_light": "piloto", "back_left_light": "piloto", "back_right_light": "piloto",
    "front_light": "faro", "front_left_light": "faro", "front_right_light": "faro",
    "back_glass": "luna_trasera", "front_glass": "luna_delantera",
    "hood": "capo", "tailgate": "porton", "trunk": "porton",
    "left_mirror": "retrovisor", "right_mirror": "retrovisor",
    "wheel": "llanta",
}
SIN_LADO = {"capo", "techo", "porton", "luna_delantera", "luna_trasera"}
PARAGOLPES = {"paragolpes_delantero", "paragolpes_trasero"}


def lado_de_vista(vista: str, cx: float) -> str:
    """Lado del coche al que pertenece un punto con x=cx (0-1) en la imagen."""
    if vista.endswith("_izq") or vista == "lateral_izq":
        return "izq"
    if vista.endswith("_dch") or vista == "lateral_dch":
        return "dch"
    if vista == "frontal":          # de frente: la izquierda del coche sale a la derecha
        return "izq" if cx > 0.5 else "dch"
    return "izq" if cx < 0.5 else "dch"   # trasera


def delante_en_imagen_a_la_izquierda(vista: str) -> bool:
    """En un lateral, ¿el morro del coche queda en la parte izquierda de la imagen?"""
    # mirando el lado izquierdo (de frente, de lado o desde atrás) el morro queda a la izquierda
    return vista.endswith("izq")


def zona_paragolpes(base: str, vista: str, cx: float) -> str:
    if vista in ("frontal", "trasera"):
        if abs(cx - 0.5) < 0.17:
            return f"{base}_centro"
        return f"{base}_{lado_de_vista(vista, cx)}"
    return f"{base}_{lado_de_vista(vista, cx)}"


def fallback_geometrico(vista: str, cx: float, cy: float) -> str:
    """Sin máscara de pieza: reparto aproximado de la imagen según la vista."""
    lado = lado_de_vista(vista, cx)
    if vista == "frontal":
        if cy < 0.35:
            return "luna_delantera"
        return "capo" if cy < 0.55 else zona_paragolpes("paragolpes_delantero", vista, cx)
    if vista == "trasera":
        return "porton" if cy < 0.6 else zona_paragolpes("paragolpes_trasero", vista, cx)
    if vista.startswith("frontal_"):
        return "capo" if cy < 0.45 else f"aleta_delantera_{lado}"
    if vista.startswith("trasera_"):
        return f"aleta_trasera_{lado}"
    # lateral: tramos de delante a detrás
    pos = cx if delante_en_imagen_a_la_izquierda(vista) else 1 - cx
    if cy < 0.25:
        return "techo"
    if cy > 0.8:
        return f"estribo_{lado}"
    for limite, pieza in ((0.2, "aleta_delantera"), (0.5, "puerta_delantera"), (0.78, "puerta_trasera")):
        if pos < limite:
            return f"{pieza}_{lado}"
    return f"aleta_trasera_{lado}"


def asignar(bbox, vista: str, piezas: list[dict]) -> tuple[str, float, float, str]:
    """bbox normalizado [x,y,w,h]; piezas: [{'clase': str, 'mask': HxW bool, 'box': [x0,y0,x1,y1] norm}].
    Devuelve (zona, u, v, metodo)."""
    x, y, w, h = bbox
    cx, cy = x + w / 2, y + h / 2
    mejor, solape_max = None, 0.0
    for p in piezas:
        base = PIEZA_BASE.get(p["clase"])
        if not base:
            continue
        m = p["mask"]
        H, W = m.shape
        x0, y0 = int(x * W), int(y * H)
        x1, y1 = max(x0 + 1, int((x + w) * W)), max(y0 + 1, int((y + h) * H))
        solape = float(m[y0:y1, x0:x1].mean())
        if solape > solape_max:
            mejor, solape_max = (base, p), solape

    if mejor is None or solape_max < 0.15:
        zona = fallback_geometrico(vista, cx, cy)
        return zona, round(cx, 2), round(1 - cy, 2), "geometria"

    base, p = mejor
    bx0, by0, bx1, by1 = p["box"]
    ru = (cx - bx0) / max(bx1 - bx0, 1e-3)
    rv = 1 - (cy - by0) / max(by1 - by0, 1e-3)
    if base in SIN_LADO or base in PARAGOLPES:
        zona = base if base in SIN_LADO else zona_paragolpes(base, vista, cx)
        # u: 0 = lado izquierdo del coche, 1 = derecho (de frente la izquierda sale a la derecha)
        u = 1 - ru if vista.startswith("frontal") else ru
    elif base == "llanta":
        pos = cx if delante_en_imagen_a_la_izquierda(vista) else 1 - cx
        eje = "delantera" if (vista.startswith("frontal") or (vista.startswith("lateral") and pos < 0.5)) else "trasera"
        zona = f"llanta_{eje}_{lado_de_vista(vista, cx)}"
        u = ru
    else:
        zona = f"{base}_{lado_de_vista(vista, cx)}"
        u = ru if delante_en_imagen_a_la_izquierda(vista) else 1 - ru
    return zona, round(float(np.clip(u, 0, 1)), 2), round(float(np.clip(rv, 0, 1)), 2), "pieza"
