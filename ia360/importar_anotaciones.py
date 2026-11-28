"""anotaciones_rodi.json -> datasets/propios/{images,labels} en formato YOLO (+ hoja de verificación)."""
import json, sys
from pathlib import Path
import cv2, numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from rodi_damage.zonas import TIPOS

def frame(video, t, max_lado=1280):
    cap = cv2.VideoCapture(str(video)); cap.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)
    cap.set(cv2.CAP_PROP_POS_MSEC, float(t) * 1000); ok, im = cap.read(); cap.release()
    h, w = im.shape[:2]; f = min(1, max_lado / max(h, w))
    return cv2.resize(im, (int(w * f), int(h * f)))

def main(videos="videos", salida="datasets/propios"):
    A = json.loads(Path("anotaciones_rodi.json").read_text()); A.pop("_doc")
    out = Path(salida); (out / "images").mkdir(parents=True, exist_ok=True); (out / "labels").mkdir(exist_ok=True)
    vis, n = [], 0
    for coche, d in A.items():
        items = [(t, cajas) for t, cajas in d.items() if t != "negativos"] + [(str(t), []) for t in d.get("negativos", [])]
        for t, cajas in items:
            im = frame(Path(videos) / f"{coche}.mp4", t)
            nombre = f"{coche}_{float(t):06.2f}"
            cv2.imwrite(str(out / "images" / f"{nombre}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 92])
            lin = []
            H, W = im.shape[:2]; v = im.copy()
            for c, x0, y0, x1, y1 in cajas:
                lin.append(f"{TIPOS.index(c)} {(x0+x1)/2:.4f} {(y0+y1)/2:.4f} {x1-x0:.4f} {y1-y0:.4f}"); n += 1
                cv2.rectangle(v, (int(x0*W), int(y0*H)), (int(x1*W), int(y1*H)), (0, 0, 255), 3)
                cv2.putText(v, c, (int(x0*W), max(15, int(y0*H) - 5)), 0, 0.7, (0, 255, 255), 2)
            (out / "labels" / f"{nombre}.txt").write_text("\n".join(lin))
            if cajas: vis.append(cv2.resize(v, (300, int(300 * H / W))))
    Hm = max(x.shape[0] for x in vis); vis = [cv2.copyMakeBorder(x, 0, Hm - x.shape[0], 0, 3, 0) for x in vis]
    filas = [np.hstack(vis[i:i+7] + [np.zeros_like(vis[0])] * (7 - len(vis[i:i+7]))) for i in range(0, len(vis), 7)]
    cv2.imwrite("/home/claude/chk/verif.jpg", np.vstack(filas))
    print(f"{n} cajas, {len(list((out/'images').glob('*.jpg')))} imágenes")

if __name__ == "__main__":
    main()
