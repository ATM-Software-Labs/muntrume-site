#!/usr/bin/env python3
"""
MMT Skins Studio — Reproducible GLB Source Prep & Validator (non-destructive).

Creates `sources/<carSlug>/{photos,yt_frames,internal}` folders for each car and
validates any `.glb` placed in `public/assets/models/` against the strict HD criteria
(>= 25,000 verts, >= 10 meshes, >= 80% TEXCOORD_0 UVs).

Never modifies `VERIFIED_HD_GLBS` in `src/lib/skins/preview-3d.ts`.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
from datetime import datetime, timezone
from pathlib import Path

_REBUILD_SPEC = importlib.util.spec_from_file_location(
    "rebuild_fleet_glbs", Path(__file__).resolve().parent / "rebuild-fleet-glbs.py"
)
_REBUILD_MOD = importlib.util.module_from_spec(_REBUILD_SPEC)  # type: ignore[arg-type]
assert _REBUILD_SPEC and _REBUILD_SPEC.loader
_REBUILD_SPEC.loader.exec_module(_REBUILD_MOD)
inspect_glb = _REBUILD_MOD.inspect_glb
MIN_HD_VERTS = _REBUILD_MOD.MIN_HD_VERTS
MIN_HD_MESHES = _REBUILD_MOD.MIN_HD_MESHES


DEFAULT_CARS = ["ferrari296gt3", "fordmustanggt3", "porsche992gt3r", "mclaren720sgt3"]
REPO_ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = REPO_ROOT / "public" / "assets" / "models"


def ensure_source_tree(base_dir: Path, cars: list[str], dry_run: bool = True) -> list[str]:
    created = []
    for car in cars:
        slug = "".join(ch for ch in car.lower() if ch.isalnum())
        if not slug:
            continue
        for sub in ("photos", "yt_frames", "internal"):
            target = base_dir / slug / sub
            if not target.exists():
                created.append(str(target))
                if not dry_run:
                    target.mkdir(parents=True, exist_ok=True)
    return created


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare GLB reference source folders and validate .glb outputs")
    parser.add_argument("--sources", default=str(REPO_ROOT / "sources"), help="Root folder for reference sources")
    parser.add_argument("--cars", nargs="*", default=DEFAULT_CARS, help="Car slugs to prepare")
    parser.add_argument("--out", default=str(MODELS_DIR / "sources_manifest.json"), help="Output manifest JSON path")
    parser.add_argument("--apply", action="store_true", help="Create directories and write manifest (default: dry-run)")
    args = parser.parse_args()

    sources_dir = Path(args.sources)
    out_path = Path(args.out)
    dry_run = not args.apply

    created = ensure_source_tree(sources_dir, args.cars, dry_run=dry_run)
    models = {}
    if MODELS_DIR.exists():
        for p in sorted(MODELS_DIR.glob("*.glb")):
            models[p.name] = inspect_glb(p)

    manifest = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "dry-run" if dry_run else "apply",
        "criteria": {
            "min_hd_verts": MIN_HD_VERTS,
            "min_hd_meshes": MIN_HD_MESHES,
            "requires_texcoord_0": True,
        },
        "cars": args.cars,
        "folders_pending": created,
        "models": models,
    }

    print(f"[prepare-glb-sources] mode={manifest['mode']} cars={len(args.cars)} pending_dirs={len(created)} glbs={len(models)}")
    if not dry_run:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = out_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, out_path)
        print(f"[prepare-glb-sources] wrote {out_path}")


if __name__ == "__main__":
    main()
