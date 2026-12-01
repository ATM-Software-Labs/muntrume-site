#!/usr/bin/env python3
"""
MMT Skins Studio — Real GT3 Competition Aero Kit Integrator for Clean Street-Base Models
========================================================================================
Attaches a properly aligned, motorsport-grade GT3 Aero Kit directly inside `corvettec8gt3.glb`
in its exact local Z-up coordinate system (inside Sketchfab_model root, zero floor plates!):
  - Curved cambered carbon GT3 rear wing airfoil + twin swan-neck uprights anchored to rear deck
  - Paintable wing endplates (`Body_Color` material with calibrated rearWing UVs)
  - Extended front carbon splitter + left/right bumper diveplane canards
  - Full-length carbon side skirts + 5-strake rear diffuser + twin racing exhausts

Always creates an intact `.bak` backup in `.glb-backups/` before modifying.
"""

from __future__ import annotations

import json
import math
import os
import shutil
import struct
from pathlib import Path
from typing import List

import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = REPO_ROOT / "public" / "assets" / "models"
BACKUP_DIR = REPO_ROOT / ".glb-backups"


class AeroBuilder:
    def __init__(self):
        self.pos: List[np.ndarray] = []
        self.idx: List[np.ndarray] = []
        self.uvs: List[np.ndarray] = []
        self.vc = 0

    def add_box(self, center, size, rx=0.0, ry=0.0, rz=0.0, uv_rect=(0.28, 0.80, 0.44, 0.12)):
        cx, cy, cz = center
        sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        v = np.array([
            [-sx, -sy, -sz], [sx, -sy, -sz], [sx, sy, -sz], [-sx, sy, -sz],
            [-sx, -sy,  sz], [sx, -sy,  sz], [sx, sy,  sz], [-sx, sy,  sz],
        ], dtype=np.float32)
        if abs(rx) > 1e-5:
            c, s = math.cos(rx), math.sin(rx)
            v = v @ np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float32).T
        if abs(ry) > 1e-5:
            c, s = math.cos(ry), math.sin(ry)
            v = v @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float32).T
        if abs(rz) > 1e-5:
            c, s = math.cos(rz), math.sin(rz)
            v = v @ np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float32).T
        v += np.array([cx, cy, cz], dtype=np.float32)
        f = np.array([
            0, 2, 1, 0, 3, 2,  4, 5, 6, 4, 6, 7,
            0, 1, 5, 0, 5, 4,  2, 3, 7, 2, 7, 6,
            0, 4, 7, 0, 7, 3,  1, 2, 6, 1, 6, 5,
        ], dtype=np.uint32)
        ux, uy, uw, uh = uv_rect
        uv = np.array([
            [ux, uy], [ux + uw, uy], [ux + uw, uy + uh], [ux, uy + uh],
            [ux, uy], [ux + uw, uy], [ux + uw, uy + uh], [ux, uy + uh],
        ], dtype=np.float32)
        self.pos.append(v)
        self.idx.append(f + self.vc)
        self.uvs.append(uv)
        self.vc += len(v)

    def add_cambered_wing(self, y_rear: float, z_top: float, width: float = 2.02, chord: float = 0.34):
        """Builds a smooth cambered GT3 rear wing airfoil in Z-up coordinates (+Y = front, -Y = rear, +Z = up)."""
        nx, nc = 24, 14
        xs = np.linspace(-width * 0.5, width * 0.5, nx)
        ts = np.linspace(0.0, 2.0 * math.pi, nc, endpoint=False)
        verts = []
        uvs = []
        for ix, x in enumerate(xs):
            u_norm = ix / (nx - 1)
            for t in ts:
                # NACA-like inverted cambered airfoil cross-section
                s = 0.5 * (1.0 - math.cos(t))  # 0=leading edge (+Y), 1=trailing edge (-Y)
                thick = 0.038 * math.sin(t) * (1.0 - 0.35 * s)
                camber = 0.028 * math.sin(s * math.pi)
                y = y_rear + (0.5 - s) * chord
                # Angle of attack (trailing edge tilted up for downforce)
                z = z_top + camber + thick + (s - 0.5) * 0.055
                verts.append([x, y, z])
                uvs.append([0.28 + u_norm * 0.44, 0.80 + s * 0.12])
        verts = np.array(verts, dtype=np.float32)
        uvs = np.array(uvs, dtype=np.float32)
        idx = []
        for ix in range(nx - 1):
            for ic in range(nc):
                nic = (ic + 1) % nc
                a = ix * nc + ic
                b = (ix + 1) * nc + ic
                c = (ix + 1) * nc + nic
                d = ix * nc + nic
                idx.extend([a, b, c, a, c, d])
        self.pos.append(verts)
        self.idx.append(np.array(idx, dtype=np.uint32) + self.vc)
        self.uvs.append(uvs)
        self.vc += len(verts)

    def finalize(self):
        pos = np.vstack(self.pos).astype(np.float32)
        idx = np.concatenate(self.idx).astype(np.uint32)
        uvs = np.vstack(self.uvs).astype(np.float32)
        tris = idx.reshape(-1, 3)
        v0, v1, v2 = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)
        norms = np.zeros_like(pos, dtype=np.float32)
        np.add.at(norms, tris[:, 0], fn)
        np.add.at(norms, tris[:, 1], fn)
        np.add.at(norms, tris[:, 2], fn)
        ln = np.linalg.norm(norms, axis=1, keepdims=True)
        norms = np.where(ln > 1e-8, norms / np.maximum(ln, 1e-8), np.array([[0.0, 0.0, 1.0]], dtype=np.float32)).astype(np.float32)
        return pos, norms, uvs, idx


def attach_gt3_kit_to_corvette():
    path = MODELS_DIR / "corvettec8gt3.glb"
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    bak = BACKUP_DIR / "corvettec8gt3.glb.bak"
    if not bak.exists():
        shutil.copy2(path, bak)

    raw = bak.read_bytes()
    magic, ver, _ = struct.unpack("<4sII", raw[:12])
    assert magic == b"glTF"
    c0_len, _ = struct.unpack("<II", raw[12:20])
    gltf = json.loads(raw[20 : 20 + c0_len].decode("utf-8"))
    c1_len, _ = struct.unpack("<II", raw[20 + c0_len : 28 + c0_len])
    bin_data = bytearray(raw[28 + c0_len : 28 + c0_len + c1_len])

    # Strip old misaligned GT3_Carbon_Aero_Kit & floating License Plate boxes
    junk_patterns = ("gt3_carbon_aero_kit", "license plate")
    junk_mesh_idx = {
        i for i, m in enumerate(gltf.get("meshes", []))
        if any(p in str(m.get("name", "")).lower() for p in junk_patterns)
    }
    for nd in gltf.get("nodes", []):
        if nd.get("mesh") in junk_mesh_idx:
            del nd["mesh"]
            nd["name"] = f"stripped_{nd.get('name', 'junk')}"

    # Find Sketchfab_model root (node 0) which holds the car in Z-up coordinates:
    # X = [-1.09, +1.09], Y = [-2.63 (rear), +2.62 (front)], Z = [-0.59 (bottom), +0.62 (roof)]
    carbon = AeroBuilder()
    paint_ep = AeroBuilder()

    # 1. Curved GT3 Rear Wing Airfoil + Gurney Flap (anchored at rear y=-2.48, z=+0.52)
    carbon.add_cambered_wing(y_rear=-2.48, z_top=0.52, width=2.04, chord=0.34)
    carbon.add_box([0.0, -2.65, 0.565], [2.04, 0.025, 0.028])  # Gurney flap

    # 2. Twin Swan-Neck Carbon Uprights anchored cleanly to rear deck (z=+0.18..+0.55)
    for s in (-1.0, 1.0):
        px = s * 0.44
        carbon.add_box([px, -2.30, 0.36], [0.028, 0.22, 0.36], rx=-0.30)  # main riser
        carbon.add_box([px, -2.42, 0.54], [0.028, 0.24, 0.055], rx=0.10)  # swan-neck top hook
        # Paintable GT3 Wing Endplates (Body_Color material!)
        paint_ep.add_box([s * 1.03, -2.48, 0.49], [0.022, 0.44, 0.28], uv_rect=(0.28, 0.80, 0.44, 0.12))

    # 3. Extended Front Carbon Splitter + Left/Right Bumper Diveplane Canards (front y=+2.48..+2.76, z=-0.54)
    carbon.add_box([0.0, 2.58, -0.545], [2.14, 0.34, 0.026])  # splitter blade
    for s in (-1.0, 1.0):
        carbon.add_box([s * 1.07, 2.54, -0.47], [0.024, 0.32, 0.16])  # splitter end fence
        carbon.add_box([s * 1.04, 2.36, -0.34], [0.12, 0.30, 0.022], rx=0.22, ry=s * 0.18)  # lower canard
        carbon.add_box([s * 1.02, 2.26, -0.22], [0.10, 0.24, 0.020], rx=0.24, ry=s * 0.20)  # upper canard

    # 4. Full-Length Carbon Side Skirts (y=-1.45..+1.45, z=-0.54)
    for s in (-1.0, 1.0):
        carbon.add_box([s * 1.06, 0.0, -0.535], [0.11, 2.75, 0.032])

    # 5. Multi-Channel 5-Strake Rear Diffuser + Twin Racing Exhausts (rear y=-2.58, z=-0.50)
    carbon.add_box([0.0, -2.54, -0.51], [1.56, 0.32, 0.04], rx=0.18)
    for k in (-2, -1, 0, 1, 2):
        carbon.add_box([k * 0.32, -2.56, -0.47], [0.020, 0.34, 0.14])

    # Find existing materials for Carbon_Fiber & Body_Color
    mats = gltf.get("materials", [])
    carbon_mat_idx = next((i for i, m in enumerate(mats) if "carbon" in str(m.get("name", "")).lower()), None)
    if carbon_mat_idx is None:
        carbon_mat_idx = len(mats)
        mats.append({
            "name": "carbon_aero",
            "pbrMetallicRoughness": {"baseColorFactor": [0.10, 0.11, 0.12, 1.0], "metallicFactor": 0.18, "roughnessFactor": 0.42},
        })
    body_mat_idx = next((i for i, m in enumerate(mats) if "body_color" in str(m.get("name", "")).lower()), 0)

    def append_mesh(name: str, builder: AeroBuilder, mat_idx: int) -> int:
        pos, norms, uvs, idx = builder.finalize()
        bvs = gltf["bufferViews"]
        accs = gltf["accessors"]

        def push(b: bytes, target: int) -> int:
            while len(bin_data) % 4 != 0:
                bin_data.append(0)
            off = len(bin_data)
            bin_data.extend(b)
            bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(b), "target": target})
            return len(bvs) - 1

        bv_p = push(pos.tobytes(), 34962)
        ap = len(accs)
        accs.append({"bufferView": bv_p, "componentType": 5126, "count": len(pos), "type": "VEC3",
                     "min": [float(v) for v in pos.min(axis=0)], "max": [float(v) for v in pos.max(axis=0)]})
        bv_n = push(norms.tobytes(), 34962)
        an = len(accs)
        accs.append({"bufferView": bv_n, "componentType": 5126, "count": len(norms), "type": "VEC3"})
        bv_u = push(uvs.tobytes(), 34962)
        au = len(accs)
        accs.append({"bufferView": bv_u, "componentType": 5126, "count": len(uvs), "type": "VEC2"})
        bv_i = push(idx.tobytes(), 34963)
        ai = len(accs)
        accs.append({"bufferView": bv_i, "componentType": 5125, "count": len(idx), "type": "SCALAR"})

        mi = len(gltf["meshes"])
        gltf["meshes"].append({
            "name": name,
            "primitives": [{"attributes": {"POSITION": ap, "NORMAL": an, "TEXCOORD_0": au}, "indices": ai, "material": mat_idx}],
        })
        ni = len(gltf["nodes"])
        gltf["nodes"].append({"name": name, "mesh": mi})
        return ni

    n_carbon = append_mesh("carbon_aero_gt3_wing_splitter_diffuser", carbon, carbon_mat_idx)
    n_endplates = append_mesh("body_paint_gt3_wing_endplates", paint_ep, body_mat_idx)

    # Attach directly inside Sketchfab_model root (node 0) so Z-up -> Y-up transform matches 100%!
    root0 = gltf["nodes"][0]
    root0.setdefault("children", []).extend([n_carbon, n_endplates])

    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    gltf["buffers"][0]["byteLength"] = len(bin_data)

    jbytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4 != 0:
        jbytes += b" "

    total_len = 12 + 8 + len(jbytes) + 8 + len(bin_data)
    tmp = path.with_suffix(".glb.tmp")
    with open(tmp, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", ver, total_len))
        f.write(struct.pack("<II", len(jbytes), 0x4E4F534A))
        f.write(jbytes)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942))
        f.write(bin_data)
    os.replace(tmp, path)
    print(f"OK: Attached aligned GT3 Competition Aero Kit to {path.name} ({path.stat().st_size/1024:.1f} KB)")


if __name__ == "__main__":
    attach_gt3_kit_to_corvette()
