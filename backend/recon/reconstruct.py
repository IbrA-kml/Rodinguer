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
                     "started": time.strftime("%Y-%m-%dT%H:%M:%S"), "pid": os.getpid(),
                     "preview": {"frames": [], "checkpoints": []}}
        self.t0 = time.time()
        self.write()

    def write(self, **kw):
        self.data.update(kw)
        self.data["elapsed_s"] = round(time.time() - self.t0, 1)
        tmp = self.path.with_name(f".{self.path.name}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(self.data, indent=1, ensure_ascii=False))
        os.replace(tmp, self.path)


# Rough share of the total time per stage (CPU, 720p, 150 frames, 3000 iters).
STAGES = {"frames": (0.0, 0.04), "sfm": (0.04, 0.5), "splat": (0.5, 0.97), "export": (0.97, 1.0)}


def stage(st: Status, name: str, frac: float = 0.0, **kw):
    a, b = STAGES[name]
    st.write(stage=name, progress=round(a + (b - a) * frac, 3), **kw)


# ----------------------------------------------------------------------------- 1. frames
def extract_frames(video: Path, out: Path, n_out: int, st: Status, preview: Path) -> dict:
    import cv2
    out.mkdir(parents=True, exist_ok=True)
    (preview / "frames").mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video))
    sharp = []
    while True:  # pass 1: sharpness only (keeps memory flat for long videos)
        ok, f = cap.read()
        if not ok:
            break
        g = cv2.cvtColor(cv2.resize(f, None, fx=0.5, fy=0.5), cv2.COLOR_BGR2GRAY)
        sharp.append(cv2.Laplacian(g, cv2.CV_64F).var())
        if len(sharp) % 60 == 0:
            stage(st, "frames", 0.0)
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
            name = f"f{keep[i]:04d}.jpg"
            cv2.imwrite(str(out / name), f, [cv2.IMWRITE_JPEG_QUALITY, 95])
            t = 192 / max(f.shape[:2])
            cv2.imwrite(str(preview / "frames" / name), cv2.resize(f, None, fx=t, fy=t, interpolation=cv2.INTER_AREA),
                        [cv2.IMWRITE_JPEG_QUALITY, 78])
            st.data["preview"]["frames"].append(f"frames/{name}")
            if len(st.data["preview"]["frames"]) % 5 == 0:
                stage(st, "frames", len(st.data["preview"]["frames"]) / len(keep))
        i += 1
    cap.release()
    return {"video_frames": n, "frames": len(keep), "width": shape[1] if shape else None,
            "height": shape[0] if shape else None}


# ----------------------------------------------------------------------------- car frame
class CarFrame:
    """Approximate car frame from the camera loop: z = up (mean camera up), x = long axis of
    the loop (sign ambiguous), origin = loop centre. Arbitrary SfM scale."""

    def __init__(self, rec):
        R = np.array([im.cam_from_world().rotation.matrix() for im in rec.images.values()])
        C = np.array([im.projection_center() for im in rec.images.values()])
        up_cam = -R[:, 1, :].mean(0); up_cam /= np.linalg.norm(up_cam)
        self.c0 = C.mean(0); X = C - self.c0
        # True vertical = normal of the plane the phone moves in while walking around the car
        # (height stays roughly constant). The phone's own "down" is only trusted for the sign:
        # a tilted or sideways phone made the car 4x taller than long on several example videos.
        sv, vt = np.linalg.svd(X, full_matrices=False)[1:]
        normal = vt[2] / np.linalg.norm(vt[2])
        if sv[2] < 0.5 * sv[1]:
            up = normal * (1 if normal @ up_cam >= 0 else -1)
        else:  # not a planar walk (very short arc): fall back to the phone orientation
            up = up_cam
        Xh = X - np.outer(X @ up, up)
        ev = np.linalg.svd(Xh, full_matrices=False)[2]
        ax = ev[0] - up * (ev[0] @ up); ax /= np.linalg.norm(ax)
        self.M = np.stack([ax, np.cross(up, ax), up])  # world -> car rows
        U, _, Vt = np.linalg.svd(self.M); Mo = U @ Vt
        if np.linalg.det(Mo) < 0:
            Mo[2] *= -1
        self.Mo = Mo
        # Centre on the car, not on the camera path: a partial walk (fragmented SfM) is an
        # arc whose centroid can be metres away from the car. Use the sparse points.
        self.offset = np.zeros(3)
        pts = np.array([p.xyz for p in rec.points3D.values()])
        if len(pts) >= 50:
            P = (pts - self.c0) @ self.M.T
            self.offset = np.array([np.median(P[:, 0]), np.median(P[:, 1]), 0.0])
            P -= self.offset
            rad = np.hypot(P[:, 0], P[:, 1])
            self.crop_r = float(np.percentile(rad, 70)) * 1.15
            self.crop_z = (float(np.percentile(P[:, 2], 2)), float(np.percentile(P[:, 2], 98)))
        else:
            self.crop_r, self.crop_z = None, None
        C2 = self.points(C)
        self.cam_h = C2[:, 2]
        self.ring = np.hypot(C2[:, 0], C2[:, 1])

    def points(self, xyz):
        return (xyz - self.c0) @ self.M.T - self.offset


def mat2quat(m):
    w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    if w < 1e-6:  # 180° rotations: fall back to the largest diagonal
        i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3
        v = np.zeros(4); v[i + 1] = np.sqrt(max(0, 1 + m[i, i] - m[j, j] - m[k, k])) / 2
        v[j + 1] = (m[j, i] + m[i, j]) / (4 * v[i + 1]); v[k + 1] = (m[k, i] + m[i, k]) / (4 * v[i + 1])
        v[0] = (m[k, j] - m[j, k]) / (4 * v[i + 1]); return v
    return np.array([w, (m[2, 1] - m[1, 2]) / (4 * w), (m[0, 2] - m[2, 0]) / (4 * w), (m[1, 0] - m[0, 1]) / (4 * w)])


TEX_FRAMES = 16      # frames kept to colour the clean car (per-vertex projection in the browser)
TEX_LONG_SIDE = 480  # px: enough for per-vertex colour, light to download and to read on a phone


def write_sfm_preview(rec, frame: CarFrame, path: Path, total: int, max_points: int = 6000,
                      images: Path | None = None):
    import cv2
    ims = sorted(rec.images.values(), key=lambda im: im.name)
    tex_idx = set(np.linspace(0, len(ims) - 1, min(TEX_FRAMES, len(ims))).round().astype(int).tolist()) if ims else set()
    tex_dir = path.parent / "tex"
    tex_dir.mkdir(exist_ok=True)
    tex_scale = None
    cams = []
    for i, im in enumerate(ims):
        rcw = im.cam_from_world().rotation.matrix()
        p = frame.points(im.projection_center()[None])[0]
        q = mat2quat(frame.Mo @ rcw.T)  # camera -> car
        cam = {"p": [round(float(v), 4) for v in p], "q": [round(float(v), 5) for v in q], "img": f"frames/{im.name}"}
        if images is not None and i in tex_idx:
            src = cv2.imread(str(images / im.name))
            if src is not None:
                t = TEX_LONG_SIDE / max(src.shape[:2])
                cv2.imwrite(str(tex_dir / im.name), cv2.resize(src, None, fx=t, fy=t, interpolation=cv2.INTER_AREA),
                            [cv2.IMWRITE_JPEG_QUALITY, 85])
                cam["tex"] = f"tex/{im.name}"
                tex_scale = t
        cams.append(cam)
    pts = list(rec.points3D.values())
    if len(pts) > max_points:
        idx = np.random.default_rng(0).choice(len(pts), max_points, replace=False)
        pts = [pts[i] for i in idx]
    xyz = frame.points(np.array([p.xyz for p in pts])) if pts else np.zeros((0, 3))
    rgb = np.array([p.color for p in pts]) if pts else np.zeros((0, 3))
    data = {"frame": "car, z up, x = long axis of the camera loop (sign ambiguous), origin = loop centre, arbitrary scale",
            "ring_radius": float(np.percentile(frame.ring, 50)), "cameras": cams,
            "points": {"xyz": [round(float(v), 4) for v in xyz.ravel()], "rgb": [int(v) for v in rgb.ravel()]},
            "registered": len(ims), "total": total}
    if ims:
        c = rec.cameras[ims[0].camera_id]  # single shared camera (CameraMode.SINGLE)
        s = tex_scale or 1.0
        prm = [float(v) for v in c.params]  # SIMPLE_RADIAL: f, cx, cy, k
        data["intrinsics"] = {  # for the tex/ images: pixels scaled by s, k unchanged (normalised coords)
            "model": str(c.model).split(".")[-1], "width": round(c.width * s), "height": round(c.height * s),
            "f": prm[0] * s, "cx": prm[1] * s, "cy": prm[2] * s, "k": prm[3] if len(prm) > 3 else 0.0}
    path.write_text(json.dumps(data, separators=(",", ":")))


# ----------------------------------------------------------------------------- 2. SfM
def count_flips(rec) -> int:
    """Pose-flip check: consecutive frames of a continuous walk-around never turn > 120°."""
    ims = sorted(rec.images.values(), key=lambda im: im.name)
    n = 0
    for a, b in zip(ims, ims[1:]):
        ra, rb = a.cam_from_world().rotation.matrix(), b.cam_from_world().rotation.matrix()
        n += int(np.degrees(np.arccos(np.clip((np.trace(ra @ rb.T) - 1) / 2, -1, 1))) > 120)
    return n



def run_sfm(work: Path, threads: int, preview: Path) -> dict:
    import pycolmap
    img, db, sp = work / "images", work / "database.db", work / "sparse"
    db.unlink(missing_ok=True)
    shutil.rmtree(sp, ignore_errors=True)
    sp.mkdir()
    eo = pycolmap.FeatureExtractionOptions(); eo.num_threads = threads; eo.use_gpu = False; eo.max_image_size = 1024  # enough for SfM, ~2x faster than 1600
    ro = pycolmap.ImageReaderOptions(); ro.camera_model = "SIMPLE_RADIAL"
    pycolmap.extract_features(str(db), str(img), camera_mode=pycolmap.CameraMode.SINGLE,
                              reader_options=ro, extraction_options=eo, device=pycolmap.Device.cpu)
    mo = pycolmap.FeatureMatchingOptions(); mo.num_threads = threads; mo.use_gpu = False
    po = pycolmap.SequentialPairingOptions(); po.overlap = 15; po.quadratic_overlap = True; po.num_threads = threads
    pycolmap.match_sequential(str(db), matching_options=mo, pairing_options=po, device=pycolmap.Device.cpu)
    total = len(list(img.glob("*.jpg")))
    # Global mapper (GLOMAP in COLMAP 4): on a real 25 s walk-around it placed 240/240 frames in
    # one model, vs 146/240 in 3 pieces for the incremental mapper. Incremental stays as fallback.
    recs = {}
    method = "global"
    try:
        r = pycolmap.global_mapping(str(db), str(img), str(sp), options=pycolmap.GlobalPipelineOptions())
        recs = r if isinstance(r, dict) else ({0: r} if r is not None else {})
    except Exception:  # noqa: BLE001
        recs = {}
    rec = max(recs.values(), key=lambda r: r.num_reg_images()) if recs else None
    if rec is None or rec.num_reg_images() < 0.5 * total or count_flips(rec):
        # Global failed, placed too few frames or flipped part of the walk (front/back mixed up):
        # try the incremental mapper too and keep the best (no flips first, then most frames).
        sp2 = work / "sparse_inc"
        shutil.rmtree(sp2, ignore_errors=True); sp2.mkdir()
        op = pycolmap.IncrementalPipelineOptions(); op.num_threads = threads
        inc = pycolmap.incremental_mapping(str(db), str(img), str(sp2), options=op)
        rec_inc = max(inc.values(), key=lambda r: r.num_reg_images()) if inc else None
        cands = [(r, m) for r, m in ((rec, "global"), (rec_inc, "incremental")) if r is not None]
        if not cands:
            raise RuntimeError("la reconstrucció 3D (SfM) no ha pogut situar els fotogrames")
        rec, method = max(cands, key=lambda rm: (count_flips(rm[0]) == 0, rm[0].num_reg_images()))
        recs = inc if method == "incremental" else recs
    flips = count_flips(rec)
    # OpenSplat project: images + sparse/0 with only the best model.
    proj = work / "os"
    shutil.rmtree(proj, ignore_errors=True)
    (proj / "sparse" / "0").mkdir(parents=True)
    os.symlink("../images", proj / "images")
    rec.write(str(proj / "sparse" / "0"))
    try:
        write_sfm_preview(rec, CarFrame(rec), preview / "sfm.json", total, images=img)
    except Exception:  # noqa: BLE001 - the preview must never break the reconstruction
        pass
    return {"registered": rec.num_reg_images(), "total": total, "models": len(recs),
            "points3d": rec.num_points3D(), "reproj_px": round(rec.compute_mean_reprojection_error(), 3),
            "pose_flips": flips, "method": method}


# ----------------------------------------------------------------------------- 3. OpenSplat
SAVE_EVERY = 300


def run_opensplat(work: Path, binary: str, iters: int, st: Status, preview: Path, downscale: int = 2) -> Path:
    out = work / "splat.ply"
    cmd = [binary, str(work / "os"), "--cpu", "-n", str(iters), "--refine-every", "300",
           "--densify-until", str(int(iters * 0.72)), "-s", str(SAVE_EVERY), "-o", str(out),
           "-d", str(downscale)]
    sparse = work / "os" / "sparse" / "0"
    frame = None
    done_ckpt: set[int] = set()

    def publish_checkpoints():
        nonlocal frame
        for f in sorted(work.glob("splat_*.ply")):
            try:
                step = int(f.stem.rsplit("_", 1)[1])
            except ValueError:
                continue
            if step in done_ckpt:
                continue
            done_ckpt.add(step)
            try:
                import pycolmap
                if frame is None:
                    frame = CarFrame(pycolmap.Reconstruction(str(sparse)))
                name = f"splat_{step:05d}.splat"
                info = ply_to_splat(f, frame, preview / name, crop=0.9)
                st.data["preview"]["checkpoints"].append({"step": step, "file": name, "gaussians": info["gaussians"]})
            except Exception:  # noqa: BLE001 - half-written file or preview failure: skip it
                done_ckpt.discard(step)
                continue
            f.unlink(missing_ok=True)  # checkpoints are big; the preview .splat is enough
    log = open(work / "opensplat.log", "w")
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    step_re = re.compile(r"Step (\d+):")
    last = 0.0
    for line in p.stdout:  # "Step 2103: 0.0872 [70%]"
        log.write(line)
        m = step_re.search(line)
        if m and time.time() - last > 2:
            last = time.time()
            if int(m.group(1)) % SAVE_EVERY < 40:
                publish_checkpoints()
            stage(st, "splat", int(m.group(1)) / iters, step=int(m.group(1)), iters=iters)
    rc = p.wait()
    log.close()
    publish_checkpoints()
    if rc != 0 or not out.exists():
        raise RuntimeError(f"OpenSplat ha fallat (codi {rc})")
    return out


# ----------------------------------------------------------------------------- 4. export
def ply_to_splat(ply: Path, frame: "CarFrame", out: Path, crop: float) -> dict:
    """OpenSplat .ply -> .splat in the approximate car frame (from the spike's ply2splat.py)."""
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
    ring, cam_h = frame.ring, frame.cam_h
    xyz_c = frame.points(xyz)
    keep = np.ones(n, bool)
    cropped = False
    if crop > 0 and frame.crop_r:
        rad = np.hypot(xyz_c[:, 0], xyz_c[:, 1])
        z0, z1 = frame.crop_z
        dz = (z1 - z0) * 0.1
        k = (rad < frame.crop_r) & (xyz_c[:, 2] > z0 - dz) & (xyz_c[:, 2] < z1 + dz)
        if k.sum() >= 0.2 * n:   # never let the crop eat the car: below 20 % keep everything
            keep, cropped = k, True
    xyz_c = xyz_c[keep]
    scale = np.exp(np.stack([P["scale_0"], P["scale_1"], P["scale_2"]], 1))[keep]
    sh_c0 = 0.28209479177387814
    rgb = np.clip((0.5 + sh_c0 * np.stack([P["f_dc_0"], P["f_dc_1"], P["f_dc_2"]], 1)) * 255, 0, 255)[keep]
    op = (1 / (1 + np.exp(-P["opacity"])))[keep]
    q = np.stack([P["rot_0"], P["rot_1"], P["rot_2"], P["rot_3"]], 1)[keep]
    q /= np.linalg.norm(q, axis=1, keepdims=True)  # w, x, y, z

    w1, x1, y1, z1 = mat2quat(frame.Mo)
    w2, x2, y2, z2 = q.T
    q = np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                  w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], 1)
    order = np.argsort(-(scale.prod(1)) * op)
    buf = np.zeros(len(order), dtype=[("p", "<f4", 3), ("s", "<f4", 3), ("c", "u1", 4), ("r", "u1", 4)])
    buf["p"] = xyz_c[order]; buf["s"] = scale[order]
    buf["c"] = np.concatenate([rgb[order], (op[order, None] * 255)], 1).astype(np.uint8)
    buf["r"] = np.clip(q[order] * 128 + 128, 0, 255).astype(np.uint8)
    tmp = out.with_name(f".{out.name}.tmp")
    buf.tofile(tmp)
    os.replace(tmp, out)  # the live page may be downloading it
    return {"gaussians": int(len(order)), "gaussians_total": int(n), "bytes": int(buf.nbytes), "cropped": cropped,
            "ring_radius": float(np.percentile(ring, 50)), "ring_radius_p10": float(np.percentile(ring, 10)),
            "cam_height": float(np.median(cam_h))}


# ----------------------------------------------------------------------------- 5. alignment
GLB_LENGTH_M = 4.5  # the viewer normalises the generic car to this length
Y_FRAC = 0.12  # tuned on 3 real walk-arounds (width/length 0.44-0.51)


def _quat_xyzw(R):
    w, x, y, z = mat2quat(R)
    return [float(x), float(y), float(z), float(w)]


def _dense_range(v, frac=0.25, bins=64):
    """Extent of the car along one axis: the span of histogram bins with at least `frac` of the
    peak density (clutter around the car — kerb, leaves, other objects — is sparse)."""
    lo, hi = np.percentile(v, [1, 99])
    h, e = np.histogram(v, bins=bins, range=(lo, hi))
    idx = np.where(h >= frac * h.max())[0]
    return float(e[idx.min()]), float(e[idx.max() + 1])


def _rz(theta: float) -> np.ndarray:
    c, s = np.cos(theta), np.sin(theta)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


SPLAT_DT = [("p", "<f4", 3), ("s", "<f4", 3), ("c", "u1", 4), ("r", "u1", 4)]


def _quat_to_mat(q):
    w, x, y, z = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def camera_consensus(P: np.ndarray, cams: list, half_angle_deg: float = 30.0, max_cams: int = 60) -> np.ndarray:
    """Fraction of cameras whose optical axis points at each point (within a cone). Every
    camera of a walk-around aims at the car; walls, kerbs and other cars are only in front of a
    few of them — so a high score means 'this is the car'."""
    if not cams:
        return np.ones(len(P))
    cams = cams[:: max(1, len(cams) // max_cams)]
    c = np.cos(np.radians(half_angle_deg))
    score = np.zeros(len(P))
    for cam in cams:
        pos = np.asarray(cam["p"], dtype=float)
        axis = _quat_to_mat(cam["q"])[:, 2]  # camera +z (forward) in the car frame
        d = P - pos
        n = np.linalg.norm(d, axis=1) + 1e-9
        score += (d @ axis) / n > c
    return score / len(cams)


def car_alignment(splat: Path, car_out: Path | None = None, cams: list | None = None) -> dict:
    """Measure the car on the cropped splat — its own heading (the camera loop's long axis is
    only approximate: a walk-around is never a perfect ellipse), centre and box — and give the
    transform recon frame -> viewer frame (+X driver's left, +Y up, +Z front, metres, ground
    y = 0) for both possible fronts (the backend picks one with the view classifier).
    Writes `car_out`: only the gaussians inside the car box, without the ground (no leaves)."""
    d = np.fromfile(splat, dtype=SPLAT_DT)
    P0 = d["p"][d["c"][:, 3] > 80]
    if len(P0) < 500:
        return {"ok": False, "reason": "massa pocs punts per mesurar el cotxe"}
    sc_max = None
    if cams:
        sc = camera_consensus(P0, cams)
        sc_max = float(sc.max())
        car = P0[sc >= 0.3 * sc.max()]
        if len(car) >= 300:
            P0 = car
    ground = float(np.percentile(P0[:, 2], 2))
    top = float(np.percentile(P0[:, 2], 98))
    body0 = P0[P0[:, 2] > ground + 0.12 * (top - ground)]  # drop the ground around the car

    def extents(B):
        x0, x1 = _dense_range(B[:, 0])
        core = B[(B[:, 0] > x0 + 0.2 * (x1 - x0)) & (B[:, 0] < x1 - 0.2 * (x1 - x0))]  # mid-car slice
        # Sides: two density peaks (left and right panels), one often much better observed than
        # the other — use a low threshold so the weaker side still counts.
        y0, y1 = _dense_range(core[:, 1] if len(core) > 200 else B[:, 1], frac=Y_FRAC)
        return x0, x1, y0, y1

    # Heading: the rotation whose dense footprint rectangle is smallest (robust to one side of
    # the car being better reconstructed than the other, unlike PCA). Full 180° search: on a
    # near-circular walk the camera loop's long axis says nothing about the car's.
    def footprint(th):
        B = body0 @ _rz(-th).T
        ex = _dense_range(B[:, 0], frac=Y_FRAC); ey = _dense_range(B[:, 1], frac=Y_FRAC)
        return (ex[1] - ex[0]) * (ey[1] - ey[0]), ex[1] - ex[0], ey[1] - ey[0]
    coarse = min(np.arange(0, 180, 2.0), key=lambda deg: footprint(np.radians(deg))[0])
    fine = min(np.arange(coarse - 2, coarse + 2.01, 0.25), key=lambda deg: footprint(np.radians(deg))[0])
    _, lx, ly = footprint(np.radians(fine))
    if ly > lx:  # the long side is the car's length: make it the x axis
        fine += 90
    deg = (fine + 90) % 180 - 90  # axis heading within ±90° (front/back is decided later)
    theta = float(np.radians(deg))
    Rz = _rz(-theta)
    x0, x1, y0, y1 = extents(body0 @ Rz.T)
    L, W, H = x1 - x0, y1 - y0, top - ground
    if L <= 0 or W <= 0 or H <= 0:
        return {"ok": False, "reason": "caixa del cotxe no vàlida"}
    k = GLB_LENGTH_M / L
    ratio_w, ratio_h = W / L, H / L
    ok = 0.25 <= ratio_w <= 0.7 and 0.2 <= ratio_h <= 0.6  # a car, not a cloud with background
    c = np.array([(x0 + x1) / 2, (y0 + y1) / 2, ground])
    out = {"ok": bool(ok), "scale": float(k), "yaw_deg": round(float(np.degrees(theta)), 2),
           "box_m": {"length": GLB_LENGTH_M, "width": round(W * k, 3), "height": round(H * k, 3)},
           "ratios": {"width": round(ratio_w, 3), "height": round(ratio_h, 3)}}
    if not ok:
        out["reason"] = f"proporcions estranyes (amplada/llargada {ratio_w:.2f}, alçada/llargada {ratio_h:.2f})"
    if car_out is not None:
        Pa = d["p"] @ Rz.T
        m = 0.04 * L
        keep = ((Pa[:, 0] > x0 - m) & (Pa[:, 0] < x1 + m) & (Pa[:, 1] > y0 - m) & (Pa[:, 1] < y1 + m)
                & (Pa[:, 2] > ground + 0.06 * H) & (Pa[:, 2] < top + m))
        if cams and sc_max:  # leaves, kerb and floaters: only what most cameras aim at
            keep &= camera_consensus(d["p"], cams) >= 0.3 * sc_max
        keep &= d["c"][:, 3] > 25  # near-transparent fog
        tmp = car_out.with_name(f".{car_out.name}.tmp")
        d[keep].tofile(tmp)
        os.replace(tmp, car_out)
        out["car_splat"] = int(keep.sum())
    for sign in (1, -1):
        # viewer X (left) = s*y', Y (up) = z', Z (front) = s*x'  with p' = Rz(-yaw) p  (det = +1)
        Rs = np.array([[0, sign, 0], [0, 0, 1], [sign, 0, 0]], dtype=float)
        R = Rs @ Rz
        t = -k * (Rs @ c)
        out[f"transform_{'pos' if sign > 0 else 'neg'}"] = {
            "position": [round(float(v), 4) for v in t], "quaternion": _quat_xyzw(R), "scale": round(k, 5)}
    return out


def realign(out_dir: Path) -> dict:
    """Re-measure an existing reconstruction (seconds): new align_raw + car.splat; the backend
    then decides the front again."""
    sfm = out_dir / "preview" / "sfm.json"
    cams = json.loads(sfm.read_text()).get("cameras") if sfm.exists() else None
    align = car_alignment(out_dir / "model.splat", out_dir / "car.splat", cams)
    p = out_dir / "status.json"
    st = json.loads(p.read_text())
    st["align_raw"] = align
    st.pop("align", None)
    tmp = p.with_name(f".{p.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(st, indent=1, ensure_ascii=False))
    os.replace(tmp, p)
    return align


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
    if len(sys.argv) == 3 and sys.argv[1] == "realign":
        print(json.dumps(realign(Path(sys.argv[2]))))
        return 0
    ap = argparse.ArgumentParser()
    ap.add_argument("video", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--iters", type=int, default=4000)
    ap.add_argument("--frames", type=int, default=240)
    ap.add_argument("--threads", type=int, default=8)
    ap.add_argument("--downscale", type=int, default=0, help="OpenSplat image downscale (0 = auto: 3 above 900 px, 2 above 600 px)")
    ap.add_argument("--opensplat", default=os.environ.get("OPENSPLAT_BIN", "opensplat"))
    ap.add_argument("--keep-work", action="store_true", help="keep frames/database (debug)")
    ap.add_argument("--defer-done", action="store_true",
                    help="end in status 'running' (stage 'align'): the backend decides the front and marks it done")
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    work = a.out / "work"
    preview = a.out / "preview"
    shutil.rmtree(preview, ignore_errors=True)
    preview.mkdir()
    st = Status(a.out)
    try:
        stage(st, "frames")
        fr = extract_frames(a.video, work / "images", a.frames, st, preview)
        stage(st, "sfm", frames=fr)
        sfm = run_sfm(work, a.threads, preview)
        if (preview / "sfm.json").exists():
            st.data["preview"]["sfm"] = "sfm.json"
        q, notes = quality(sfm)
        stage(st, "splat", sfm=sfm, quality=q, notes=notes)
        long_side = max(fr.get("width") or 0, fr.get("height") or 0)
        # Measured on a real 720p walk-around: 1/3 res × 4000 iters trains faster than 1/2 × 2500 and smoother.
        ds = a.downscale or (3 if long_side > 900 else 2 if long_side > 600 else 1)
        try:
            ply = run_opensplat(work, a.opensplat, a.iters, st, preview, ds)
        except RuntimeError:
            if ds == 1:
                raise
            # Training diverged (NaN) — seen on low-res videos downscaled too much. Retry at full res.
            st.data["preview"]["checkpoints"] = []
            st.write(notes=(st.data.get("notes") or []) + ["entrenament repetit a resolució completa"])
            ply = run_opensplat(work, a.opensplat, a.iters, st, preview, 1)
        stage(st, "export")
        import pycolmap
        frame = CarFrame(pycolmap.Reconstruction(str(work / "os" / "sparse" / "0")))
        info = ply_to_splat(ply, frame, a.out / "model.splat", crop=0.9)
        info_full = ply_to_splat(ply, frame, a.out / "full.splat", crop=0)
        if info["gaussians"] < 1500:
            raise RuntimeError(f"la reconstrucció només té {info['gaussians']} punts: no hi ha prou cotxe "
                               f"(fotogrames situats: {sfm['registered']}/{sfm['total']}). Torna a gravar més a poc a poc i amb llum")
        try:
            sfm_json = preview / "sfm.json"
            cams = json.loads(sfm_json.read_text()).get("cameras") if sfm_json.exists() else None
            align = car_alignment(a.out / "model.splat", a.out / "car.splat", cams)
        except Exception as e:  # noqa: BLE001
            align = {"ok": False, "reason": f"{type(e).__name__}: {e}"[:200]}
        st.write(align_raw=align)
        if not a.keep_work:
            shutil.rmtree(work, ignore_errors=True)  # frames hold the customer's car: don't keep them
        st.write(status="running" if a.defer_done else "done", stage="align" if a.defer_done else "done",
                 progress=0.99 if a.defer_done else 1.0, model=info,
                 full={"gaussians": info_full["gaussians"], "bytes": info_full["bytes"]},
                 iters=a.iters, axes="x = eix llarg del recorregut (sentit ambigu), z = amunt; escala arbitrària")
        return 0
    except Exception as e:  # noqa: BLE001 - surface every failure to the UI
        st.write(status="error", error=f"{type(e).__name__}: {e}"[:400])
        return 1


if __name__ == "__main__":
    sys.exit(main())
