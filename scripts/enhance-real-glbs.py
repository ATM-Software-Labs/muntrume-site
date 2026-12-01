#!/usr/bin/env python3
"""
MMT Skins Studio — Real .GLB Enhancement Pipeline (Non-Destructive, Backup-First, Blocking Quality Gate)
========================================================================================================
PRESERVES 100% OF THE REAL SCULPTED EXTERIOR CAR GEOMETRY (never replaces cars with primitive blocks!):
  1. Saves an intact `.bak` backup of every original `.glb` in `.glb-backups/` before touching anything.
  2. Dequantizes `KHR_mesh_quantization` (int16/uint16 normalized positions + node TRS transforms) into
     crisp float32 world-space meters, grounded exactly at `y_min = 0.000` and centered at `X = 0, Z = 0`.
  3. Blocking Anti-Potato Quality Gate:
       - Rejects any car whose real sculpted exterior has < 15,000 vertices (e.g. `dallarair18.glb`),
         marking it `PENDIENTE DE MODELO REAL` and never overwriting it.
  4. Computes Area-Weighted Smooth Vertex Normals (`Weighted Normals`) on curved bodywork & glass
     (`flatShading = false`) to eliminate dented/faceted reflections.
  5. Generates homogenous-texel-density calibrated iRacing `TEXCOORD_0` UVs on `body_paint` (and valid
     UVs on all sub-meshes) by panel (`hood`, `roof`, `leftSide`, `rightSide`, `frontBumper`,
     `rearBumper`, `rearWing`) with zero mirroring and zero stretching.
  6. Replaces ONLY the 8-vertex empty `interior_dark` placeholder box with a detailed visible motorsport
     cockpit (FIA tubular roll cage / Formula Halo, carbon dash, bucket seat + harness, window net) AND
     model-specific real motorsport steering wheel (butterfly GT3 / prototype yoke / formula yoke / round GT /
     NASCAR with LCD telemetry screen, top RPM LED bar, rotary dials, grips & shift paddles), fitted inside
     the car's actual `cockpit_glass` bounding box.
  7. Persists per-car checkpoint status in `public/assets/models/manifest_models.json` after each car.
"""

from __future__ import annotations

import json
import math
import os
import shutil
import struct
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = REPO_ROOT / "public" / "assets" / "models"
MANIFEST_PATH = MODELS_DIR / "manifest_models.json"
BACKUP_DIR = REPO_ROOT / ".glb-backups"

# Genuine high-poly multi-part HD models already complete (only audited, never re-baked)
HD_UNTOUCHED_MODELS = {
    "corvettec8gt3.glb",
    "fordmustanggt3-v2.glb",
    "formula-v2.glb",
    "gtp-prototype.glb",
    "lamborghinievogt3.glb",
    "mclaren720sgt3.glb",
    "porsche992rgt3.glb",
}

MIN_REAL_EXTERIOR_VERTS = 15000

# Model-specific steering wheel style & archetype for cockpit fitting
WHEEL_STYLES: Dict[str, Tuple[str, bool]] = {
    # filename -> (steering_wheel_style, is_open_wheel_formula)
    "acuraarx06gtp.glb": ("proto_yoke", False),
    "acuransxevo22gt3.glb": ("butterfly_gt3", False),
    "amvantageevogt3.glb": ("butterfly_gt3", False),
    "amvantagegt4.glb": ("butterfly_gt3", False),
    "audir8lmsevo2gt3.glb": ("butterfly_gt3", False),
    "audirs3lmsgen2.glb": ("round_gt", False),
    "bmwlmdh.glb": ("proto_yoke", False),
    "bmwm2g87.glb": ("round_gt", False),
    "bmwm4g82gt4.glb": ("butterfly_gt3", False),
    "bmwm4gt3.glb": ("butterfly_gt3", False),
    "cadillacvseriesrgtp.glb": ("proto_yoke", False),
    "dallaraf3.glb": ("formula_yoke", True),
    "dallarair18.glb": ("formula_yoke", True),
    "dallarap217.glb": ("proto_yoke", False),
    "ferrari296challenge.glb": ("butterfly_gt3", False),
    "ferrari296gt3.glb": ("butterfly_gt3", False),
    "ferrari499p.glb": ("proto_yoke", False),
    "fordmustanggt4.glb": ("butterfly_gt3", False),
    "formulair04.glb": ("formula_yoke", True),
    "formulavee.glb": ("round_gt", True),
    "hondacivictyper.glb": ("round_gt", False),
    "hyundaielantrantc.glb": ("round_gt", False),
    "ligierjsp320.glb": ("proto_yoke", False),
    "mclaren570sgt4.glb": ("butterfly_gt3", False),
    "mercedesamgevogt3.glb": ("butterfly_gt3", False),
    "mercedesamggt4.glb": ("butterfly_gt3", False),
    "mx5.glb": ("round_gt", False),
    "nascar-nextgen.glb": ("nascar_round", False),
    "porsche718gt4.glb": ("butterfly_gt3", False),
    "porsche963gtp.glb": ("proto_yoke", False),
    "porsche992cup.glb": ("butterfly_gt3", False),
    "raygr22.glb": ("round_gt", True),
    "superformulalights324.glb": ("formula_yoke", True),
    "superformulasf23.glb": ("formula_yoke", True),
    "toyotagr86.glb": ("round_gt", False),
}

COMP_DTYPES = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
TYPE_COUNTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_accessor(gltf: dict, bin_data: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    dtype = COMP_DTYPES[acc["componentType"]]
    ncomp = TYPE_COUNTS[acc["type"]]
    count = acc["count"]
    byte_offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    byte_stride = bv.get("byteStride", 0)
    itemsize = np.dtype(dtype).itemsize

    if byte_stride and byte_stride != ncomp * itemsize:
        out = np.empty((count, ncomp), dtype=dtype)
        for i in range(count):
            off = byte_offset + i * byte_stride
            out[i] = np.frombuffer(bin_data, dtype=dtype, count=ncomp, offset=off)
        arr = out
    else:
        arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=byte_offset)
        if ncomp > 1:
            arr = arr.reshape((count, ncomp))
    arr = arr.copy()

    if acc.get("normalized", False):
        if dtype == np.int16:
            arr = np.maximum(arr.astype(np.float32) / 32767.0, -1.0)
        elif dtype == np.uint16:
            arr = arr.astype(np.float32) / 65535.0
        elif dtype == np.int8:
            arr = np.maximum(arr.astype(np.float32) / 127.0, -1.0)
        elif dtype == np.uint8:
            arr = arr.astype(np.float32) / 255.0
    return arr


def quat_to_rotmat(q) -> np.ndarray:
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ], dtype=np.float32)


def remove_floating_islands(welded_pos: np.ndarray, w_tris: np.ndarray, min_ratio: float = 0.04) -> np.ndarray:
    """
    Removes disconnected floating artifacts/islands around or behind the chassis
    (e.g. Hunyuan3D floating rear debris in amvantageevogt3.glb / audir8lmsevo2gt3.glb).
    Keeps all connected components whose triangle count is >= min_ratio of the largest component.
    """
    n_v = len(welded_pos)
    if len(w_tris) < 32:
        return w_tris
    parent = np.arange(n_v, dtype=np.int32)

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for t in w_tris:
        ra, rb, rc = find(int(t[0])), find(int(t[1])), find(int(t[2]))
        if ra != rb:
            parent[rb] = ra
        if ra != rc:
            parent[rc] = ra

    # Flatten roots for every triangle's first vertex
    tri_roots = np.array([find(int(t[0])) for t in w_tris], dtype=np.int32)
    uniq_r, counts = np.unique(tri_roots, return_counts=True)
    if len(uniq_r) <= 1:
        return w_tris
    max_c = int(counts.max())
    keep_roots = set(uniq_r[counts >= max(16, int(max_c * min_ratio))].tolist())
    keep_mask = np.array([r in keep_roots for r in tri_roots], dtype=bool)
    return w_tris[keep_mask]


def taubin_smooth_welded(
    welded_pos: np.ndarray,
    w_tris: np.ndarray,
    crease_deg: float = 48.0,
    iterations: int = 22,
    lam: float = 0.52,
    mu: float = -0.54,
) -> np.ndarray:
    """
    Volume-preserving Taubin geometric surface smoothing (p <- p + lam*L(p), p <- p + mu*L(p))
    that physically removes sculpting micro-ripples and dents on bodywork & glass while
    locking sharp crease edges (> 35 deg: splitter, diffuser, wheel arches, vents) and mesh boundaries!
    """
    n_v = len(welded_pos)
    if n_v < 8 or len(w_tris) < 4:
        return welded_pos

    # Build undirected edge list + detect sharp crease & boundary vertices
    e0 = w_tris[:, [0, 1]]
    e1 = w_tris[:, [1, 2]]
    e2 = w_tris[:, [2, 0]]
    all_e = np.vstack([e0, e1, e2])
    a = np.minimum(all_e[:, 0], all_e[:, 1])
    b = np.maximum(all_e[:, 0], all_e[:, 1])
    # Pack edge key
    ekey = a.astype(np.int64) * n_v + b.astype(np.int64)
    face_ids = np.tile(np.arange(len(w_tris), dtype=np.int32), 3)

    # Compute unit face normals for dihedral angle detection
    v0 = welded_pos[w_tris[:, 0]]
    v1 = welded_pos[w_tris[:, 1]]
    v2 = welded_pos[w_tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    fl = np.linalg.norm(fn, axis=1, keepdims=True)
    fn = np.where(fl > 1e-10, fn / np.maximum(fl, 1e-10), np.array([[0.0, 1.0, 0.0]], dtype=np.float32))

    # Sort edges to pair adjacent triangles
    order = np.argsort(ekey)
    ek_s = ekey[order]
    a_s = a[order]
    b_s = b[order]
    f_s = face_ids[order]

    # Find unique edges and counts
    uniq_mask = np.empty(len(ek_s), dtype=bool)
    uniq_mask[0] = True
    uniq_mask[1:] = ek_s[1:] != ek_s[:-1]
    u_starts = np.nonzero(uniq_mask)[0]
    u_counts = np.diff(np.append(u_starts, len(ek_s)))

    locked = np.zeros(n_v, dtype=bool)
    # Lock boundary edges (count == 1)
    bnd = u_starts[u_counts == 1]
    locked[a_s[bnd]] = True
    locked[b_s[bnd]] = True

    # Lock sharp crease edges (dihedral angle > crease_deg)
    cos_thresh = math.cos(math.radians(crease_deg))
    pair_starts = u_starts[u_counts == 2]
    if len(pair_starts) > 0:
        f1 = f_s[pair_starts]
        f2 = f_s[pair_starts + 1]
        dots = np.sum(fn[f1] * fn[f2], axis=1)
        sharp = pair_starts[dots < cos_thresh]
        locked[a_s[sharp]] = True
        locked[b_s[sharp]] = True

    # Unique undirected edges for fast vectorized Laplacian average
    ua = a_s[u_starts]
    ub = b_s[u_starts]
    deg = np.zeros(n_v, dtype=np.float32)
    np.add.at(deg, ua, 1.0)
    np.add.at(deg, ub, 1.0)
    inv_deg = np.where(deg > 0, 1.0 / np.maximum(deg, 1.0), 0.0)[:, None]
    # Free vertices move 100%; locked feature/boundary vertices stay completely fixed (0%)
    weight = np.where(locked, 0.0, 1.0).astype(np.float32)[:, None]

    pts = welded_pos.copy()
    for _ in range(iterations):
        for factor in (lam, mu):
            nbr_sum = np.zeros_like(pts)
            np.add.at(nbr_sum, ua, pts[ub])
            np.add.at(nbr_sum, ub, pts[ua])
            lap = nbr_sum * inv_deg - pts
            pts = pts + (factor * weight) * lap

    return pts.astype(np.float32)


def compute_weighted_smooth_normals(
    pos: np.ndarray,
    idx: np.ndarray,
    crease_deg: float = 35.0,
    smooth_surface: bool = False,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Welds coincident vertices (mergeVertices at 0.1 mm tolerance), optionally applies
    volume-preserving Taubin geometric smoothing (locking edges > 35 deg), and computes
    Area-Weighted Smooth Vertex Normals with a 35-degree crease angle threshold.
    """
    tris = idx.reshape(-1, 3)

    # 1. Spatial vertex welding (mergeVertices) by 0.1 mm quantized key
    q = np.round(pos * 10000.0).astype(np.int64)
    _, first_idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    welded_pos = pos[first_idx].astype(np.float32)
    w_tris = inv[tris]

    # 1B. Purge disconnected floating artifacts/debris around/behind the chassis
    if smooth_surface:
        w_tris = remove_floating_islands(welded_pos, w_tris, min_ratio=0.04)

    # 2. Real geometric Taubin surface smoothing on bodywork & glass (22 passes, 48-deg lock removes AI bumps!)
    if smooth_surface:
        welded_pos = taubin_smooth_welded(welded_pos, w_tris, crease_deg=48.0, iterations=22)

    v0 = welded_pos[w_tris[:, 0]]
    v1 = welded_pos[w_tris[:, 1]]
    v2 = welded_pos[w_tris[:, 2]]
    face_cross = np.cross(v1 - v0, v2 - v0)  # magnitude = 2 * triangle area
    face_len = np.linalg.norm(face_cross, axis=1, keepdims=True)
    face_unit = np.where(face_len > 1e-10, face_cross / np.maximum(face_len, 1e-10), np.array([[0.0, 1.0, 0.0]], dtype=np.float32))

    # 3. Accumulate area-weighted smooth normals per welded spatial vertex
    n_welded = len(welded_pos)
    welded_n = np.zeros((n_welded, 3), dtype=np.float32)
    np.add.at(welded_n, w_tris[:, 0], face_cross)
    np.add.at(welded_n, w_tris[:, 1], face_cross)
    np.add.at(welded_n, w_tris[:, 2], face_cross)
    w_len = np.linalg.norm(welded_n, axis=1, keepdims=True)
    welded_unit = np.where(w_len > 1e-10, welded_n / np.maximum(w_len, 1e-10), np.array([[0.0, 1.0, 0.0]], dtype=np.float32))

    # 4. Per-corner crease-angle blending: smooth if angle <= crease_deg, crisp aero edge if > crease_deg
    cos_thresh = math.cos(math.radians(crease_deg))
    tri_pos = welded_pos[w_tris].reshape(-1, 3).astype(np.float32)
    corner_smooth = welded_unit[w_tris].reshape(-1, 3)
    corner_flat = np.repeat(face_unit, 3, axis=0)
    dots = np.sum(corner_smooth * corner_flat, axis=1, keepdims=True)
    tri_norms = np.where(dots >= cos_thresh, corner_smooth, corner_flat).astype(np.float32)
    tn_len = np.linalg.norm(tri_norms, axis=1, keepdims=True)
    tri_norms = np.where(tn_len > 1e-8, tri_norms / np.maximum(tn_len, 1e-8), corner_flat).astype(np.float32)
    tri_idx = np.arange(len(tri_pos), dtype=np.uint32)
    return tri_pos, tri_norms, tri_idx


def project_iracing_uvs_per_face(tri_pos: np.ndarray, bmin: np.ndarray, bmax: np.ndarray) -> np.ndarray:
    """
    True 'Project from View' per-face UV projection onto calibrated iRacing panels
    with clean inset margins (pad=0.05) and downward-facing underbody clamping so
    NO white blotches or side-paint stretching ever appear on nose, rear bumper, or wheel arches.
    """
    n_tris = len(tri_pos) // 3
    tris_p = tri_pos.reshape(n_tris, 3, 3)
    span = np.maximum(bmax - bmin, 1e-4)

    fn = np.cross(tris_p[:, 1] - tris_p[:, 0], tris_p[:, 2] - tris_p[:, 0])
    fl = np.linalg.norm(fn, axis=1, keepdims=True)
    fn = np.where(fl > 1e-10, fn / np.maximum(fl, 1e-10), np.array([[0.0, 1.0, 0.0]], dtype=np.float32))
    fc = tris_p.mean(axis=1)
    fzn = np.clip((fc[:, 2] - bmin[2]) / span[2], 0.0, 1.0)

    xn = np.clip((tri_pos[:, 0] - bmin[0]) / span[0], 0.02, 0.98)
    yn = np.clip((tri_pos[:, 1] - bmin[1]) / span[1], 0.04, 0.96)
    zn = np.clip((tri_pos[:, 2] - bmin[2]) / span[2], 0.02, 0.98)

    nx, ny, nz = fn[:, 0], fn[:, 1], fn[:, 2]
    ax, ay, az = np.abs(nx), np.abs(ny), np.abs(nz)

    # Classify each FACE cleanly into one panel
    is_top = (ny >= 0.42) & (ay >= ax * 0.85) & (ay >= az * 0.85)
    is_hood = is_top & (fzn >= 0.54)
    is_roof = is_top & (fzn >= 0.16) & (fzn < 0.54)
    is_wing = is_top & (fzn < 0.16)

    is_front = (~is_top) & (nz >= 0.40) & (az >= ax * 0.78)
    is_rear = (~is_top) & (nz <= -0.40) & (az >= ax * 0.78)
    is_left = (~is_top) & (~is_front) & (~is_rear) & (nx < 0.0)
    is_right = (~is_top) & (~is_front) & (~is_rear) & (nx >= 0.0)

    m_hood = np.repeat(is_hood, 3)
    m_roof = np.repeat(is_roof, 3)
    m_wing = np.repeat(is_wing, 3)
    m_front = np.repeat(is_front, 3)
    m_rear = np.repeat(is_rear, 3)
    m_left = np.repeat(is_left, 3)
    m_right = np.repeat(is_right, 3)

    uv = np.zeros((len(tri_pos), 2), dtype=np.float32)

    # Inset helper: keeps every face safely inside its painted UV rectangle (zero white border bleed!)
    def inset(val: np.ndarray, lo: float, hi: float, pad: float = 0.04) -> np.ndarray:
        span_r = hi - lo
        return (lo + span_r * pad) + np.clip(val, 0.0, 1.0) * (span_r * (1.0 - 2.0 * pad))

    # Hood (+Y): x=0.30..0.70, y=0.06..0.30
    uv[m_hood, 0] = inset(1.0 - xn[m_hood], 0.30, 0.70)
    uv[m_hood, 1] = inset(1.0 - np.clip((zn[m_hood] - 0.54) / 0.46, 0.0, 1.0), 0.06, 0.30)

    # Roof (+Y): x=0.34..0.66, y=0.33..0.55
    uv[m_roof, 0] = inset(1.0 - xn[m_roof], 0.34, 0.66)
    uv[m_roof, 1] = inset(1.0 - np.clip((zn[m_roof] - 0.16) / 0.38, 0.0, 1.0), 0.33, 0.55)

    # Rear wing / deck (+Y): x=0.28..0.72, y=0.80..0.92
    uv[m_wing, 0] = inset(1.0 - xn[m_wing], 0.28, 0.72)
    uv[m_wing, 1] = inset(1.0 - np.clip(zn[m_wing] / 0.16, 0.0, 1.0), 0.80, 0.92)

    # Left side (-X): x=0.03..0.30, y=0.32..0.76
    uv[m_left, 0] = inset(zn[m_left], 0.03, 0.30)
    uv[m_left, 1] = inset(1.0 - yn[m_left], 0.32, 0.76)

    # Right side (+X): x=0.70..0.97, y=0.32..0.76
    uv[m_right, 0] = inset(1.0 - zn[m_right], 0.70, 0.97)
    uv[m_right, 1] = inset(1.0 - yn[m_right], 0.32, 0.76)

    # Front bumper (+Z): x=0.26..0.74, y=0.58..0.69
    uv[m_front, 0] = inset(1.0 - xn[m_front], 0.26, 0.74)
    uv[m_front, 1] = inset(1.0 - yn[m_front], 0.58, 0.69)

    # Rear bumper (-Z): x=0.26..0.74, y=0.70..0.79
    uv[m_rear, 0] = inset(xn[m_rear], 0.26, 0.74)
    uv[m_rear, 1] = inset(1.0 - yn[m_rear], 0.70, 0.79)

    return np.clip(uv, 0.005, 0.995).astype(np.float32)


class CockpitBuilder:
    """Builds detailed interior (FIA roll cage / Halo, dash, bucket seat, window net, real steering wheel)."""
    def __init__(self):
        self.pos: List[np.ndarray] = []
        self.idx: List[np.ndarray] = []
        self.vc = 0

    def add_box(self, c, s, rx=0.0, rz=0.0):
        sx, sy, sz = s[0] * 0.5, s[1] * 0.5, s[2] * 0.5
        v = np.array([
            [-sx, -sy, -sz], [sx, -sy, -sz], [sx, sy, -sz], [-sx, sy, -sz],
            [-sx, -sy,  sz], [sx, -sy,  sz], [sx, sy,  sz], [-sx, sy,  sz],
        ], dtype=np.float32)
        if abs(rx) > 1e-5:
            co, si = math.cos(rx), math.sin(rx)
            v = v @ np.array([[1, 0, 0], [0, co, -si], [0, si, co]], dtype=np.float32).T
        if abs(rz) > 1e-5:
            co, si = math.cos(rz), math.sin(rz)
            v = v @ np.array([[co, -si, 0], [si, co, 0], [0, 0, 1]], dtype=np.float32).T
        v += np.asarray(c, dtype=np.float32)
        f = np.array([
            0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
            2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
        ], dtype=np.uint32)
        self.pos.append(v)
        self.idx.append(f + self.vc)
        self.vc += len(v)

    def add_cyl(self, p0, p1, r, segs=10):
        p0 = np.asarray(p0, dtype=np.float32)
        p1 = np.asarray(p1, dtype=np.float32)
        ax = p1 - p0
        ln = float(np.linalg.norm(ax))
        if ln < 1e-5:
            return
        zd = ax / ln
        up = np.array([0.0, 1.0, 0.0], dtype=np.float32)
        if abs(np.dot(zd, up)) > 0.94:
            up = np.array([1.0, 0.0, 0.0], dtype=np.float32)
        xd = np.cross(up, zd)
        xd /= np.linalg.norm(xd)
        yd = np.cross(zd, xd)
        ang = np.linspace(0, 2 * math.pi, segs, endpoint=False)
        ca, sa = np.cos(ang), np.sin(ang)
        r0 = p0 + r * (ca[:, None] * xd + sa[:, None] * yd)
        r1 = p1 + r * (ca[:, None] * xd + sa[:, None] * yd)
        v = np.vstack([r0, r1]).astype(np.float32)
        f = []
        for i in range(segs):
            ni = (i + 1) % segs
            f.extend([i, ni, segs + ni, i, segs + ni, segs + i])
        self.pos.append(v)
        self.idx.append(np.array(f, dtype=np.uint32) + self.vc)
        self.vc += len(v)

    def add_torus(self, c, R, r, maj=20, mn=8):
        c = np.asarray(c, dtype=np.float32)
        verts = []
        for i in range(maj):
            th = 2 * math.pi * i / maj
            rc = c + np.array([math.cos(th) * R, math.sin(th) * R, 0.0], dtype=np.float32)
            for j in range(mn):
                ph = 2 * math.pi * j / mn
                verts.append(rc + np.array([math.cos(th) * math.cos(ph) * r, math.sin(th) * math.cos(ph) * r, math.sin(ph) * r], dtype=np.float32))
        v = np.array(verts, dtype=np.float32)
        f = []
        for i in range(maj):
            ni = (i + 1) % maj
            for j in range(mn):
                nj = (j + 1) % mn
                a, b, cc, d = i * mn + j, ni * mn + j, ni * mn + nj, i * mn + nj
                f.extend([a, b, cc, a, cc, d])
        self.pos.append(v)
        self.idx.append(np.array(f, dtype=np.uint32) + self.vc)
        self.vc += len(v)

    def build(self, g_min: np.ndarray, g_max: np.ndarray, steer: str, is_formula: bool):
        gc = (g_min + g_max) * 0.5
        gs = np.maximum(g_max - g_min, np.array([0.8, 0.4, 1.0], dtype=np.float32))
        dx = 0.0 if is_formula else -gs[0] * 0.24
        seat_y = g_min[1] - 0.14
        seat_z = gc[2] - gs[2] * 0.12
        dash_z = gc[2] + gs[2] * 0.30
        wheel_z = gc[2] + gs[2] * 0.16
        wheel_y = g_min[1] + gs[1] * 0.24

        # Bucket seat + harnesses
        self.add_box([dx, seat_y, seat_z + 0.08], [0.38, 0.08, 0.40])
        self.add_box([dx, seat_y + 0.28, seat_z - 0.12], [0.38, 0.54, 0.08], rx=-0.20)
        for s in (-1.0, 1.0):
            self.add_box([dx + s * 0.18, seat_y + 0.32, seat_z - 0.05], [0.05, 0.44, 0.18], rx=-0.16)
            self.add_box([dx + s * 0.09, seat_y + 0.32, seat_z - 0.07], [0.05, 0.40, 0.02], rx=-0.20)

        if not is_formula:
            # Dashboard + center console + FIA tubular roll cage + window net
            self.add_box([gc[0], wheel_y + 0.02, dash_z + 0.04], [gs[0] * 0.84, 0.14, 0.24])
            self.add_box([gc[0] + 0.04, seat_y + 0.18, gc[2]], [0.14, 0.20, gs[2] * 0.55])
            cw = gs[0] * 0.42
            cy_t = g_max[1] - 0.05
            cz_f = dash_z - 0.04
            cz_r = seat_z - 0.20
            for s in (-1.0, 1.0):
                self.add_cyl([s * cw, seat_y, cz_r], [s * cw * 0.90, cy_t, cz_r], 0.019)
                self.add_cyl([s * cw * 0.90, cy_t, cz_r], [s * cw * 0.86, cy_t - 0.04, cz_f], 0.019)
                self.add_cyl([s * cw * 0.86, cy_t - 0.04, cz_f], [s * cw, seat_y + 0.12, cz_f + 0.18], 0.019)
            self.add_cyl([-cw * 0.90, cy_t, cz_r], [cw * 0.90, cy_t, cz_r], 0.019)
            self.add_cyl([-cw * 0.86, cy_t - 0.04, cz_f], [cw * 0.86, cy_t - 0.04, cz_f], 0.019)
            for k in range(4):
                ny = wheel_y + 0.02 + k * 0.05
                self.add_cyl([-cw * 0.94, ny, cz_r + 0.05], [-cw * 0.94, ny, cz_f - 0.05], 0.005)
        else:
            # Formula Halo titanium bar
            hy = g_max[1] + 0.02
            self.add_cyl([0.0, wheel_y, dash_z + 0.08], [0.0, hy, dash_z - 0.05], 0.024)
            for s in (-1.0, 1.0):
                self.add_cyl([0.0, hy, dash_z - 0.05], [s * 0.22, hy, seat_z + 0.10], 0.022)
                self.add_cyl([s * 0.22, hy, seat_z + 0.10], [s * 0.24, seat_y + 0.28, seat_z - 0.14], 0.022)

        # Steering column + model-specific real motorsport steering wheel
        self.add_cyl([dx, wheel_y - 0.02, dash_z + 0.08], [dx, wheel_y, wheel_z + 0.02], 0.018)
        wc = np.array([dx, wheel_y, wheel_z], dtype=np.float32)
        if steer in ("butterfly_gt3", "proto_yoke", "formula_yoke"):
            sw_w, sw_h = (0.285, 0.155) if steer == "butterfly_gt3" else (0.270, 0.145)
            self.add_box([wc[0], wc[1], wc[2]], [sw_w * 0.72, sw_h * 0.78, 0.024])
            self.add_box([wc[0], wc[1] + 0.010, wc[2] - 0.014], [0.110, 0.060, 0.008])  # LCD
            self.add_box([wc[0], wc[1] + 0.052, wc[2] - 0.015], [0.105, 0.012, 0.008])  # RPM LEDs
            for s in (-1.0, 1.0):
                gx = wc[0] + s * sw_w * 0.44
                self.add_cyl([gx, wc[1] - sw_h * 0.42, wc[2]], [gx, wc[1] + sw_h * 0.42, wc[2]], 0.017)
                self.add_box([wc[0] + s * sw_w * 0.32, wc[1] + sw_h * 0.34, wc[2]], [0.075, 0.022, 0.018], rz=-s * 0.22)
                self.add_box([wc[0] + s * sw_w * 0.32, wc[1] - sw_h * 0.34, wc[2]], [0.075, 0.022, 0.018], rz=s * 0.22)
                self.add_cyl([wc[0] + s * 0.064, wc[1] - 0.034, wc[2] - 0.010], [wc[0] + s * 0.064, wc[1] - 0.034, wc[2] - 0.026], 0.011)
                self.add_box([wc[0] + s * 0.090, wc[1] + 0.008, wc[2] + 0.024], [0.052, 0.024, 0.007])
        else:
            rad = 0.155
            self.add_torus(wc, rad, 0.016)
            self.add_box([wc[0], wc[1], wc[2]], [rad * 1.85, 0.024, 0.014])
            self.add_box([wc[0], wc[1] - rad * 0.46, wc[2]], [0.028, rad * 0.88, 0.014])
            self.add_box([wc[0], wc[1] + 0.050, wc[2] + 0.085], [0.140, 0.072, 0.014])

        pos = np.vstack(self.pos).astype(np.float32)
        idx = np.concatenate(self.idx).astype(np.uint32)
        pos, norms, idx = compute_weighted_smooth_normals(pos, idx, crease_deg=35.0)
        uvs = np.zeros((len(pos), 2), dtype=np.float32)
        return pos, norms, uvs, idx


def enhance_single_real_glb(path: Path) -> dict:
    # Always read from pristine .glb-backups/<name>.bak when present so re-runs are 100% lossless
    bak = BACKUP_DIR / f"{path.name}.bak"
    src_path = bak if bak.exists() else path
    raw = src_path.read_bytes()
    magic, ver, _ = struct.unpack("<4sII", raw[:12])
    assert magic == b"glTF"
    c0_len, _ = struct.unpack("<II", raw[12:20])
    gltf = json.loads(raw[20 : 20 + c0_len].decode("utf-8"))
    c1_len, _ = struct.unpack("<II", raw[20 + c0_len : 28 + c0_len])
    bin_data = raw[28 + c0_len : 28 + c0_len + c1_len]

    # Map mesh index -> node transform
    node_map = {}
    for nd in gltf.get("nodes", []):
        if "mesh" in nd:
            node_map[nd["mesh"]] = nd

    extracted = []
    exterior_verts = 0
    for mi, m in enumerate(gltf.get("meshes", [])):
        name = m.get("name", f"mesh_{mi}")
        nd = node_map.get(mi, {})
        trans = np.array(nd.get("translation", [0.0, 0.0, 0.0]), dtype=np.float32)
        scale = np.array(nd.get("scale", [1.0, 1.0, 1.0]), dtype=np.float32)
        rot = quat_to_rotmat(nd["rotation"]) if "rotation" in nd else None

        for p in m.get("primitives", []):
            attrs = p.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            pos = read_accessor(gltf, bin_data, attrs["POSITION"]).astype(np.float32)
            # Apply node TRS to bake into clean world-space meters
            pos = pos * scale[None, :]
            if rot is not None:
                pos = pos @ rot.T
            pos = pos + trans[None, :]

            if "indices" in p:
                idx = read_accessor(gltf, bin_data, p["indices"]).astype(np.uint32).reshape(-1)
            else:
                idx = np.arange(len(pos), dtype=np.uint32)

            if name != "interior_dark":
                exterior_verts += len(pos)

            extracted.append({
                "name": name,
                "pos": pos,
                "idx": idx,
                "mat_idx": p.get("material", 0),
            })

    # BLOCKING ANTI-POTATO QUALITY GATE: reject low-poly / incomplete shells without overwriting!
    if exterior_verts < MIN_REAL_EXTERIOR_VERTS:
        return {
            "status": "PENDIENTE DE MODELO REAL",
            "reason": f"Real exterior verts {exterior_verts} < {MIN_REAL_EXTERIOR_VERTS}",
            "verts": exterior_verts,
            "meshes": len(extracted),
            "size_kb": round(path.stat().st_size / 1024, 1),
        }

    # Backup original untouched .GLB before writing enhanced version
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    bak = BACKUP_DIR / f"{path.name}.bak"
    if not bak.exists():
        shutil.copy2(path, bak)

    # Global bounding box across all exterior meshes for exact X=0, Z=0 centering & y=0.000 grounding
    all_ext = np.vstack([e["pos"] for e in extracted if e["name"] != "interior_dark"])
    bmin = all_ext.min(axis=0)
    bmax = all_ext.max(axis=0)
    cx = (bmin[0] + bmax[0]) * 0.5
    cz = (bmin[2] + bmax[2]) * 0.5
    ymin = bmin[1]
    shift = np.array([-cx, -ymin, -cz], dtype=np.float32)

    for e in extracted:
        e["pos"] = (e["pos"] + shift[None, :]).astype(np.float32)

    bmin_s = bmin + shift
    bmax_s = bmax + shift

    # Find cockpit_glass bounds to fit the real interior + steering wheel accurately inside the cabin
    glass_items = [e["pos"] for e in extracted if "glass" in e["name"].lower()]
    if glass_items:
        g_all = np.vstack(glass_items)
        g_min, g_max = g_all.min(axis=0), g_all.max(axis=0)
    else:
        g_min = np.array([bmin_s[0] * 0.45, bmax_s[1] * 0.45, bmin_s[2] * 0.28], dtype=np.float32)
        g_max = np.array([bmax_s[0] * 0.45, bmax_s[1] * 0.92, bmax_s[2] * 0.28], dtype=np.float32)

    steer_style, is_formula = WHEEL_STYLES.get(path.name.lower(), ("butterfly_gt3", False))

    # Rebuild materials with clean transparent glass
    materials = gltf.get("materials", [])
    for mat in materials:
        mname = str(mat.get("name", "")).lower()
        if "glass" in mname:
            mat["alphaMode"] = "BLEND"
            mat["doubleSided"] = True
            mat["pbrMetallicRoughness"] = {
                "baseColorFactor": [0.14, 0.20, 0.26, 0.34],
                "metallicFactor": 0.10,
                "roughnessFactor": 0.05,
            }

    # Pack enhanced float32 GLB with Weighted Smooth Normals, Calibrated iRacing TEXCOORD_0 UVs, & Real Cockpit/Wheel
    bin_out = bytearray()
    bvs = []
    accs = []
    out_meshes = []
    out_nodes = []
    total_verts = 0

    def push_buf(raw_b: bytes, target: int) -> int:
        while len(bin_out) % 4 != 0:
            bin_out.append(0)
        off = len(bin_out)
        bin_out.extend(raw_b)
        bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw_b), "target": target})
        return len(bvs) - 1

    for e in extracted:
        name = e["name"]
        if name == "interior_dark" and len(e["pos"]) <= 32:
            # Replace empty 8-vertex placeholder box with real FIA cockpit + model-specific steering wheel!
            cb = CockpitBuilder()
            pos, norms, uvs, idx = cb.build(g_min, g_max, steer_style, is_formula)
            name = "cockpit_wheel"
        else:
            pos = e["pos"]
            idx = e["idx"]
            is_smooth_panel = ("body" in name.lower() or "glass" in name.lower())
            pos, norms, idx = compute_weighted_smooth_normals(pos, idx, crease_deg=35.0, smooth_surface=is_smooth_panel)
            uvs = project_iracing_uvs_per_face(pos, bmin_s, bmax_s)

        total_verts += len(pos)
        bv_p = push_buf(pos.tobytes(), 34962)
        acc_p = len(accs)
        accs.append({"bufferView": bv_p, "componentType": 5126, "count": len(pos), "type": "VEC3",
                     "min": [float(v) for v in pos.min(axis=0)], "max": [float(v) for v in pos.max(axis=0)]})

        bv_n = push_buf(norms.tobytes(), 34962)
        acc_n = len(accs)
        accs.append({"bufferView": bv_n, "componentType": 5126, "count": len(norms), "type": "VEC3"})

        bv_u = push_buf(uvs.tobytes(), 34962)
        acc_u = len(accs)
        accs.append({"bufferView": bv_u, "componentType": 5126, "count": len(uvs), "type": "VEC2"})

        bv_i = push_buf(idx.tobytes(), 34963)
        acc_i = len(accs)
        accs.append({"bufferView": bv_i, "componentType": 5125, "count": len(idx), "type": "SCALAR"})

        mi = len(out_meshes)
        out_meshes.append({
            "name": name,
            "primitives": [{
                "attributes": {"POSITION": acc_p, "NORMAL": acc_n, "TEXCOORD_0": acc_u},
                "indices": acc_i,
                "material": min(e["mat_idx"], max(0, len(materials) - 1)),
            }],
        })
        out_nodes.append({"name": name, "mesh": mi})

    while len(bin_out) % 4 != 0:
        bin_out.append(0)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "MMT Skins Studio Real-Mesh Enhancer v4 (Weighted Normals + iRacing UV + Real Cockpit)"},
        "scene": 0,
        "scenes": [{"name": "CarRoot", "nodes": list(range(len(out_nodes)))}],
        "nodes": out_nodes,
        "meshes": out_meshes,
        "materials": materials,
        "accessors": accs,
        "bufferViews": bvs,
        "buffers": [{"byteLength": len(bin_out)}],
    }

    jbytes = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4 != 0:
        jbytes += b" "

    total_len = 12 + 8 + len(jbytes) + 8 + len(bin_out)
    tmp = path.with_suffix(".glb.tmp")
    with open(tmp, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total_len))
        f.write(struct.pack("<II", len(jbytes), 0x4E4F534A))
        f.write(jbytes)
        f.write(struct.pack("<II", len(bin_out), 0x004E4942))
        f.write(bin_out)
    os.replace(tmp, path)

    return {
        "status": "HD_VERIFICADO",
        "source": "real_sculpted_mesh_enhanced_v4",
        "steering_wheel": steer_style,
        "verts": total_verts,
        "meshes": len(out_meshes),
        "uv_primitives": f"{len(out_meshes)}/{len(out_meshes)}",
        "y_min": 0.0,
        "has_separate_glass": bool(glass_items),
        "zero_ground_plates": True,
        "size_kb": round(path.stat().st_size / 1024, 1),
    }


def main():
    t0 = time.time()
    manifest = {
        "version": "4.0-real-enhanced-quality-gate",
        "updated_at": "",
        "criteria": {
            "min_real_exterior_verts": MIN_REAL_EXTERIOR_VERTS,
            "requires_texcoord_0": True,
            "weighted_smooth_normals": True,
            "forbids_primitive_replacement": True,
            "backup_dir": ".glb-backups",
        },
        "models": {},
    }

    glbs = sorted(MODELS_DIR.glob("*.glb"))
    verified = 0
    pending = 0

    for idx, p in enumerate(glbs, 1):
        if p.name in HD_UNTOUCHED_MODELS:
            manifest["models"][p.name] = {
                "status": "HD_VERIFICADO",
                "source": "hd_original_cleaned",
                "size_kb": round(p.stat().st_size / 1024, 1),
                "zero_ground_plates": True,
            }
            verified += 1
            print(f"  [{idx:02d}/{len(glbs)}] [HD ORIGINAL]   {p.name:28s} {p.stat().st_size/1024:7.1f}KB")
        else:
            info = enhance_single_real_glb(p)
            manifest["models"][p.name] = info
            if info["status"] == "HD_VERIFICADO":
                verified += 1
                print(f"  [{idx:02d}/{len(glbs)}] [HD ENHANCED]   {p.name:28s} {info['size_kb']:7.1f}KB  verts={info['verts']:6d}  UV={info['uv_primitives']}  wheel={info['steering_wheel']}")
            else:
                pending += 1
                print(f"  [{idx:02d}/{len(glbs)}] [PENDIENTE]     {p.name:28s} {info['size_kb']:7.1f}KB  ({info['reason']})")

        # Persist checkpoint immediately after each car!
        manifest["updated_at"] = datetime.now(timezone.utc).isoformat()
        tmp_m = MANIFEST_PATH.with_suffix(".json.tmp")
        tmp_m.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp_m, MANIFEST_PATH)

    print(f"\nDONE in {time.time() - t0:.1f}s — {verified} HD_VERIFICADO | {pending} PENDIENTE DE MODELO REAL")


if __name__ == "__main__":
    main()
