"""Build hyper-realistic Miami Royal, Date and Coconut palms using 4-rank dense plumose Cycles frond sheets."""
import argparse
import json
import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from doral_common import (
    add_camera,
    export_glb,
    mesh_tri_count,
    reset_scene,
    save_side_by_side,
    setup_cycles,
    setup_miami_sky,
    write_sheet,
)
from palm_textures import (
    build_crownshaft_maps,
    build_date_trunk_maps,
    build_leaflet_maps,
    build_royal_trunk_maps,
)


from palm_materials import make_image_bsdf, make_frond_sheet_mat, bake_dense_leaflet_curtain
from palm_geometry import build_royal_palm, build_date_palm, build_coconut_palm, build_far_cross, render_far_sprite


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--spec", default="")
    parser.add_argument("--photo", default="")
    parser.add_argument("--blend-out", default="")
    args, _ = parser.parse_known_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    sun_elev, sun_azim = 32.95, 146.52
    if args.spec and os.path.exists(args.spec):
        with open(args.spec, "r", encoding="utf-8") as fh:
            sp = json.load(fh)
        sun_elev = sp["sun"]["elevationDeg"]
        sun_azim = sp["sun"]["azimuthDegCWFromNorth"]

    tex_cache = os.path.join(args.assets, "baked_palm_textures")
    os.makedirs(tex_cache, exist_ok=True)
    hdri = os.path.join(args.assets, "hdri", "kloofendal_43d_clear_puresky_2k.exr")

    map_paths = {
        "trunk": build_royal_trunk_maps(args.assets, tex_cache, force=True),
        "crownshaft": build_crownshaft_maps(tex_cache, force=True),
        "date_trunk": build_date_trunk_maps(args.assets, tex_cache, force=True),
        "leaflet": build_leaflet_maps(tex_cache, force=True),
    }

    # Bake 2 crisp feathery botanical leaflet curtains (Royal/Coconut plumose + Date Palm dense sword).
    royal_curtain = os.path.join(tex_cache, "royal_curtain_v3.png")
    date_curtain = os.path.join(tex_cache, "date_curtain_v3.png")
    bake_dense_leaflet_curtain(map_paths["leaflet"], royal_curtain, hdri, n_leaflets=72, max_len=0.98, blade_w=0.030, stiff=False, seed=17, force=True)
    bake_dense_leaflet_curtain(map_paths["leaflet"], date_curtain, hdri, n_leaflets=84, max_len=0.86, blade_w=0.028, stiff=True, seed=29, force=True)

    # Assemble all palm species & LODs in one clean scene.
    reset_scene()
    scene = setup_cycles(samples=64, width=960, height=720)
    setup_miami_sky(hdri, sun_elev_deg=sun_elev, sun_azim_deg=sun_azim, sun_energy=5.8, hdri_strength=1.15)

    mats = {
        "trunk": make_image_bsdf("RoyalTrunk", map_paths["trunk"]),
        "date_trunk": make_image_bsdf("DateTrunk", map_paths["date_trunk"]),
        "crownshaft": make_image_bsdf("RoyalCrownshaft", map_paths["crownshaft"]),
        "royal_young": make_frond_sheet_mat("RoyalLeafYoung", royal_curtain, tint=(1.22, 1.32, 0.86), translucency=0.36),
        "royal_mid": make_frond_sheet_mat("RoyalLeafMid", royal_curtain, tint=(1.04, 1.12, 0.94), translucency=0.30),
        "royal_old": make_frond_sheet_mat("RoyalLeafOld", royal_curtain, tint=(0.90, 0.90, 0.72), translucency=0.22),
        "royal_dead": make_frond_sheet_mat("RoyalLeafDead", royal_curtain, tint=(1.32, 0.92, 0.44), translucency=0.10, roughness=0.72),
        "date_young": make_frond_sheet_mat("DateLeafYoung", date_curtain, tint=(1.04, 1.15, 0.96), translucency=0.24),
        "date_mid": make_frond_sheet_mat("DateLeafMid", date_curtain, tint=(0.92, 1.02, 0.90), translucency=0.20),
        "date_old": make_frond_sheet_mat("DateLeafOld", date_curtain, tint=(0.82, 0.84, 0.68), translucency=0.16),
    }

    created_near = []
    # 5 unique Cuban Royal Palms + 2 distinct Date Palms + Coconut Palm: varied bend, height, wind, spread & dead fronds.
    specs = [
        ("royal-palm-a", "royal", 10.6, 101, (0.28, -0.16), 0.14, 32, (0.45, 0.22), 1, 1.00),
        ("royal-palm-b", "royal", 13.2, 202, (-0.48, 0.28), 0.28, 34, (0.90, 0.40), 2, 1.06),
        ("royal-palm-c", "royal", 9.1, 303, (0.22, 0.36), 0.16, 28, (0.35, -0.25), 1, 0.92),
        ("royal-palm-d", "royal", 11.9, 407, (0.62, 0.18), 0.32, 27, (1.05, 0.30), 2, 0.96),
        ("royal-palm-e", "royal", 14.1, 513, (-0.24, -0.32), 0.18, 36, (0.55, 0.35), 2, 1.08),
        ("date-palm", "date", 5.8, 404, (0.0, 0.0), 0.06, 52, (0.20, 0.10), 0, 1.00),
        ("date-palm-b", "date", 7.4, 619, (0.22, -0.14), 0.12, 46, (0.35, 0.15), 0, 0.94),
        ("coconut-palm", "coconut", 9.6, 505, (1.45, -0.42), 0.58, 26, (0.55, 0.25), 1, 1.00),
    ]

    for vname, kind, th, seed, lean, curv, fc, wind, dead_n, spread in specs:
        pdir = os.path.join(args.out, vname)
        os.makedirs(pdir, exist_ok=True)
        if kind == "royal":
            near_o = build_royal_palm(vname + "_near", th, seed, mats, lean, curv, fc, "near", wind=wind, dead_count=dead_n, crown_spread=spread)
            mid_o = build_royal_palm(vname + "_mid", th, seed, mats, lean, curv, fc, "mid", wind=wind, dead_count=dead_n, crown_spread=spread)
            total_h = th + 4.8
        elif kind == "date":
            near_o = build_date_palm(vname + "_near", th, seed, mats, "near")
            mid_o = build_date_palm(vname + "_mid", th, seed, mats, "mid")
            total_h = th + 4.4
        else:
            near_o = build_coconut_palm(vname + "_near", th, seed, mats, "near")
            mid_o = build_coconut_palm(vname + "_mid", th, seed, mats, "mid")
            total_h = th + 4.2

        created_near.append(near_o)
        near_t = mesh_tri_count([near_o])
        near_b = export_glb([near_o], os.path.join(pdir, f"{vname}-near.glb"))
        mid_t = mesh_tri_count([mid_o])
        mid_b = export_glb([mid_o], os.path.join(pdir, f"{vname}-mid.glb"))
        bpy.data.objects.remove(mid_o, do_unlink=True)

        far_png = os.path.join(tex_cache, f"{vname}_far_v2.png")
        render_far_sprite(scene, near_o, created_near, total_h, far_png)
        far_o = build_far_cross(vname + "_far", total_h, total_h * 0.44, far_png)
        far_t = mesh_tri_count([far_o])
        far_b = export_glb([far_o], os.path.join(pdir, f"{vname}-far.glb"))
        bpy.data.objects.remove(far_o, do_unlink=True)

        write_sheet(pdir, vname, {
            "species": {"royal": "Roystonea regia (Cuban Royal Palm)", "date": "Phoenix canariensis (Canary Island Date Palm)", "coconut": "Cocos nucifera (Coconut Palm)"}[kind],
            "height_m": round(total_h, 2),
            "frond_count_near": fc,
            "triangles_near": near_t,
            "triangles_mid": mid_t,
            "triangles_far": far_t,
            "size_kb_near": round(near_b / 1024, 1),
            "size_kb_mid": round(mid_b / 1024, 1),
            "size_kb_far": round(far_b / 1024, 1),
            "textures": "512x1024 bark PBR, 256x512 crownshaft, 1024x512 118-leaflet Cycles curtain atlas, 512x512 far sprite (WEBP)",
            "sources": "Poly Haven bark_bluegum, bark_platanus, palm_bark, palm_tree_bark (CC0) + Cycles botanical frond bakes",
        })
        print(f"EXPORTED {vname}: near={near_t} tris ({near_b/1024:.0f}KB) mid={mid_t} ({mid_b/1024:.0f}KB) far={far_t} ({far_b/1024:.0f}KB)", flush=True)

    # Arrange diverse palm grove showcasing all 5 unique Royal Palms + Date & Coconut Palms.
    created_near[0].location = (-5.8, 2.2, 0.0)
    created_near[1].location = (-2.2, 3.8, 0.0)
    created_near[2].location = (1.6, 1.8, 0.0)
    created_near[3].location = (4.8, 3.4, 0.0)
    created_near[4].location = (-9.0, 4.4, 0.0)
    created_near[5].location = (8.2, 2.8, 0.0)
    created_near[6].location = (11.5, 4.8, 0.0)
    created_near[7].location = (-12.5, 5.2, 0.0)

    bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0.0, 0.0, 0.0))
    g = bpy.context.active_object
    gm = bpy.data.materials.new("GrassPreview")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.22, 0.06, 1.0)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    g.data.materials.append(gm)

    if args.blend_out:
        os.makedirs(os.path.dirname(args.blend_out), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=args.blend_out)

    scene.render.film_transparent = False
    scene.render.resolution_x = 960
    scene.render.resolution_y = 720
    scene.cycles.samples = 64
    add_camera("PalmBeautyCam", loc=(0.4, -15.5, 2.2), target=(0.8, 2.5, 9.0), lens_mm=34.0)
    render_out = os.path.join(args.out, "royal-palm-a", "cycles-render.png")
    scene.render.filepath = render_out
    bpy.ops.render.render(write_still=True)

    if args.photo and os.path.exists(args.photo):
        comp_out = os.path.join(args.out, "royal-palm-a", "compare-640.png")
        save_side_by_side(args.photo, render_out, comp_out, crop_width=640)
        print("WROTE COMPARE:", comp_out, flush=True)


if __name__ == "__main__":
    main()
