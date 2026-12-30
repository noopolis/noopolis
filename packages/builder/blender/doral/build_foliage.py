"""Build dense Doral entrance gardens: two-tier hedges, bromeliad/fern beds, urn planters, flowerbed collar and Ficus trees."""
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
    make_pbr_material,
    mesh_tri_count,
    reset_scene,
    save_side_by_side,
    setup_cycles,
    setup_miami_sky,
    write_sheet,
)
from foliage_parts import (
    make_botanical_mat,
    make_textured_hedge_core_mat,
    _add_blossom_star,
    build_mulch_ring,
    build_fountain_flowerbed_foliage,
)
from garden_pots import (
    add_bromeliad_rosette,
    build_two_tier_hedge,
    build_urn_planter,
    build_tropical_broadleaf_tree,
)


def import_gltf_joined(gltf_path: str, name: str, target_h: float) -> bpy.types.Object:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=gltf_path)
    added = [o for o in bpy.data.objects if o not in before]
    meshes = []
    for o in added:
        if o.type == "MESH":
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
            bpy.context.view_layer.update()
            meshes.append(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    verts = [v.co for v in obj.data.vertices]
    min_z, max_z = min(v.z for v in verts), max(v.z for v in verts)
    cx = 0.5 * (min(v.x for v in verts) + max(v.x for v in verts))
    cy = 0.5 * (min(v.y for v in verts) + max(v.y for v in verts))
    sc = target_h / max(1e-4, max_z - min_z)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()
    return obj


def build_bromeliad_cluster_bed(name: str, mulch_mat: bpy.types.Material, mats: list[bpy.types.Material]) -> bpy.types.Object:
    """Dense 3.2m x 1.6m tropical garden bed: dark pine mulch mound + 7 vivid bromeliad rosettes + crimson/white SunPatiens."""
    rng = random.Random(73)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    # Organic rounded mounded mulch bed.
    res = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0, matrix=Matrix.Translation((0.0, 0.0, 0.02)) @ Matrix.Diagonal((1.65, 0.85, 0.14, 1.0)))
    for v in res["verts"]:
        if v.co.z < 0.0:
            v.co.z = -0.02
    for f in bm.faces:
        f.material_index = 0
        f.smooth = True
        for lp in f.loops:
            lp[uv_layer].uv = (lp.vert.co.x * 1.4, lp.vert.co.y * 1.4)

    # 7 lush South Florida tropical bromeliad rosettes (red-orange & crimson-pink bracts).
    for bx, by, br in ((-1.15, 0.15, 0.44), (-0.55, -0.12, 0.48), (0.05, 0.18, 0.52), (0.62, -0.10, 0.46), (1.18, 0.12, 0.42), (-0.25, -0.38, 0.36), (0.45, 0.35, 0.38)):
        add_bromeliad_rosette(bm, Vector((bx, by, 0.11)), radius=br, mat_leaf=2, mat_bract=3 if rng.random() < 0.55 else 4, rng=rng)

    # Front ribbon of 180 crimson, magenta & white SunPatiens blossoms.
    for k in range(180):
        x = rng.uniform(-1.42, 1.42)
        y = rng.uniform(-0.62, -0.18)
        _add_blossom_star(bm, Vector((x, y, 0.14 + rng.uniform(0.0, 0.08))), rng.uniform(0.04, 0.062), 3 if k % 3 == 0 else (4 if k % 3 == 1 else 5), rng)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mulch_mat)
    for m in mats[1:]:
        obj.data.materials.append(m)
    return obj


def _cap_tex(mat: bpy.types.Material, max_dim: int = 512) -> bpy.types.Material:
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > max_dim:
            node.image.scale(max_dim, max_dim)
            node.image.pack()
    return mat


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

    reset_scene()
    scene = setup_cycles(samples=64, width=960, height=720)
    hdri = os.path.join(args.assets, "hdri", "kloofendal_43d_clear_puresky_2k.exr")
    setup_miami_sky(hdri, sun_elev_deg=sun_elev, sun_azim_deg=sun_azim, sun_energy=5.4, hdri_strength=1.25)

    garden_mats = [
        make_textured_hedge_core_mat(args.assets, "BoxwoodCoreTextured"),
        make_botanical_mat("BoxwoodLeafDark", (0.048, 0.118, 0.022), rough=0.55, subsurf=0.16, spec=0.22),
        make_botanical_mat("BoxwoodLeafSun", (0.105, 0.215, 0.034), rough=0.50, subsurf=0.22, spec=0.24),
        make_botanical_mat("SunPatiensCrimson", (0.34, 0.012, 0.055), rough=0.48, subsurf=0.24, spec=0.20),
        make_botanical_mat("SunPatiensMagenta", (0.48, 0.018, 0.125), rough=0.46, subsurf=0.24, spec=0.22),
        make_botanical_mat("SunPatiensWhite", (0.88, 0.86, 0.80), rough=0.52, subsurf=0.22, spec=0.20),
    ]
    mulch_mat = _cap_tex(make_pbr_material("DoralPineMulch", os.path.join(args.assets, "textures", "aerial_wood_snips"), uv_scale=(3.5, 3.5), tint=(0.35, 0.20, 0.14), rough_bias=0.14, normal_strength=1.2), 1024)
    stone_mat = _cap_tex(make_pbr_material("DoralUrnLimestone", os.path.join(args.assets, "textures", "large_sandstone_blocks_01"), uv_scale=(0.8, 0.8), tint=(1.10, 1.05, 0.96), rough_bias=0.06, normal_strength=0.75), 512)
    bark_mat = _cap_tex(make_pbr_material("DoralFicusBark", os.path.join(args.assets, "textures", "bark_platanus"), uv_scale=(1.2, 2.0), tint=(0.55, 0.50, 0.44), rough_bias=0.10, normal_strength=0.9), 512)

    # 1. Roundabout Fountain Flowerbed Collar (inner_r=4.45m, outer_r=6.15m) near/mid/far.
    fb_dir = os.path.join(args.out, "doral-fountain-flowerbed")
    os.makedirs(fb_dir, exist_ok=True)
    mulch = build_mulch_ring("fountain_mulch_collar", 4.45, 6.15, 0.14, mulch_mat, segs=56)
    fb_near = build_fountain_flowerbed_foliage("fountain_flowerbed_near", garden_mats, leaf_density=0.52)
    export_glb([mulch, fb_near], os.path.join(fb_dir, "doral-fountain-flowerbed-near.glb"))
    fb_mid = build_fountain_flowerbed_foliage("fountain_flowerbed_mid", garden_mats, leaf_density=0.18)
    export_glb([mulch, fb_mid], os.path.join(fb_dir, "doral-fountain-flowerbed-mid.glb"))
    bpy.data.objects.remove(fb_mid, do_unlink=True)
    fb_far = build_fountain_flowerbed_foliage("fountain_flowerbed_far", garden_mats, leaf_density=0.05)
    export_glb([mulch, fb_far], os.path.join(fb_dir, "doral-fountain-flowerbed-far.glb"))
    bpy.data.objects.remove(fb_far, do_unlink=True)

    # 2. Two-Height Entrance Hedge + Conical Topiary.
    h_dir = os.path.join(args.out, "doral-hedge")
    os.makedirs(h_dir, exist_ok=True)
    h_near = build_two_tier_hedge("doral_hedge_two_tier_near", garden_mats, density=1.0)
    h_t = mesh_tri_count([h_near])
    h_b = export_glb([h_near], os.path.join(h_dir, "doral-hedge-near.glb"))
    h_mid = build_two_tier_hedge("doral_hedge_two_tier_mid", garden_mats, density=0.35)
    export_glb([h_mid], os.path.join(h_dir, "doral-hedge-mid.glb"))
    bpy.data.objects.remove(h_mid, do_unlink=True)
    h_far = build_two_tier_hedge("doral_hedge_two_tier_far", garden_mats, density=0.0)
    export_glb([h_far], os.path.join(h_dir, "doral-hedge-far.glb"))
    bpy.data.objects.remove(h_far, do_unlink=True)
    write_sheet(h_dir, "doral-hedge", {"footprint_m": "4.4m two-height hedge (0.56m boxwood + 1.72m Ficus) + 1.55m topiary", "triangles_near": h_t, "size_kb_near": round(h_b / 1024, 1), "sources": "3D layered boxwood & Ficus leaf geometry"})

    # 3. Dense Tropical Bromeliad + Fern + SunPatiens Garden Bed.
    tb_dir = os.path.join(args.out, "doral-tropical-bed")
    os.makedirs(tb_dir, exist_ok=True)
    bed = build_bromeliad_cluster_bed("doral_bromeliad_bed", mulch_mat, garden_mats)
    fern = import_gltf_joined(os.path.join(args.assets, "models", "fern_02", "fern_02_1k.gltf"), "bed_fern", target_h=0.72)
    fern.location = Vector((-0.85, 0.35, 0.08))
    anth = import_gltf_joined(os.path.join(args.assets, "models", "anthurium_botany_01", "anthurium_botany_01_1k.gltf"), "bed_anth", target_h=0.68)
    anth.location = Vector((0.85, 0.32, 0.08))
    bpy.ops.object.select_all(action="DESELECT")
    for o in (bed, fern, anth):
        o.select_set(True)
    bpy.context.view_layer.objects.active = bed
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    tb_t = mesh_tri_count([bed, fern, anth])
    tb_b = export_glb([bed, fern, anth], os.path.join(tb_dir, "doral-tropical-bed-near.glb"))
    export_glb([bed], os.path.join(tb_dir, "doral-tropical-bed-mid.glb"))
    write_sheet(tb_dir, "doral-tropical-bed", {"footprint_m": "3.3x1.7m dense tropical bed: bromeliads, ferns, anthurium, SunPatiens & pine mulch", "triangles_near": tb_t, "size_kb_near": round(tb_b / 1024, 1), "sources": "Poly Haven fern_02, anthurium_botany_01, aerial_wood_snips + 3D bromeliads"})

    # 4. Classical Fluted Limestone Urn Planter (for porte-cochere columns & entrance steps).
    urn_dir = os.path.join(args.out, "doral-urn-planter")
    os.makedirs(urn_dir, exist_ok=True)
    urn = build_urn_planter("doral_urn_planter_near", stone_mat, garden_mats)
    u_t = mesh_tri_count([urn])
    u_b = export_glb([urn], os.path.join(urn_dir, "doral-urn-planter-near.glb"))
    write_sheet(urn_dir, "doral-urn-planter", {"footprint_m": "0.68x0.68x1.65m classical limestone urn planter with bromeliads & flowers", "triangles_near": u_t, "size_kb_near": round(u_b / 1024, 1), "sources": "Poly Haven large_sandstone_blocks_01 + 3D turned urn & tropical plants"})

    # 5. Tropical Broadleaf Ficus/Live Oak Backdrop Tree (seen behind Royal Palms in the photo).
    tr_dir = os.path.join(args.out, "doral-broadleaf-tree")
    os.makedirs(tr_dir, exist_ok=True)
    ficus = build_tropical_broadleaf_tree("doral_ficus_tree_near", bark_mat, [garden_mats[1], garden_mats[2]], seed=51)
    f_t = mesh_tri_count([ficus])
    f_b = export_glb([ficus], os.path.join(tr_dir, "doral-broadleaf-tree-near.glb"))
    write_sheet(tr_dir, "doral-broadleaf-tree", {"footprint_m": "7.5m wide x 8.5m tall lush dark tropical Ficus backdrop tree", "triangles_near": f_t, "size_kb_near": round(f_b / 1024, 1), "sources": "Poly Haven bark_platanus + 2,600 broad glossy tropical leaves"})
    print(f"EXPORTED dense garden: two-tier hedge={h_t} ({h_b/1024:.0f}KB), tropical-bed={tb_t} ({tb_b/1024:.0f}KB), urn={u_t} ({u_b/1024:.0f}KB), ficus={f_t} ({f_b/1024:.0f}KB)", flush=True)

    # Showcase Cycles render.
    h_near.location = Vector((-1.2, 7.6, 0.0))
    bed.location = Vector((-3.5, 6.4, 0.0))
    fern.location = Vector((-3.5, 6.4, 0.0))
    anth.location = Vector((-3.5, 6.4, 0.0))
    urn.location = Vector((2.6, 6.2, 0.0))
    ficus.location = Vector((-5.5, 11.5, 0.0))

    if args.blend_out:
        os.makedirs(os.path.dirname(args.blend_out), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=args.blend_out)

    add_camera("GardenShowcaseCam", loc=(0.0, -8.8, 1.85), target=(-0.5, 5.5, 1.15), lens_mm=34.0)
    render_out = os.path.join(fb_dir, "cycles-render.png")
    scene.render.filepath = render_out
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
