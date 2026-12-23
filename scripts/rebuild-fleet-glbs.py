#!/usr/bin/env python3
"""
MMT Skins Studio — Strict Non-Destructive .GLB Auditor & Backup-First Cleaner
=============================================================================
STRICT SAFETY RULES:
  1. NEVER overwrites any .GLB with procedural/primitive/blocky geometry.
  2. ALWAYS creates an intact `.bak` backup before modifying any .GLB file.
  3. ONLY marks a model as `hd_verified` if it has genuine high-poly multi-part
     automotive geometry (>= 25,000 vertices, >= 10 meshes, real TEXCOORD_0 UVs).
  4. Non-HD / UV-less models are honestly recorded as `needs_real_hd_glb` in
     `public/assets/models/manifest_models.json` so the web viewer cleanly uses
     the calibrated multi-angle `GT` fallback instead of showing blocky cars.

Usage:
    python scripts/rebuild-fleet-glbs.py           # audit all 42 models & update manifest
    python scripts/rebuild-fleet-glbs.py --clean   # strip floor plates on junk meshes (with .bak backup)
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import struct
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = REPO_ROOT / "public" / "assets" / "models"
MANIFEST_PATH = MODELS_DIR / "manifest_models.json"
BACKUP_DIR = REPO_ROOT / ".glb-backups"

MIN_HD_VERTS = 25000
MIN_HD_MESHES = 10


def inspect_glb(path: Path) -> dict:
    raw = path.read_bytes()
    if len(raw) < 20 or raw[:4] != b"glTF":
        return {"status": "defective", "reason": "Invalid GLB header", "verts": 0, "meshes": 0, "uv_primitives": 0}
    c0_len, _ = struct.unpack("<II", raw[12:20])
    gltf = json.loads(raw[20 : 20 + c0_len].decode("utf-8"))
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])

    total_verts = 0
    uv_prims = 0
    total_prims = 0
    for m in meshes:
        for p in m.get("primitives", []):
            total_prims += 1
            pos_i = p.get("attributes", {}).get("POSITION")
            if pos_i is not None and pos_i < len(accessors):
                total_verts += accessors[pos_i].get("count", 0)
            if "TEXCOORD_0" in p.get("attributes", {}):
                uv_prims += 1

    is_hd_verified = (
        total_verts >= MIN_HD_VERTS
        and len(meshes) >= MIN_HD_MESHES
        and uv_prims > 0
        and uv_prims >= total_prims * 0.8
    )

    active_mesh_indices = {n["mesh"] for n in gltf.get("nodes", []) if "mesh" in n}
    active_meshes = [m for i, m in enumerate(meshes) if i in active_mesh_indices] if active_mesh_indices else meshes
    mat_names = " ".join(str(m.get("name", "")).lower() for m in gltf.get("materials", []))
    mesh_names = " ".join(str(m.get("name", "")).lower() for m in active_meshes)
    all_names = f"{mat_names} {mesh_names}"
    has_glass = any(k in all_names for k in ("glass", "window", "windshield", "visor", "canopy"))
    has_wheels = any(k in all_names for k in ("wheel", "tire", "tyre", "rim"))
    has_ground_junk = any(k in mesh_names for k in ("gt3_carbon_aero_kit", "shadow_plane", "floor_plate", "ground_plane"))

    if has_ground_junk:
        is_hd_verified = False

    reasons = []
    if total_verts < MIN_HD_VERTS:
        reasons.append(f"Low vertex density ({total_verts} < {MIN_HD_VERTS})")
    if len(meshes) < MIN_HD_MESHES:
        reasons.append(f"Insufficient multi-part meshes ({len(meshes)} < {MIN_HD_MESHES})")
    if uv_prims == 0:
        reasons.append("No TEXCOORD_0 UVs")
    if has_ground_junk:
        reasons.append("Ground plate / disconnected floor junk detected")

    return {
        "status": "HD_VERIFICADO" if is_hd_verified else "PENDIENTE DE MODELO REAL",
        "size_kb": round(path.stat().st_size / 1024, 1),
        "verts": total_verts,
        "meshes": len(meshes),
        "uv_primitives": f"{uv_prims}/{total_prims}",
        "has_separate_glass": has_glass,
        "has_wheels": has_wheels,
        "zero_ground_plates": not has_ground_junk,
        "issues": reasons,
    }


def clean_floor_plates_with_backup(path: Path) -> list[str]:
    raw = path.read_bytes()
    magic, ver, _ = struct.unpack("<4sII", raw[:12])
    if magic != b"glTF":
        return []
    c0_len, _ = struct.unpack("<II", raw[12:20])
    gltf = json.loads(raw[20 : 20 + c0_len].decode("utf-8"))
    rest = raw[20 + c0_len :]

    junk_patterns = ("gt3_carbon_aero_kit", "shadow_plane", "mt_shadow_plane", "floor_plate", "ground_plane")
    if path.name.lower() == "corvettec8gt3.glb":
        junk_patterns = junk_patterns + ("license plate",)

    meshes = gltf.get("meshes", [])
    junk_indices = set()
    removed = []
    for i, m in enumerate(meshes):
        nm = str(m.get("name", "")).lower()
        if any(pat in nm for pat in junk_patterns):
            junk_indices.add(i)
            removed.append(m.get("name", f"mesh_{i}"))

    if not junk_indices:
        return []

    # ALWAYS create intact backup before modifying any .GLB
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    bak_path = BACKUP_DIR / f"{path.name}.bak"
    if not bak_path.exists():
        shutil.copy2(path, bak_path)

    for node in gltf.get("nodes", []):
        if node.get("mesh") in junk_indices:
            del node["mesh"]
            node["name"] = f"stripped_{node.get('name', 'junk')}"

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + len(rest)
    header = struct.pack("<4sII", b"glTF", ver, total_len)
    c0 = struct.pack("<II", len(json_bytes), 0x4E4F534A)
    tmp = path.with_suffix(".glb.tmp")
    with open(tmp, "wb") as f:
        f.write(header)
        f.write(c0)
        f.write(json_bytes)
        f.write(rest)
    os.replace(tmp, path)
    return removed


def main():
    parser = argparse.ArgumentParser(description="MMT Skins Studio — Strict Non-Destructive GLB Auditor & Cleaner")
    parser.add_argument("--clean", action="store_true", help="Strip floor plates/junk meshes (always creates .bak first)")
    args = parser.parse_args()

    glbs = sorted(MODELS_DIR.glob("*.glb"))
    manifest = {
        "version": "3.0-strict-hd",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "criteria": {
            "min_hd_verts": MIN_HD_VERTS,
            "min_hd_meshes": MIN_HD_MESHES,
            "requires_texcoord_0": True,
            "forbids_primitive_replacement": True,
        },
        "models": {},
    }

    hd_count = 0
    for p in glbs:
        removed = clean_floor_plates_with_backup(p) if args.clean else []
        info = inspect_glb(p)
        if removed:
            info["stripped_junk"] = removed
        if info["status"] == "HD_VERIFICADO":
            hd_count += 1
        manifest["models"][p.name] = info
        tag = "[HD VERIFICADO]" if info["status"] == "HD_VERIFICADO" else "[PENDIENTE]    "
        print(f"  {tag} {p.name:28s} {info['size_kb']:7.1f}KB  verts={info['verts']:6d}  meshes={info['meshes']:3d}  UV={info['uv_primitives']}")

    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = MANIFEST_PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, MANIFEST_PATH)
    print(f"\nStrict Audit Complete: {hd_count} HD Verificado | {len(glbs) - hd_count} GT Multi-Angle Fallback (needs real HD .GLB)")


if __name__ == "__main__":
    main()
