# MMT Skins Studio · Blender / RTX 4080 GLB Pipeline

## Reference Sources Layout
Create and inspect reference folders with:
```powershell
python scripts/prepare-glb-sources.py --apply
```
Layout per car:
```text
sources/<carSlug>/
├── internal/    # Official iRacing PSD/TGA templates
├── photos/      # Real-car multi-angle photos
└── yt_frames/   # Curated YouTube reference frames
```

## Blender / RTX 4080 Export Rules
1. **Scale & Pivot**: apply transforms (`1:1:1`), center pivot at ground level (`Y=0` / `Z=0` according to exporter axis).
2. **Material Separation**: keep bodywork paint (`body_paint` / `carpaint_body`) separate from glass (`glass`/`window`), carbon (`carbon`), wheels/tires, brake discs, and lights.
3. **UV Orientation**: align `TEXCOORD_0` 1:1 with the official `.psd` template (`CanvasTexture.flipY = false` in `src/lib/skins/preview-3d.ts`).
4. **Output Path**: save exported models to `public/assets/models/<carSlug>.glb`.

## Validation & Promotion to `VERIFIED_HD_GLBS`
Run the strict non-destructive auditor:
```powershell
python scripts/rebuild-fleet-glbs.py
```
A model may be promoted to `VERIFIED_HD_GLBS` in `src/lib/skins/preview-3d.ts` only when `public/assets/models/manifest_models.json` reports:
- Status: `HD_VERIFICADO`
- Vertices: `>= 25,000`
- Meshes: `>= 10`
- `TEXCOORD_0` coverage: `>= 80%`
- Zero floor plates / junk meshes.
