"""Rodi Vision entry-inspection PDF (Catalan), laid out like Rodi Motor Services' own reports.

Pages: summary (vehicle data + damage table + photo), damage detail (2 per page: general frame
with a circle, zoomed crop with an ellipse, text), tyres, and client conformity with signatures.
Only real data is printed: a missing value is an underscore line, never an invented number.
"""
from __future__ import annotations

import io
import json
import re
from datetime import date
from pathlib import Path

import cv2
import numpy as np
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas

PW, PH = A4
MX = 56.0
CW = PW - 2 * MX
INK = HexColor("#1f2933")
GREY = HexColor("#7b8794")
RULE = HexColor("#d9dee3")
HEAD_BG = HexColor("#f3f4f6")
RED = HexColor("#c8102e")
OLIVE = HexColor("#8a6d00")
GREEN = HexColor("#1a7f37")
RED_BGR = (46, 16, 200)  # #c8102e as BGR for OpenCV

ZONE_NAMES = {
    "capo": "Capó", "techo": "Sostre", "porton": "Porta del maleter",
    "luna_delantera": "Parabrisa", "luna_trasera": "Vidre posterior",
    "paragolpes_delantero_izq": "Para-xocs davanter, esquerra",
    "paragolpes_delantero_centro": "Para-xocs davanter, centre",
    "paragolpes_delantero_dch": "Para-xocs davanter, dret",
    "paragolpes_trasero_izq": "Para-xocs posterior, esquerra",
    "paragolpes_trasero_centro": "Para-xocs posterior, centre",
    "paragolpes_trasero_dch": "Para-xocs posterior, dret",
    "aleta_delantera_izq": "Aleta davantera esquerra", "aleta_delantera_dch": "Aleta davantera dreta",
    "aleta_trasera_izq": "Aleta posterior esquerra", "aleta_trasera_dch": "Aleta posterior dreta",
    "puerta_delantera_izq": "Porta davantera esquerra", "puerta_delantera_dch": "Porta davantera dreta",
    "puerta_trasera_izq": "Porta posterior esquerra", "puerta_trasera_dch": "Porta posterior dreta",
    "estribo_izq": "Llindar esquerre", "estribo_dch": "Llindar dret",
    "retrovisor_izq": "Retrovisor esquerre", "retrovisor_dch": "Retrovisor dret",
    "faro_izq": "Far esquerre", "faro_dch": "Far dret",
    "piloto_izq": "Pilot esquerre", "piloto_dch": "Pilot dret",
    "llanta_delantera_izq": "Llanta davantera esquerra", "llanta_delantera_dch": "Llanta davantera dreta",
    "llanta_trasera_izq": "Llanta posterior esquerra", "llanta_trasera_dch": "Llanta posterior dreta",
}
TYPE_NAMES = {
    "rayada": "Ratllada", "abolladura": "Bony", "grieta": "Fissura", "picotazo": "Cop de pedra",
    "pintura_deteriorada": "Pintura deteriorada", "pieza_faltante": "Peça que falta",
    "optica_deteriorada": "Òptica deteriorada", "cristal_roto": "Vidre trencat",
    "llanta_rascada": "Llanta rascada",
}
TIRE_LABELS = [("front_left", "Davanter esquerre"), ("front_right", "Davanter dret"),
               ("rear_left", "Posterior esquerre"), ("rear_right", "Posterior dret")]
_SAFE_REL = re.compile(r"^[A-Za-z0-9_./-]{1,200}$")


def zone_name(z: str) -> str:
    z = z or ""
    return ZONE_NAMES.get(z) or (z.replace("_", " ").capitalize() or "Zona no indicada")


def type_name(t: str) -> str:
    t = t or ""
    return TYPE_NAMES.get(t) or t.replace("_", " ").capitalize()


# --------------------------------------------------------------------------- data
def _read_json(p: Path):
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return None


def find_video(session_dir: Path, video: str | None = None) -> tuple[Path, dict] | None:
    """Return (ai_dir, ficha) of the requested/most recent 360° video that has a ficha.json."""
    best = None
    if video:
        video = video.removeprefix("video360_")
    for j in session_dir.glob("video360_*.json"):
        vid = j.stem.split("_", 1)[1]
        if video and vid != video:
            continue
        ai = session_dir / f"{j.stem}_ai"
        ficha = _read_json(ai / "ficha.json") if ai.is_dir() else None
        if not isinstance(ficha, dict):
            continue
        key = int(vid) if vid.isdigit() else -1
        if best is None or key > best[0]:
            best = (key, ai, ficha, j.stem)
    return (best[1], best[2]) if best else None


def _gt_bboxes(ficha: dict, ia360_dir: Path | None) -> list:
    src = str(ficha.get("fuente") or "")
    if not ia360_dir or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", src):
        return []
    gt = _read_json(Path(ia360_dir) / "gt" / f"{src}.json") or {}
    return [d for d in gt.get("danos", []) if isinstance(d, dict)]


def _valid_bbox(b):
    try:
        x, y, w, h = (float(v) for v in b)
    except (TypeError, ValueError):
        return None
    if w <= 0 or h <= 0 or not (0 <= x <= 1 and 0 <= y <= 1):
        return None
    return [x, y, min(w, 1 - x), min(h, 1 - y)]


def select_damages(ai_dir: Path, ficha: dict, accepted: list[int] | None, ia360_dir=None) -> list[dict]:
    danos = [d for d in ficha.get("danos", []) if isinstance(d, dict)]
    gt = _gt_bboxes(ficha, ia360_dir)
    for d in danos:
        if d.get("metodo_zona") == "referencia" and isinstance(d.get("id"), int) and 1 <= d["id"] <= len(gt):
            ref = gt[d["id"] - 1]
            if not _valid_bbox(d.get("bbox")):
                d["bbox"] = ref.get("bbox")
            if not d.get("detalle") and ref.get("texto"):
                d["detalle"] = ref["texto"]  # Rodi's own sentence for this damage
    if accepted is None:
        return [d for d in danos if (d.get("confianza") or 0) >= 0.5 or d.get("metodo_zona") == "referencia"]
    ia = None
    out = []
    for i in accepted:
        if i >= 1000:
            if ia is None:
                f = _read_json(ai_dir / "ficha_ia.json") or {}
                ia = {d.get("id"): d for d in f.get("danos", []) if isinstance(d, dict)}
            d = ia.get(i - 1000)
        else:
            d = next((x for x in danos if x.get("id") == i), None)
        if d is not None:
            out.append(dict(d, _accepted=True))
    return out


# --------------------------------------------------------------------------- images
def clean_frame(ai_dir: Path, d: dict) -> np.ndarray | None:
    """The damage's general frame WITHOUT the red box the AI draws on its evidence frames:
    the clean copy (`frame_limpio`, newer analyses) or, for older ones, the box outline removed
    by inpainting (its position is the damage bbox, 3 px wide in ia360/rodi_damage/pipeline.py)."""
    img = _load(ai_dir, d.get("frame_limpio"))
    if img is not None:
        return img
    img = _load(ai_dir, d.get("frame"))
    bb = _valid_bbox(d.get("bbox"))
    if img is None or bb is None or d.get("metodo_zona") == "referencia":
        return img
    h, w = img.shape[:2]
    x0, y0 = int(bb[0] * w), int(bb[1] * h)
    x1, y1 = int((bb[0] + bb[2]) * w), int((bb[1] + bb[3]) * h)
    mask = np.zeros((h, w), np.uint8)
    cv2.rectangle(mask, (x0, y0), (x1, y1), 255, 7)
    return cv2.inpaint(img, mask, 4, cv2.INPAINT_TELEA)


def _load(ai_dir: Path, rel) -> np.ndarray | None:
    if not rel or not _SAFE_REL.match(str(rel)) or ".." in str(rel):
        return None
    img = cv2.imread(str(ai_dir / rel))
    return img


def _badge(img, cx, cy, n, r):
    cx, cy = int(cx), int(cy)
    cv2.circle(img, (cx, cy), r, RED_BGR, -1, cv2.LINE_AA)
    cv2.circle(img, (cx, cy), r, (255, 255, 255), max(1, r // 9), cv2.LINE_AA)
    txt = str(n)
    fs = r / 17.0 * (0.9 if len(txt) == 1 else 0.7)
    th = max(1, int(round(fs * 1.6)))
    (tw, tht), _ = cv2.getTextSize(txt, cv2.FONT_HERSHEY_SIMPLEX, fs, th)
    cv2.putText(img, txt, (cx - tw // 2, cy + tht // 2), cv2.FONT_HERSHEY_SIMPLEX, fs,
                (255, 255, 255), th, cv2.LINE_AA)


def _annotate(img, cx, cy, ax, ay, n, thick, badge_r):
    """Red ellipse (cx,cy,semi-axes ax,ay in px) and a numbered badge at its upper right."""
    cv2.ellipse(img, (int(cx), int(cy)), (int(ax), int(ay)), 0, 0, 360, RED_BGR, thick, cv2.LINE_AA)
    bx = cx + ax * 0.72
    by = cy - ay * 0.72
    h, w = img.shape[:2]
    bx = min(max(bx, badge_r + 2), w - badge_r - 2)
    by = min(max(by, badge_r + 2), h - badge_r - 2)
    _badge(img, bx, by, n, badge_r)


def _jpeg(img, q=88) -> ImageReader:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, q])
    return ImageReader(io.BytesIO(buf.tobytes()))


def general_image(frame, bbox, n):
    img = frame.copy()
    h, w = img.shape[:2]
    if bbox:
        x, y, bw, bh = bbox
        cx, cy = (x + bw / 2) * w, (y + bh / 2) * h
        r = max(bw * w, bh * h) * 0.6
        r = min(max(r, 0.035 * w), 0.14 * w)
        _annotate(img, cx, cy, r * 1.15, r * 0.9, n, max(3, round(w / 110)), max(13, round(w / 24)))
    return img


def zoom_image(frame, bbox, n):
    h, w = frame.shape[:2]
    if bbox:
        x, y, bw, bh = bbox
        bcx, bcy, pw_, ph_ = (x + bw / 2) * w, (y + bh / 2) * h, bw * w, bh * h
        cw = max(pw_ * 2.2, 0.38 * w)
        ch = cw / 1.2
        if ph_ * 2.2 > ch:
            ch = ph_ * 2.2
            cw = ch * 1.2
        if cw > w or ch > h:
            s = min(w / cw, h / ch)
            cw, ch = cw * s, ch * s
        x0 = min(max(bcx - cw / 2, 0), w - cw)
        y0 = min(max(bcy - ch / 2, 0), h - ch)
    else:
        cw, ch = w * 2 / 3, h * 2 / 3
        x0, y0 = (w - cw) / 2, (h - ch) / 2
        bcx, bcy = w / 2, h / 2
        pw_, ph_ = cw * 0.35, ch * 0.25
    crop = frame[int(y0):int(y0 + ch), int(x0):int(x0 + cw)]
    scale = max(1.0, 720 / crop.shape[1])
    crop = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    ax = max(pw_ * scale * 0.62, 0.11 * crop.shape[1])
    ay = max(ph_ * scale * 0.7, 0.11 * crop.shape[0])
    ax, ay = min(ax, 0.42 * crop.shape[1]), min(ay, 0.42 * crop.shape[0])
    _annotate(crop, (bcx - x0) * scale, (bcy - y0) * scale, ax, ay, n, 4, 20)
    return crop


def middle_frame(session_dir: Path):
    vids = sorted(session_dir.glob("video360_*.mp4"))
    if not vids:
        return None
    cap = cv2.VideoCapture(str(vids[-1]))
    try:
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if n > 0:
            cap.set(cv2.CAP_PROP_POS_FRAMES, n // 2)
        ok, fr = cap.read()
        return fr if ok else None
    finally:
        cap.release()


# --------------------------------------------------------------------------- drawing
class _Doc:
    def __init__(self, plate: str):
        self.buf = io.BytesIO()
        self.c = canvas.Canvas(self.buf, pagesize=A4)
        self.c.setTitle("Informe d'inspecció d'entrada")
        self.c.setAuthor("Rodi Vision")
        self.plate = plate
        self.page = 0
        self.new_page(first=True)

    def new_page(self, first=False):
        c = self.c
        if not first:
            c.showPage()
        self.page += 1
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 9)
        c.drawString(MX, PH - 46, "RODI MOTOR SERVICES")
        c.setFont("Helvetica", 9)
        c.setFillColor(GREY)
        c.drawRightString(PW - MX, PH - 46, "Informe d'inspecció d'entrada" + (f" · {self.plate}" if self.plate else ""))
        c.setStrokeColor(RULE)
        c.setLineWidth(0.6)
        c.line(MX, PH - 54, PW - MX, PH - 54)
        c.line(MX, 52, PW - MX, 52)
        c.setFont("Helvetica", 8)
        c.drawString(MX, 40, "Document generat a partir del vídeo d'inspecció 360° del vehicle.")
        c.drawRightString(PW - MX, 40, f"Pàgina {self.page}")

    def text(self, x, y, s, font="Helvetica", size=10, color=INK, width=None, leading=None):
        """Wrapped text from baseline y downward; returns the y after the last line."""
        self.c.setFont(font, size)
        self.c.setFillColor(color)
        lead = leading or size * 1.4
        lines = simpleSplit(s, font, size, width) if width else [s]
        for ln in lines:
            self.c.drawString(x, y, ln)
            y -= lead
        return y

    def image(self, img, x, ytop, bw, bh):
        """Draw a numpy image inside the box (top aligned), keeping aspect; returns drawn (w,h)."""
        h, w = img.shape[:2]
        s = min(bw / w, bh / h)
        dw, dh = w * s, h * s
        self.c.drawImage(_jpeg(img), x, ytop - dh, dw, dh)
        return dw, dh

    def blank(self, x, ytop, w, h):
        self.c.setFillColor(HEAD_BG)
        self.c.rect(x, ytop - h, w, h, stroke=0, fill=1)
        self.text(x + 8, ytop - h / 2, "Imatge no disponible", size=8, color=GREY)

    def line_field(self, x, y, w):
        self.c.setStrokeColor(GREY)
        self.c.setLineWidth(0.5)
        self.c.line(x, y - 2, x + w, y - 2)


def _status(d: dict, confirmed: bool) -> tuple[str, object]:
    if d.get("estado") == "confirmado" or (confirmed and d.get("_accepted")):
        return "Confirmat", GREEN
    return "Pendent de verificar", OLIVE


def _page1(doc: _Doc, info: dict, items: list, photo, note: str, summary: str):
    c = doc.c
    y = PH - 110
    doc.text(MX + 8, y, "Informe d'estat del vehicle", "Helvetica-Bold", 22)
    doc.text(MX + 8, y - 24, "Revisió exterior a l'entrada al taller", "Helvetica", 12, GREY)
    rows = [("Matrícula", info["plate"], "Data de l'informe", date.today().strftime("%d/%m/%Y")),
            ("Vehicle", info["vehicle"], "Núm. d'ordre", info["order"]),
            ("Color", info["color"], "Quilòmetres", info["km"]),
            ("Client", info["client"], "Centre", info["center"])]
    ty = y - 56
    rh = 34
    c.setStrokeColor(RULE)
    c.setLineWidth(0.6)
    for i, (l1, v1, l2, v2) in enumerate(rows):
        base = ty - i * rh - 21
        for lx, label, val in ((MX + 8, l1, v1), (MX + 8 + CW / 2, l2, v2)):
            doc.text(lx, base, label, "Helvetica-Bold", 8.5, GREY)
            if val:
                doc.text(lx + 92, base, val, "Helvetica", 10.5, INK)
            else:
                doc.line_field(lx + 92, base, 120)
        c.setStrokeColor(RULE)
        c.line(MX, ty - (i + 1) * rh, PW - MX, ty - (i + 1) * rh)
    y = ty - len(rows) * rh - 32
    doc.text(MX, y, "Resum", "Helvetica-Bold", 14)
    tw = CW - 190 if photo is not None else CW
    y = doc.text(MX, y - 20, summary, size=10, width=tw, leading=14) - 6
    # table
    c.setFillColor(HEAD_BG)
    c.rect(MX, y - 22, tw, 24, stroke=0, fill=1)
    doc.text(MX + 8, y - 14, "Nº", "Helvetica-Bold", 9)
    doc.text(MX + 40, y - 14, "Zona", "Helvetica-Bold", 9)
    doc.text(MX + tw - 112, y - 14, "Estat", "Helvetica-Bold", 9)
    y -= 24
    for n, (d, st, col) in enumerate(items, 1):
        zl = simpleSplit(zone_name(d.get("zona", "")), "Helvetica", 9.5, tw - 170)
        sl = simpleSplit(st, "Helvetica", 9.5, 104)
        h = max(len(zl), len(sl)) * 12 + 14
        doc.text(MX + 8, y - 16, str(n), "Helvetica-Bold", 9.5)
        yy = y - 16
        for ln in zl:
            doc.text(MX + 40, yy, ln, size=9.5)
            yy -= 12
        yy = y - 16
        for ln in sl:
            doc.text(MX + tw - 112, yy, ln, size=9.5, color=col)
            yy -= 12
        y -= h
        c.setStrokeColor(RULE)
        c.line(MX, y, MX + tw, y)
    if note:
        doc.text(MX, y - 18, note, size=8.5, color=GREY, width=tw, leading=11.5)
    if photo is not None:
        bw, bh = 170, 300
        h, w = photo.shape[:2]
        s = min(bw / w, bh / h)
        top = PH - 110 - 56 - len(rows) * rh - 32 - 6
        c.drawImage(_jpeg(photo), PW - MX - w * s, top - h * s, w * s, h * s)


def _detail_row(doc: _Doc, ytop: float, n: int, d: dict, ai_dir: Path, confirmed: bool):
    c = doc.c
    frame = clean_frame(ai_dir, d)
    if frame is None:
        frame = _load(ai_dir, d.get("recorte"))
    bbox = _valid_bbox(d.get("bbox"))
    gw, gh, zw, zh = 120, 232, 190, 158
    zx = MX + gw + 14
    tx = zx + zw + 16
    tw = PW - MX - tx
    if frame is not None:
        doc.image(general_image(frame, bbox, n), MX, ytop, gw, gh)
        doc.image(zoom_image(frame, bbox, n), zx, ytop, zw, zh)
    else:
        doc.blank(MX, ytop, gw, gh)
        doc.blank(zx, ytop, zw, zh)
    # text
    y = ytop - 12
    c.setFont("Helvetica-Bold", 12)
    c.setFillColor(RED)
    c.drawString(tx, y, str(n))
    off = c.stringWidth(str(n), "Helvetica-Bold", 12) + 5
    title = simpleSplit(zone_name(d.get("zona", "")), "Helvetica-Bold", 11.5, tw - off)
    for i, ln in enumerate(title):
        doc.text(tx + off if i == 0 else tx, y, ln, "Helvetica-Bold", 11.5)
        y -= 15
    desc = d.get("detalle") or d.get("nota") or type_name(d.get("tipo", ""))
    y = doc.text(tx, y - 4, str(desc), size=9.5, width=tw, leading=13) - 4
    st, col = _status(d, confirmed)
    doc.text(tx, y, "Estat: ", "Helvetica-Bold", 9.5)
    doc.text(tx + c.stringWidth("Estat: ", "Helvetica-Bold", 9.5), y, st, "Helvetica-Bold", 9.5, col)
    doc.text(tx, y - 20, "Esquerra: vista general. Dreta: ampliació de la zona.", size=8.5, color=GREY,
             width=tw, leading=11.5)


def _tires_page(doc: _Doc, analyses: dict):
    c = doc.c
    y = PH - 100
    doc.text(MX + 8, y, "Estat dels pneumàtics", "Helvetica-Bold", 18)
    doc.text(MX + 8, y - 20, "Mesures i dades llegides a cada roda. «No mesurat» indica que no s'ha pres la dada.",
             size=9.5, color=GREY)
    cols = [("Posició", 0, 96), ("Mida", 96, 90), ("Marca", 186, 70), ("DOT", 256, 62),
            ("Prof. int.", 318, 56), ("Prof. cen.", 374, 56), ("Prof. ext.", 430, 56)]
    y -= 56
    c.setFillColor(HEAD_BG)
    c.rect(MX, y - 8, CW, 26, stroke=0, fill=1)
    for name, off, _ in cols:
        doc.text(MX + 6 + off, y, name, "Helvetica-Bold", 8.5)
    y -= 8
    for key, label in TIRE_LABELS:
        a = analyses.get(key)
        sw = getattr(a, "sidewall", None)
        td = getattr(a, "tread_depth", None)

        def mm(v):
            return f"{v:.1f} mm" if isinstance(v, (int, float)) else "no mesurat"
        size = (getattr(sw, "size_text", None) or getattr(sw, "raw_text", None) or "no mesurat") if sw else "no mesurat"
        brand = (getattr(sw, "brand", None) or "no mesurat") if sw else "no mesurat"
        dot = getattr(getattr(sw, "dot", None), "raw", None) if sw else None
        vals = [label, size, brand, dot or "no mesurat",
                mm(getattr(td, "inner_mm", None)), mm(getattr(td, "center_mm", None)),
                mm(getattr(td, "outer_mm", None))]
        y -= 30
        for (name, off, w), v in zip(cols, vals):
            s = v
            fs = 8.5 if off else 9.5
            while len(s) > 3 and c.stringWidth(s, "Helvetica", fs) > w - 8:
                s = s[:-2]
            doc.text(MX + 6 + off, y, s + ("…" if s != v else ""), "Helvetica-Bold" if off == 0 else "Helvetica",
                     fs, GREY if v == "no mesurat" else INK)
        c.setStrokeColor(RULE)
        c.line(MX, y - 10, PW - MX, y - 10)
        y -= 0
    doc.text(MX, y - 34, "Les profunditats de pas només s'indiquen quan s'han mesurat amb la moneda de referència "
             "o un galga. Valor legal mínim: 1,6 mm.", size=8.5, color=GREY, width=CW, leading=11.5)


def _conformity_page(doc: _Doc):
    c = doc.c
    y = PH - 100
    doc.text(MX + 8, y, "Conformitat del client", "Helvetica-Bold", 18)
    y = doc.text(MX, y - 28, "El client declara haver revisat aquest informe d'estat exterior del vehicle a l'entrada "
                 "al taller i reconeix que els desperfectes que hi consten existien abans de la intervenció.",
                 size=10, width=CW, leading=14.5) - 8
    for label in ("Conforme amb l'informe", "Conforme amb observacions (indicades a sota)"):
        c.setStrokeColor(INK)
        c.setLineWidth(0.8)
        c.rect(MX + 8, y - 9, 11, 11, stroke=1, fill=0)
        doc.text(MX + 28, y - 7, label, size=10.5)
        y -= 24
    y -= 14
    doc.text(MX, y, "Observacions", "Helvetica-Bold", 11)
    for _ in range(3):
        y -= 26
        c.setStrokeColor(RULE)
        c.line(MX, y, PW - MX, y)
    y -= 40
    bw = (CW - 24) / 2
    bh = 250
    for i, title in enumerate(("Client", "Recepció · Rodi Motor Services")):
        x = MX + i * (bw + 24)
        c.setStrokeColor(RULE)
        c.setLineWidth(0.8)
        c.rect(x, y - bh, bw, bh, stroke=1, fill=0)
        doc.text(x + 12, y - 22, title, "Helvetica-Bold", 11)
        fy = y - 52
        for lab in ("Nom i cognoms", "DNI", "NIE", "Data"):
            doc.text(x + 12, fy, lab, size=8.5, color=GREY)
            doc.line_field(x + 12 + 70, fy, bw - 94)
            fy -= 26
        doc.text(x + 12, fy - 4, "Signatura", size=8.5, color=GREY)
        c.setStrokeColor(RULE)
        c.rect(x + 12, y - bh + 12, bw - 24, bh - 52 - 4 * 26 - 36 + 20 - 20, stroke=1, fill=0)


# --------------------------------------------------------------------------- public API
def generate_inspection_report_pdf(session_dir: Path, analyses: dict, *, session: str = "",
                                   plate: str = "", vehicle: str = "", color: str = "", km: str = "",
                                   order: str = "", client: str = "", center: str = "",
                                   accepted: list[int] | None = None, confirmed: bool = False,
                                   video: str | None = None, ia360_dir: Path | None = None) -> bytes:
    session_dir = Path(session_dir)
    found = find_video(session_dir, video)
    ai_dir, ficha = found if found else (None, {})
    damages = select_damages(ai_dir, ficha, accepted, ia360_dir) if found else []
    items = [(d, *_status(d, confirmed)) for d in damages]

    doc = _Doc(plate)
    n = len(items)
    if n == 0:
        summary = "No s'han detectat danys."
    elif all(st == "Confirmat" for _, st, _ in items):
        summary = (f"S'ha anotat {n} dany confirmat." if n == 1 else f"S'han anotat {n} danys confirmats.")
    else:
        summary = ((f"S'ha anotat {n} dany acceptat" if n == 1 else f"S'han anotat {n} danys acceptats")
                   + " que es revisaran amb el client, amb el vehicle eixut, abans de signar.")
    photo = None
    if items and found:
        photo = clean_frame(ai_dir, items[0][0])  # without the AI's red box
    if photo is None:
        photo = middle_frame(session_dir)
    if photo is None and items and found:
        photo = _load(ai_dir, items[0][0].get("frame"))
    unseen = [zone_name(z) for z in ficha.get("zonas_sin_ver", []) if isinstance(z, str)] if found else []
    note = ("Zones no vistes: " + ", ".join(unseen) + ".") if unseen else ""
    _page1(doc, dict(plate=plate, vehicle=vehicle, color=color, km=km, order=order, client=client, center=center),
           items, photo, note, summary)

    row_h = 300
    for i, (d, _, _) in enumerate(items):
        if i % 2 == 0:
            doc.new_page()
            doc.text(MX + 8, PH - 96, "Detall dels desperfectes", "Helvetica-Bold", 14)
        top = PH - 122 - (i % 2) * row_h
        _detail_row(doc, top, i + 1, d, ai_dir, confirmed)
        doc.c.setStrokeColor(RULE)
        doc.c.setLineWidth(0.6)
        doc.c.line(MX, top - row_h + 22, PW - MX, top - row_h + 22)

    doc.new_page()
    _tires_page(doc, analyses)
    doc.new_page()
    _conformity_page(doc)
    doc.c.save()
    return doc.buf.getvalue()
