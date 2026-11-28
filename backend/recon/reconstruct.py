"""Reconstruct the customer's car from a 360° walk-around video (Gaussian Splatting).

    python reconstruct.py <video> <out_dir> [--iters 3000] [--frames 150] [--opensplat BIN]

Runs with a Python that has pycolmap + opencv + numpy (on the Mac Mini: the spike venv
~/rodi/splat-spike/.venv) and the OpenSplat binary (CPU: its Metal backend leaks memory
until OOM on this Mac). Never imported by the backend: the demo launches it as a niced
subprocess and only reads `<out_dir>/status.json`, which this script rewrites atomically
at every stage.

Pipeline (validated in the spike, see docs/SHARED_MEMORY.md):
 1. frames: the sharpest frame of each of N equal time bins (≤1600 px long side).
 2. SfM: pycolmap, single SIMPLE_RADIAL camera, SEQUENTIAL matching (overlap 12,
    quadratic). Exhaustive matching and loop closure produce ~180° pose flips on cars
    (front/back and left/right look alike), so they are not used.
 3. OpenSplat on the largest model, CPU.
 4. .ply -> antimatter15 .splat (32 B/gaussian) in an approximate car frame from the
    camera loop: z = up (mean camera up), x = long axis of the loop (sign ambiguous),
    origin = loop centre; `model.splat` cropped to the car, `full.splat` uncropped.

Honesty: status.json carries registered/total frames, the number of SfM models and a
pose-flip check, so the UI can say "parcial" / "dubtosa" instead of pretending.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np


# ----------------------------------------------------------------------------- status
class Status:
    def __init__(self, out: Path):
        self.path = out / "status.json"
        self.data = {"status": "running", "stage": "starting", "progress": 0.0,
                     "started": time.strftime("%Y-%m-%dT%H:%M:%S"), "pid": os.getpid()}
        self.t0 = time.time()
        self.write()

    def write(self, **kw):
        self.data.update(kw)
        self.data["elapsed_s"] = round(time.time() - self.t0, 1)
        tmp = self.path.with_name(f".{self.path.name}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(self.data, indent=1, ensure_ascii=False))
        os.replace(tmp, self.path)


# Rough share of the total time per stage (CPU, 720p, 150 frames, 3000 iters).
STAGES = {"frames": (0.0, 0.04), "sfm": (0.04, 0.16), "splat": (0.16, 0.97), "export": (0.97, 1.0)}


def stage(st: Status, name: str, frac: float = 0.0, **kw):
    a, b = STAGES[name]
    st.write(stage=name, progress=round(a + (b - a) * frac, 3), **kw)


# ----------------------------------------------------------------------------- 1. frames
def extract_frames(video: Path, out: Path, n_out: int) -> dict:
    import cv2
    out.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video))
    sharp = []
    while True:  # pass 1: sharpness only (keeps memory flat for long videos)
        ok, f = cap.read()
        if not ok:
            break
        g = cv2.cvtColor(cv2.resize(f, None, fx=0.5, fy=0.5), cv2.COLOR_BGR2GRAY)
        sharp.append(cv2.Laplacian(g, cv2.CV_64F).var())
    cap.release()
    n = len(sharp)
    if n < 30:
        raise RuntimeError(f"vídeo massa curt o il·legible ({n} fotogrames)")
    bins = np.array_split(np.arange(n), min(n_out, n))
    keep = {int(b[np.argmax([sharp[j] for j in b])]): k for k, b in enumerate(bins) if len(b)}
    cap = cv2.VideoCapture(str(video))
    i = 0
    shape = None
    while True:  # pass 2: write the chosen frames
        ok, f = cap.read()
        if not ok:
            break
        if i in keep:
            shape = f.shape
            s = 1600 / max(f.shape[:2])
            if s < 1:
                f = cv2.resize(f, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
            cv2.imwrite(str(out / f"f{keep[i]:04d}.jpg"), f, [cv2.IMWRITE_JPEG_QUALITY, 95])
        i += 1
    cap.release()
    return {"video_frames": n, "frames": len(keep), "width": shape[1] if shape else None,
            "height": shape[0] if shape else None}


# ----------------------------------------------------------------------------- 2. SfM
def run_sfm(work: Path, threads: int) -> dict:
    import pycolmap
    img, db, sp = work / "images", work / "database.db", work / "sparse"
    db.unlink(missing_ok=True)
    shutil.rmtree(sp, ignore_errors=True)
    sp.mkdir()
    eo = pycolmap.FeatureExtractionOptions(); eo.num_threads = threads; eo.use_gpu = False; eo.max_image_size = 1600
    ro = pycolmap.ImageReaderOptions(); ro.camera_model = "SIMPLE_RADIAL"
    pycolmap.extract_features(str(db), str(img), camera_mode=pycolmap.CameraMode.SINGLE,
                              reader_options=ro, extraction_options=eo, device=pycolmap.Device.cpu)
    mo = pycolmap.FeatureMatchingOptions(); mo.num_threads = threads; mo.use_gpu = False
    po = pycolmap.SequentialPairingOptions(); po.overlap = 12; po.quadratic_overlap = True; po.num_threads = threads
    pycolmap.match_sequential(str(db), matching_options=mo, pairing_options=po, device=pycolmap.Device.cpu)
    op = pycolmap.IncrementalPipelineOptions(); op.num_threads = threads
    recs = pycolmap.incremental_mapping(str(db), str(img), str(sp), options=op)
    if not recs:
        raise RuntimeError("la reconstrucció 3D (SfM) no ha pogut situar els fotogrames")
    best_k = max(recs, key=lambda k: recs[k].num_reg_images())
    rec = recs[best_k]
    total = len(list(img.glob("*.jpg")))
    # Pose-flip check: consecutive frames of a continuous walk-around never turn > 120°.
    ims = sorted(rec.images.values(), key=lambda im: im.name)
    flips = 0
    for a, b in zip(ims, ims[1:]):
        ra, rb = a.cam_from_world().rotation.matrix(), b.cam_from_world().rotation.matrix()
        ang = np.degrees(np.arccos(np.clip((np.trace(ra @ rb.T) - 1) / 2, -1, 1)))
        flips += int(ang > 120)
    # OpenSplat project: images + sparse/0 with only the best model.
    proj = work / "os"
    shutil.rmtree(proj, ignore_errors=True)
    (proj / "sparse" / "0").mkdir(parents=True)
    os.symlink("../images", proj / "images")
    rec.write(str(proj / "sparse" / "0"))
    return {"registered": rec.num_reg_images(), "total": total, "models": len(recs),
            "points3d": rec.num_points3D(), "reproj_px": round(rec.compute_mean_reprojection_error(), 3),
            "pose_flips": flips}


# ----------------------------------------------------------------------------- 3. OpenSplat
def run_opensplat(work: Path, binary: str, iters: int, st: Status) -> Path:
    out = work / "splat.ply"
    cmd = [binary, str(work / "os"), "--cpu", "-n", str(iters), "--refine-every", "300",
           "--densify-until", str(int(iters * 0.72)), "-o", str(out)]
    log = open(work / "opensplat.log", "w")
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    step_re = re.compile(r"Step (\d+):")
    last = 0.0
    for line in p.stdout:  # "Step 2103: 0.0872 [70%]"
        log.write(line)
        m = step_re.search(line)
        if m and time.time() - last > 3:
            last = time.time()
            stage(st, "splat", int(m.group(1)) / iters, step=int(m.group(1)), iters=iters)
    rc = p.wait()
    log.close()
    if rc != 0 or not out.exists():
        raise RuntimeError(f"OpenSplat ha fallat (codi {rc})")
    return out


# ----------------------------------------------------------------------------- 4. export
def ply_to_splat(ply: Path, sparse: Path, out: Path, crop: float) -> dict:
    """OpenSplat .ply -> .splat in an approximate car frame (from the spike's ply2splat.py)."""
    import pycolmap
    with open(ply, "rb") as f:
        props, n = [], 0
        while True:
            line = f.readline().decode().strip()
            if line.startswith("element vertex"):
                n = int(line.split()[-1])
            elif line.startswith("property"):
                props.append(line.split()[-1])
            elif line == "end_header":
                break
        d = np.frombuffer(f.read(n * 4 * len(props)), dtype=np.float32).reshape(n, len(props))
    P = {k: d[:, i] for i, k in enumerate(props)}
    xyz = np.stack([P["x"], P["y"], P["z"]], 1)
    r = pycolmap.Reconstruction(str(sparse))
    R = np.array([im.cam_from_world().rotation.matrix() for im in r.images.values()])
    C = np.array([im.projection_center() for im in r.images.values()])
    up = -R[:, 1, :].mean(0); up /= np.linalg.norm(up)
    c0 = C.mean(0); X = C - c0; Xh = X - np.outer(X @ up, up)
    ev = np.linalg.svd(Xh, full_matrices=False)[2]
    ax = ev[0] - up * (ev[0] @ up); ax /= np.linalg.norm(ax)
    ay = np.cross(up, ax)
    M = np.stack([ax, ay, up])  # world -> car rows, z up
    cam_h = X @ up
    ring = np.linalg.norm(Xh @ np.stack([ax, ay]).T, axis=1)
    xyz_c = (xyz - c0) @ M.T
    keep = np.ones(n, bool)
    if crop > 0:
        rad = np.hypot(xyz_c[:, 0], xyz_c[:, 1])
        keep = rad < crop * np.percentile(ring, 10)
        keep &= np.abs(xyz_c[:, 2] - np.median(cam_h)) < np.percentile(ring, 10)
    xyz_c = xyz_c[keep]
    scale = np.exp(np.stack([P["scale_0"], P["scale_1"], P["scale_2"]], 1))[keep]
    sh_c0 = 0.28209479177387814
    rgb = np.clip((0.5 + sh_c0 * np.stack([P["f_dc_0"], P["f_dc_1"], P["f_dc_2"]], 1)) * 255, 0, 255)[keep]
    op = (1 / (1 + np.exp(-P["opacity"])))[keep]
    q = np.stack([P["rot_0"], P["rot_1"], P["rot_2"], P["rot_3"]], 1)[keep]
    q /= np.linalg.norm(q, axis=1, keepdims=True)  # w, x, y, z

    U, _, Vt = np.linalg.svd(M); Mo = U @ Vt
    if np.linalg.det(Mo) < 0:
        Mo[2] *= -1
    w = np.sqrt(max(0, 1 + Mo[0, 0] + Mo[1, 1] + Mo[2, 2])) / 2
    w1, x1, y1, z1 = w, (Mo[2, 1] - Mo[1, 2]) / (4 * w), (Mo[0, 2] - Mo[2, 0]) / (4 * w), (Mo[1, 0] - Mo[0, 1]) / (4 * w)
    w2, x2, y2, z2 = q.T
    q = np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                  w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], 1)
    order = np.argsort(-(scale.prod(1)) * op)
    buf = np.zeros(len(order), dtype=[("p", "<f4", 3), ("s", "<f4", 3), ("c", "u1", 4), ("r", "u1", 4)])
    buf["p"] = xyz_c[order]; buf["s"] = scale[order]
    buf["c"] = np.concatenate([rgb[order], (op[order, None] * 255)], 1).astype(np.uint8)
    buf["r"] = np.clip(q[order] * 128 + 128, 0, 255).astype(np.uint8)
    buf.tofile(out)
    return {"gaussians": int(len(order)), "gaussians_total": int(n), "bytes": int(buf.nbytes),
            "ring_radius": float(np.percentile(ring, 50)), "ring_radius_p10": float(np.percentile(ring, 10)),
            "cam_height": float(np.median(cam_h))}


# ----------------------------------------------------------------------------- main
def quality(sfm: dict) -> tuple[str, list[str]]:
    notes = []
    ratio = sfm["registered"] / max(sfm["total"], 1)
    if sfm["pose_flips"]:
        notes.append(f"{sfm['pose_flips']} salt(s) de càmera de >120°: el model pot barrejar davant i darrere")
    if ratio < 0.85:
        notes.append(f"només {sfm['registered']} de {sfm['total']} fotogrames situats: falten parts del cotxe")
    if sfm["models"] > 1:
        notes.append(f"el recorregut s'ha partit en {sfm['models']} trossos; es mostra el més gran")
    if sfm["pose_flips"]:
        return "dubtosa", notes
    return ("parcial" if notes else "bona"), notes


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("video", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--iters", type=int, default=3000)
    ap.add_argument("--frames", type=int, default=150)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--opensplat", default=os.environ.get("OPENSPLAT_BIN", "opensplat"))
    ap.add_argument("--keep-work", action="store_true", help="keep frames/database (debug)")
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    work = a.out / "work"
    st = Status(a.out)
    try:
        stage(st, "frames")
        fr = extract_frames(a.video, work / "images", a.frames)
        stage(st, "sfm", frames=fr)
        sfm = run_sfm(work, a.threads)
        q, notes = quality(sfm)
        stage(st, "splat", sfm=sfm, quality=q, notes=notes)
        ply = run_opensplat(work, a.opensplat, a.iters, st)
        stage(st, "export")
        info = ply_to_splat(ply, work / "os" / "sparse" / "0", a.out / "model.splat", crop=0.9)
        info_full = ply_to_splat(ply, work / "os" / "sparse" / "0", a.out / "full.splat", crop=0)
        if not a.keep_work:
            shutil.rmtree(work, ignore_errors=True)  # frames hold the customer's car: don't keep them
        st.write(status="done", stage="done", progress=1.0, model=info,
                 full={"gaussians": info_full["gaussians"], "bytes": info_full["bytes"]},
                 iters=a.iters, axes="x = eix llarg del recorregut (sentit ambigu), z = amunt; escala arbitrària")
        return 0
    except Exception as e:  # noqa: BLE001 - surface every failure to the UI
        st.write(status="error", error=f"{type(e).__name__}: {e}"[:400])
        return 1


if __name__ == "__main__":
    sys.exit(main())
