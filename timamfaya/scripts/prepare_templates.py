"""Prepare the CC0 car templates for "El teu cotxe" (clean car coloured from the video).

    python prepare_templates.py <templates.json> <out_dir>

`templates.json`: [{ "id", "label", "kind", "file", "front": "+z"|"-z"|"+x"|"-x",
                     "up": "+y"|"+z" (default +y), "attribution": {"text", "url"} }, ...]

For each model (GLB/GLTF/OBJ): merge into one mesh, bake the material/texture colours into
vertex colours, rotate so +Z = front, +Y = up (so +X = driver's left), scale to 4.5 m long,
centre on x = z = 0 with the wheels on y = 0, densify by midpoint subdivision until edges are
~4 cm (per-vertex colour from the video needs vertices), and export `<id>.glb`. Writes/updates
`<out_dir>/index.json` for the viewer. Needs numpy + trimesh (+ open3d for dense models; run it on the Mac's spike venv).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import trimesh

LENGTH_M = 4.5
TARGET_EDGE_M = 0.05
MAX_FACES = 60_000

ROT_FRONT = {  # rotation about +Y that brings the model's front to +Z
    "+z": 0.0, "-z": np.pi, "+x": -np.pi / 2, "-x": np.pi / 2,
}


def vertex_colors(m: trimesh.Trimesh) -> np.ndarray:
    """Per-vertex RGBA from a texture (sampled at the UVs) or the material's flat colour."""
    n = len(m.vertices)
    vis = m.visual
    if isinstance(vis, trimesh.visual.ColorVisuals):
        return np.asarray(vis.vertex_colors)
    mat = getattr(vis, "material", None)
    img = getattr(mat, "image", None) or getattr(mat, "baseColorTexture", None)
    uv = getattr(vis, "uv", None)
    if img is not None and uv is not None and len(uv) == n:
        return trimesh.visual.color.uv_to_color(uv, img)
    flat = getattr(mat, "main_color", None)
    if flat is None:
        f = getattr(mat, "baseColorFactor", None)
        flat = (np.asarray(f) * (255 if np.max(f) <= 1 else 1)).astype(np.uint8) if f is not None else [180, 180, 185, 255]
    return np.tile(np.asarray(flat, dtype=np.uint8)[:4], (n, 1))


def load_merged(path: Path) -> trimesh.Trimesh:
    scene = trimesh.load(str(path), force="scene")
    parts = []
    for name, geom in scene.geometry.items():
        if not isinstance(geom, trimesh.Trimesh) or len(geom.faces) == 0:
            continue
        # apply the node transforms of every instance of this geometry
        for node in scene.graph.geometry_nodes.get(name, []):
            m = geom.copy()
            m.apply_transform(scene.graph.get(node)[0])
            m.visual = trimesh.visual.ColorVisuals(m, vertex_colors=vertex_colors(m))
            parts.append(m)
    if not parts:
        raise RuntimeError(f"{path.name}: no meshes")
    return trimesh.util.concatenate(parts)


def orient_and_normalise(m: trimesh.Trimesh, front: str, up: str) -> trimesh.Trimesh:
    if up == "+z":  # Z-up sources (some OBJ/Blender exports): make +Y up
        m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0]))
    m.apply_transform(trimesh.transformations.rotation_matrix(ROT_FRONT[front], [0, 1, 0]))
    lo, hi = m.bounds
    s = LENGTH_M / (hi[2] - lo[2])
    m.apply_scale(s)
    lo, hi = m.bounds
    m.apply_translation([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
    return m


def decimate(m: trimesh.Trimesh, target_faces: int) -> trimesh.Trimesh:
    """Dense Sketchfab models -> phone-friendly, keeping per-vertex colours. Open3D's quadric
    decimation copes with the many open, split pieces of those exports (fast-simplification
    stalls at ~15 % of the target on them)."""
    import open3d as o3d
    om = o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(np.asarray(m.vertices)),
                                   o3d.utility.Vector3iVector(np.asarray(m.faces)))
    om.vertex_colors = o3d.utility.Vector3dVector(np.asarray(m.visual.vertex_colors)[:, :3] / 255.0)
    om = om.merge_close_vertices(1e-4)
    om.remove_degenerate_triangles(); om.remove_duplicated_triangles(); om.remove_unreferenced_vertices()
    om = om.simplify_quadric_decimation(target_faces)
    out = trimesh.Trimesh(np.asarray(om.vertices), np.asarray(om.triangles), process=False)
    rgb = (np.clip(np.asarray(om.vertex_colors), 0, 1) * 255).astype(np.uint8)
    out.visual = trimesh.visual.ColorVisuals(out, vertex_colors=np.concatenate([rgb, np.full((len(rgb), 1), 255, np.uint8)], 1))
    return out


def exterior_only(m: trimesh.Trimesh, views: int = 96) -> trimesh.Trimesh:
    """Keep only the faces visible from outside: Sketchfab cars carry a whole interior (seats,
    dashboard) and double body shells, which would be coloured/classified as if they were the
    paint. Casts rays from points on a hemisphere around the car to every face centroid (Open3D
    RaycastingScene) and keeps faces that are the first hit from at least one viewpoint."""
    import open3d as o3d
    scene = o3d.t.geometry.RaycastingScene()
    scene.add_triangles(o3d.core.Tensor(np.asarray(m.vertices, np.float32)), o3d.core.Tensor(np.asarray(m.faces, np.uint32)))
    cent = m.triangles_center.astype(np.float32)
    lo, hi = m.bounds
    c = (lo + hi) / 2
    r = float(np.linalg.norm(hi - lo)) * 1.2
    seen = np.zeros(len(m.faces), bool)
    golden = np.pi * (3 - np.sqrt(5))
    for k in range(views):
        y = 0.05 + 0.95 * k / max(views - 1, 1)          # elevation: just above the ground to the top
        rad = np.sqrt(1 - y * y)
        eye = c + r * np.array([np.cos(golden * k) * rad, y, np.sin(golden * k) * rad])
        eye[1] = max(eye[1], lo[1] + 0.3)
        d = cent - eye
        dist = np.linalg.norm(d, axis=1, keepdims=True)
        rays = np.concatenate([np.repeat(eye[None].astype(np.float32), len(cent), 0), (d / dist).astype(np.float32)], 1)
        ans = scene.cast_rays(o3d.core.Tensor(rays))
        hit = ans["primitive_ids"].numpy()
        seen |= hit == np.arange(len(m.faces))
    keep = np.where(seen)[0]
    out = m.submesh([keep], append=True, repair=False)
    out.visual = trimesh.visual.ColorVisuals(out, vertex_colors=np.asarray(out.visual.vertex_colors))
    print(f"  exterior: kept {len(keep)} / {len(m.faces)} faces")
    return out


def densify(m: trimesh.Trimesh) -> trimesh.Trimesh:
    if len(m.faces) > MAX_FACES:
        return decimate(m, MAX_FACES)
    v, f = m.vertices, m.faces
    col = np.asarray(m.visual.vertex_colors, dtype=float)
    while len(f) * 4 <= MAX_FACES:
        edges = v[f[:, [1, 2, 0]]] - v[f]
        if np.median(np.linalg.norm(edges, axis=2)) <= TARGET_EDGE_M:
            break
        v, f, attrs = trimesh.remesh.subdivide(v, f, vertex_attributes={"c": col})
        col = attrs["c"]
    out = trimesh.Trimesh(v, f, process=False)
    out.visual = trimesh.visual.ColorVisuals(out, vertex_colors=np.clip(col, 0, 255).astype(np.uint8))
    return out


def main() -> int:
    cfg_path, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    cfg = json.loads(cfg_path.read_text())
    index_path = out_dir / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else []
    by_id = {e["id"]: e for e in index}
    for t in cfg:
        src = (cfg_path.parent / t["file"]).resolve()
        m = orient_and_normalise(load_merged(src), t.get("front", "+z"), t.get("up", "+y"))
        if t.get("exterior_only"):
            if len(m.faces) > 4 * MAX_FACES:
                m = decimate(m, 4 * MAX_FACES)
            m = exterior_only(m)
        m = densify(m)
        _ = m.vertex_normals  # computed -> exported as NORMAL
        m.export(str(out_dir / f"{t['id']}.glb"), include_normals=True)
        lo, hi = m.bounds
        by_id[t["id"]] = {"id": t["id"], "label": t["label"], "kind": t["kind"], "url": f"models/templates/{t['id']}.glb",
                          "attribution": t["attribution"], "partsZones": False,
                          "size_m": [round(float(x), 3) for x in hi - lo]}
        print(f"{t['id']}: {len(m.vertices)} vertices, {len(m.faces)} faces, size {np.round(hi - lo, 2).tolist()}")
    index_path.write_text(json.dumps(list(by_id.values()), indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
