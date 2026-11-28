"""Anotar daños con cajas sobre fotogramas de VUESTROS vídeos (formato YOLO).

1) Extraer fotogramas (uno cada 0.5 s, el más nítido):
     python anotar.py extraer videos/ datasets/propios
2) Anotar:
     python anotar.py anotar datasets/propios

Teclas:  ratón = arrastrar caja · 1-9 = clase de la siguiente caja · u = deshacer
         d/espacio = siguiente · a = anterior · x = borrar imagen (sin daños útiles) · q = salir
Las imágenes sin cajas también sirven: son ejemplos negativos (coche sin daño).
Consejo: anotad 1 de cada 2-3 fotogramas de cada tramo con daño, no todos.
"""
import sys
from pathlib import Path

import cv2

sys.path.insert(0, str(Path(__file__).parent))
from rodi_damage.frames import extraer  # noqa: E402
from rodi_damage.zonas import TIPOS  # noqa: E402

COLORES = [(0, 0, 255), (0, 165, 255), (0, 255, 255), (0, 255, 0), (255, 0, 0),
           (255, 0, 255), (128, 0, 255), (255, 255, 0), (128, 128, 128)]


def cmd_extraer(videos, salida):
    out = Path(salida) / "images"
    out.mkdir(parents=True, exist_ok=True)
    (Path(salida) / "labels").mkdir(exist_ok=True)
    for v in sorted(Path(videos).glob("*.mp4")):
        for f in extraer(str(v), ventana_s=0.5, max_lado=1280):
            cv2.imwrite(str(out / f"{v.stem}_{f.t:06.2f}.jpg"), f.img, [cv2.IMWRITE_JPEG_QUALITY, 92])
        print(v.name, "ok")


def cmd_anotar(carpeta):
    imgs = sorted((Path(carpeta) / "images").glob("*.jpg"))
    labels = Path(carpeta) / "labels"
    i, clase = 0, 0
    estado = {"cajas": [], "ini": None, "act": None}

    def cargar():
        p = labels / (imgs[i].stem + ".txt")
        estado["cajas"] = []
        if p.exists():
            for ln in p.read_text().split("\n"):
                if ln.strip():
                    c, x, y, w, h = ln.split()
                    estado["cajas"].append((int(c), float(x), float(y), float(w), float(h)))

    def guardar():
        (labels / (imgs[i].stem + ".txt")).write_text(
            "\n".join(f"{c} {x:.5f} {y:.5f} {w:.5f} {h:.5f}" for c, x, y, w, h in estado["cajas"]))

    def raton(ev, x, y, *_):
        if ev == cv2.EVENT_LBUTTONDOWN:
            estado["ini"] = (x, y)
        elif ev == cv2.EVENT_MOUSEMOVE and estado["ini"]:
            estado["act"] = (x, y)
        elif ev == cv2.EVENT_LBUTTONUP and estado["ini"]:
            (x0, y0), H, W = estado["ini"], img.shape[0], img.shape[1]
            if abs(x - x0) > 4 and abs(y - y0) > 4:
                estado["cajas"].append((clase, (x0 + x) / 2 / W, (y0 + y) / 2 / H, abs(x - x0) / W, abs(y - y0) / H))
                guardar()
            estado["ini"] = estado["act"] = None

    cv2.namedWindow("anotar", cv2.WINDOW_NORMAL)
    cv2.setMouseCallback("anotar", raton)
    cargar()
    while imgs:
        img = cv2.imread(str(imgs[i]))
        vis = img.copy()
        H, W = img.shape[:2]
        for c, x, y, w, h in estado["cajas"]:
            cv2.rectangle(vis, (int((x - w / 2) * W), int((y - h / 2) * H)), (int((x + w / 2) * W), int((y + h / 2) * H)), COLORES[c], 2)
            cv2.putText(vis, TIPOS[c], (int((x - w / 2) * W), int((y - h / 2) * H) - 4), 0, 0.6, COLORES[c], 2)
        if estado["ini"] and estado["act"]:
            cv2.rectangle(vis, estado["ini"], estado["act"], COLORES[clase], 1)
        ayuda = f"[{i + 1}/{len(imgs)}] {imgs[i].name}  clase: {clase + 1}={TIPOS[clase]}   " + \
                " ".join(f"{k + 1}:{t}" for k, t in enumerate(TIPOS))
        cv2.rectangle(vis, (0, 0), (W, 24), (0, 0, 0), -1)
        cv2.putText(vis, ayuda, (5, 17), 0, 0.45, (255, 255, 255), 1)
        cv2.imshow("anotar", vis)
        k = cv2.waitKey(20) & 0xFF
        if k == ord("q"):
            break
        if ord("1") <= k <= ord("9") and k - ord("1") < len(TIPOS):
            clase = k - ord("1")
        elif k == ord("u") and estado["cajas"]:
            estado["cajas"].pop()
            guardar()
        elif k in (ord("d"), ord(" ")) and i < len(imgs) - 1:
            guardar(); i += 1; cargar()
        elif k == ord("a") and i > 0:
            guardar(); i -= 1; cargar()
        elif k == ord("x"):
            imgs[i].unlink()
            (labels / (imgs[i].stem + ".txt")).unlink(missing_ok=True)
            imgs.pop(i)
            i = min(i, len(imgs) - 1)
            cargar()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "extraer":
        cmd_extraer(sys.argv[2], sys.argv[3])
    elif len(sys.argv) >= 3 and sys.argv[1] == "anotar":
        cmd_anotar(sys.argv[2])
    else:
        print(__doc__)
