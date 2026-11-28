"""Lista cerrada de zonas, vistas y tipos. Es el contrato con el visor 3D.

Convención de lados: izquierda = lado del conductor (visto desde dentro del
coche mirando hacia delante). Mirando el coche DE FRENTE, su izquierda queda a
la DERECHA de la imagen; mirándolo DESDE DETRÁS, su izquierda queda a la
IZQUIERDA de la imagen.
"""

ZONAS = [
    "capo", "techo", "porton", "luna_delantera", "luna_trasera",
    "paragolpes_delantero_izq", "paragolpes_delantero_centro", "paragolpes_delantero_dch",
    "paragolpes_trasero_izq", "paragolpes_trasero_centro", "paragolpes_trasero_dch",
    "aleta_delantera_izq", "aleta_delantera_dch",
    "aleta_trasera_izq", "aleta_trasera_dch",
    "puerta_delantera_izq", "puerta_delantera_dch",
    "puerta_trasera_izq", "puerta_trasera_dch",
    "estribo_izq", "estribo_dch",
    "retrovisor_izq", "retrovisor_dch",
    "faro_izq", "faro_dch",
    "piloto_izq", "piloto_dch",
    "llanta_delantera_izq", "llanta_delantera_dch",
    "llanta_trasera_izq", "llanta_trasera_dch",
]

# 8 vistas alrededor del coche, en orden horario visto desde arriba
VISTAS = [
    "frontal", "frontal_izq", "lateral_izq", "trasera_izq",
    "trasera", "trasera_dch", "lateral_dch", "frontal_dch",
]
VISTAS_EXTRA = ["detalle", "no_coche"]

TIPOS = [   # clases del detector de daños (entrenar.py danos)
    "rayada", "abolladura", "grieta", "picotazo", "pintura_deteriorada",
    "pieza_faltante", "optica_deteriorada", "cristal_roto", "llanta_rascada",
]

SEVERIDADES = ["baja", "media", "alta"]

def lado(zona: str):
    if zona.endswith("_izq"):
        return "izq"
    if zona.endswith("_dch"):
        return "dch"
    return None


def con_lado(zona: str, nuevo: str) -> str:
    base = zona.rsplit("_", 1)[0]
    return f"{base}_{nuevo}"


def sin_lado(zona: str) -> str:
    return zona.rsplit("_", 1)[0] if lado(zona) else zona
