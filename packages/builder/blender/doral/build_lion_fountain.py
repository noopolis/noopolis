"""Build Doral Lion Fountain matching the photo.

What it holds:
1. Top seated couple: two finished library people (BODY_MAN + BODY_WOMAN), robed,
   seated side-by-side with arm around shoulder, 2.4x taller (~1.56m above upper bowl),
   fused into one closed stone surface via voxel remesh (2 cm) + light smoothing.
2. Slimmer, taller central column (r=0.44m, z=2.48..5.05m) with carved relief figures
   & lion masks, lifting the upper scalloped bowl cleanly above the red-tile porch roof.
3. Long straight-front classical square basin wall (~7.84m wide) with projecting square
   corner posts, British Museum carved lion masks, and rows of readable standing draped
   library figures pressed flat in recessed frieze panels.
4. Mostly light grey-beige travertine stone (zero loud yellow-green moss), dark grooves,
   and brown water stains ONLY under the two bowls and splash column.
5. Photo-exact lions: 4 big seated lions on the square corner posts facing inward,
   4 big standing/striding heroic lions on the inner base looking outward (paws on orbs),
   plus 2 smaller inner companion seated lions.
6. Fewer, ultra-thin broken water streams with separated droplets (no white wires).

Exports:
  entrance-porch/doral-lion-fountain-{near,mid,far}.glb
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import math
from mathutils import Vector
from fountain_stone import (
    OUT_DIR, SRC_DIR, _hash2, bake_stone_weathering, clear_scene,
    make_delicate_water_mat, make_stone_mat, make_stone_normal_image,
)
from fountain_reliefs import add_top_seated_couple, build_lion_mask_mesh
from fountain_basin import add_photo_exact_lions, add_slim_tall_carved_column, add_square_basin_wall_and_reliefs


def add_delicate_broken_water_streams(col, water_mat):
    """Fewer, thinner broken water streams with separated droplets (NO continuous thick white wires!)."""
    bm = bmesh.new()

    def eval_arc(p0, p1, apex_z, t):
        x = p0[0] * (1 - t) + p1[0] * t
        y = p0[1] * (1 - t) + p1[1] * t
        z = p0[2] * (1 - t) + p1[2] * t + 4.0 * t * (1.0 - t) * (apex_z - 0.5 * (p0[2] + p1[2]))
        return Vector((x, y, z))

    def add_seg_filament(p0, p1, apex_z, t_start, t_end, r0, r1, steps=4, sides=5):
        rings = []
        for k in range(steps + 1):
            t = t_start + (t_end - t_start) * (k / float(steps))
            c = eval_arc(p0, p1, apex_z, t)
            c2 = eval_arc(p0, p1, apex_z, min(1.0, t + 0.015))
            tang = c2 - c
            if tang.length < 1e-5:
                tang = Vector((0, 0, -1))
            q = tang.normalized().to_track_quat("Z", "Y").to_matrix()
            rad = r0 * (1 - t) + r1 * t
            rings.append([bm.verts.new(c + q @ Vector((rad * math.cos((s / sides) * math.tau), rad * math.sin((s / sides) * math.tau), 0.0))) for s in range(sides)])
        for j in range(len(rings) - 1):
            for s in range(sides):
                s2 = (s + 1) % sides
                f = bm.faces.new((rings[j][s], rings[j][s2], rings[j + 1][s2], rings[j + 1][s]))
                f.smooth = True

    def add_droplet(center, rad):
        res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=rad)
        for v in res["verts"]:
            v.co.z *= 1.65
            v.co += center

    def add_broken_stream(p0, p1, apex_z, r_thin=0.0055, seed=0):
        # First continuous narrow jet (0..0.38), then breaking into thin filaments & falling droplets.
        add_seg_filament(p0, p1, apex_z, 0.0, 0.36, r_thin, r_thin * 1.15, steps=5)
        add_seg_filament(p0, p1, apex_z, 0.42, 0.62, r_thin * 0.95, r_thin * 1.25, steps=3)
        add_seg_filament(p0, p1, apex_z, 0.69, 0.84, r_thin * 0.85, r_thin * 1.15, steps=2)
        for k in range(7):
            td = 0.38 + k * 0.095 + (_hash2(k, seed, 3) - 0.5) * 0.03
            if td <= 0.99:
                c = eval_arc(p0, p1, apex_z, td)
                jitter = Vector(((_hash2(k, seed, 7) - 0.5) * 0.035, (_hash2(k, seed, 11) - 0.5) * 0.035, 0.0))
                add_droplet(c + jitter, r_thin * (1.2 + 0.7 * _hash2(k, seed, 19)))

    # 1. 2 slender arching mouth jets from the 2 front standing lions outward (originating cleanly at lion mouths.)
    add_broken_stream((0.76, -2.02, 2.56), (1.95, -2.84, 0.85), 2.74, r_thin=0.0055, seed=1)
    add_broken_stream((0.76, 2.02, 2.56), (1.95, 2.84, 0.85), 2.74, r_thin=0.0055, seed=2)
    # 2. 2 slender inward mouth arcs from the 2 front corner seated lions (facing inward now.)
    add_broken_stream((3.04, -2.62, 2.26), (2.25, -1.85, 0.85), 2.36, r_thin=0.005, seed=3)
    add_broken_stream((3.04, 2.62, 2.26), (2.25, 1.85, 0.85), 2.36, r_thin=0.005, seed=4)
    # 3. 2 rear corner lion mouth arcs
    add_broken_stream((-3.04, -2.62, 2.26), (-2.25, -1.85, 0.85), 2.36, r_thin=0.005, seed=5)
    add_broken_stream((-3.04, 2.62, 2.26), (-2.25, 1.85, 0.85), 2.36, r_thin=0.005, seed=6)

    # 4. ONLY 8 ultra-thin delicate dripping streams from Upper Bowl rim (z=5.48 -> 2.52)
    for i in range(8):
        a = (i / 8.0) * math.tau + 0.22
        ca, sa = math.cos(a), math.sin(a)
        add_broken_stream((1.38 * ca, 1.38 * sa, 5.46), (1.54 * ca, 1.54 * sa, 2.52), 5.48, r_thin=0.0045, seed=20 + i)

    # 5. ONLY 8 ultra-thin delicate dripping streams from Lower Bowl rim (z=2.48 -> 0.72)
    for i in range(8):
        a = (i / 8.0) * math.tau + 0.35
        ca, sa = math.cos(a), math.sin(a)
        add_broken_stream((1.68 * ca, 1.68 * sa, 2.48), (2.10 * ca, 2.10 * sa, 0.72), 2.50, r_thin=0.0055, seed=40 + i)

    bm.normal_update()
    me = bpy.data.meshes.new("Fountain_BrokenWaterStreams")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Fountain_BrokenWaterStreams", me)
    obj.data.materials.append(water_mat)
    col.objects.link(obj)
    return obj


def build_fountain_lod(lod_name, src_lod):
    clear_scene()
    col = bpy.context.scene.collection

    norm_img = make_stone_normal_image()
    stone_dry = make_stone_mat("Fountain_LightTravertine", norm_img, bowl_wet=False)
    stone_bowl_wet = make_stone_mat("Fountain_BowlWetBrown", norm_img, bowl_wet=True)
    water_mat = make_delicate_water_mat()

    # Import g20-models source ONLY to extract the 3 high-detail museum-scanned assets (seated lion, standing lion, orb) + 2 scalloped bowls.
    src_path = os.path.join(SRC_DIR, f"lion-fountain-{src_lod}.glb")
    bpy.ops.import_scene.gltf(filepath=src_path)

    seated_me = bpy.data.objects["Outer_SeatedLion_0"].data.copy()
    standing_me = bpy.data.objects["Inner_HeroicLion_0"].data.copy()
    sphere_me = bpy.data.objects["InnerLion_Sphere_0"].data.copy()

    # Keep ONLY Lower_ScallopedBowl, LowerBowl_Water, Upper_ScallopedBowl, UpperBowl_Water, Basin_WaterSurface
    keep_exact = {"Lower_ScallopedBowl", "LowerBowl_Water", "Upper_ScallopedBowl", "UpperBowl_Water", "Basin_WaterSurface"}
    for o in list(bpy.data.objects):
        if o.name not in keep_exact:
            bpy.data.objects.remove(o, do_unlink=True)

    # Adjust Basin_WaterSurface to fit cleanly inside our square inner wall ([-3.06, +3.06], z=0.72)
    bw = bpy.data.objects.get("Basin_WaterSurface")
    if bw:
        bm_w = bmesh.new()
        bmesh.ops.create_grid(bm_w, x_segments=8, y_segments=8, size=3.06)
        for v in bm_w.verts:
            v.co.z = 0.72 + 0.006 * math.sin(v.co.x * 4.0) * math.cos(v.co.y * 4.0)
        bm_w.normal_update()
        bm_w.to_mesh(bw.data)
        bm_w.free()
        bw.location = (0.0, 0.0, 0.0)
        bw.scale = (1.0, 1.0, 1.0)

    # Lift Upper_ScallopedBowl & UpperBowl_Water cleanly (+1.14m) atop our taller slimmer column -> z=5.20..5.80m.
    for name in ("Upper_ScallopedBowl", "UpperBowl_Water"):
        uo = bpy.data.objects.get(name)
        if uo:
            uo.location.z += 1.14

    # Apply wet brown water-stained stone ONLY to Lower_ScallopedBowl and Upper_ScallopedBowl.
    for bname in ("Lower_ScallopedBowl", "Upper_ScallopedBowl"):
        bo = bpy.data.objects.get(bname)
        if bo:
            bo.data.materials.clear()
            bo.data.materials.append(stone_bowl_wet)
            bake_stone_weathering(bo, uv_scale=0.72, brown_under=0.92, groove_dark=0.58)
            for p in bo.data.polygons:
                p.use_smooth = True

    # Build shared British Museum lion mask once
    mask_mesh = build_lion_mask_mesh(stone_dry, lod_name)

    # Put the parts together.
    add_square_basin_wall_and_reliefs(col, stone_dry, stone_bowl_wet, mask_mesh, lod_name)
    add_slim_tall_carved_column(col, stone_bowl_wet, mask_mesh, lod_name)
    add_photo_exact_lions(col, seated_me, standing_me, sphere_me, stone_dry)
    add_top_seated_couple(col, stone_dry, lod_name, bowl_top_z=5.66)
    add_delicate_broken_water_streams(col, water_mat)

    out_path = os.path.join(OUT_DIR, f"doral-lion-fountain-{lod_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_materials="EXPORT",
        export_yup=True,
        export_apply=False,
    )
    mb = os.path.getsize(out_path) / (1024 * 1024)
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"[build_lion_fountain] {lod_name}: {mb:.2f} MB ({tris} polys) -> {out_path}")


def main():
    for lod_name, src_lod in (("near", "near"), ("mid", "middle"), ("far", "far")):
        build_fountain_lod(lod_name, src_lod)


if __name__ == "__main__":
    main()
