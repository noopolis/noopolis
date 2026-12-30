"""Build Phase 2 Doral nature: stone-arch lagoon bridge, golf fairway/bunkers/cart path, reflective lake and asphalt road/lamps."""
import argparse
import glob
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


from course_geometry import build_lagoon_bridge, build_golf_fairway_bunker, build_street_furniture_kit


def _cap_images(mat: bpy.types.Material, max_dim: int = 1024) -> bpy.types.Material:
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > max_dim:
            node.image.scale(max_dim, max_dim)
            node.image.pack()
    return mat


def _make_simple_mat(name: str, col: tuple[float, float, float], rough: float = 0.65, metal: float = 0.0, emit: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (col[0], col[1], col[2], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit > 0.0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (col[0], col[1], col[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    return mat


def _make_water_mat(name: str) -> bpy.types.Material:
    """Deep South Florida teal-emerald lagoon water with wind ripples, real reflection and sun glitter."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.015, 0.062, 0.075, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.035
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = 1.333
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.65
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    # Two-scale wind ripples (broad swell + fine capillary sun-glitter chop).
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 1.8
    n1.inputs["Detail"].default_value = 6.0
    n1.inputs["Roughness"].default_value = 0.55
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])

    n2 = nt.nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value = 9.5
    n2.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], n2.inputs["Vector"])

    mix_n = nt.nodes.new("ShaderNodeMath")
    mix_n.operation = "MULTIPLY_ADD"
    mix_n.inputs[1].default_value = 0.45
    nt.links.new(n2.outputs["Fac"], mix_n.inputs[0])
    nt.links.new(n1.outputs["Fac"], mix_n.inputs[2])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.04
    nt.links.new(mix_n.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat




def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--spec", default="")
    parser.add_argument("--bridge-photo", default="")
    parser.add_argument("--course-photo", default="")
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
    hdri_day = os.path.join(args.assets, "hdri", "kloofendal_43d_clear_puresky_2k.exr")
    setup_miami_sky(hdri_day, sun_elev_deg=sun_elev, sun_azim_deg=sun_azim, sun_energy=5.8, hdri_strength=1.20)

    mats = {
        "asphalt": _cap_images(make_pbr_material("DoralAsphalt", os.path.join(args.assets, "textures", "asphalt_04"), uv_scale=(1.2, 1.2), tint=(0.72, 0.72, 0.74), rough_bias=0.06, normal_strength=1.1)),
        "coral": _cap_images(make_pbr_material("DoralCoralStone", os.path.join(args.assets, "textures", "coral_stone_wall"), uv_scale=(0.8, 0.8), tint=(0.94, 0.90, 0.82), rough_bias=0.12, normal_strength=1.25)),
        "limestone": _cap_images(make_pbr_material("DoralBridgeLimestone", os.path.join(args.assets, "textures", "large_sandstone_blocks_01"), uv_scale=(0.7, 0.7), tint=(1.10, 1.06, 0.97), rough_bias=0.06, normal_strength=0.8)),
        "fairway": _cap_images(make_pbr_material("DoralFairway", os.path.join(args.assets, "textures", "Grass004"), uv_scale=(2.2, 2.2), tint=(0.56, 0.82, 0.28), rough_bias=0.08, normal_strength=0.95)),
        "sand": _cap_images(make_pbr_material("DoralBunkerSand", os.path.join(args.assets, "textures", "aerial_sand"), uv_scale=(1.4, 1.4), tint=(1.15, 1.12, 1.02), rough_bias=0.12, normal_strength=1.15)),
        "cart_path": _cap_images(make_pbr_material("DoralCartPath", os.path.join(args.assets, "textures", "concrete_floor_worn_001"), uv_scale=(1.2, 1.2), tint=(1.02, 1.00, 0.96), rough_bias=0.08, normal_strength=0.9)),
        "water": _make_water_mat("DoralLagoonWater"),
        "bronze": _make_simple_mat("DoralBronze", (0.08, 0.075, 0.065), rough=0.38, metal=0.85),
        "paint": _make_simple_mat("RoadWhitePaint", (0.88, 0.86, 0.80), rough=0.72),
        "lamp_glass": _make_simple_mat("WarmLampGlass", (1.0, 0.86, 0.52), rough=0.18, emit=4.5),
        "sign_green": _make_simple_mat("MiamiSignGreen", (0.04, 0.28, 0.14), rough=0.36, metal=0.15),
    }

    # 1. Stone-Arch Lagoon Bridge (near/mid/far).
    br_dir = os.path.join(args.out, "lagoon-bridge")
    os.makedirs(br_dir, exist_ok=True)
    br_near = build_lagoon_bridge("lagoon_bridge_near", mats, "near")
    br_near_t = mesh_tri_count([br_near])
    br_near_b = export_glb([br_near], os.path.join(br_dir, "lagoon-bridge-near.glb"))
    br_mid = build_lagoon_bridge("lagoon_bridge_mid", mats, "mid")
    br_mid_t = mesh_tri_count([br_mid])
    br_mid_b = export_glb([br_mid], os.path.join(br_dir, "lagoon-bridge-mid.glb"))
    bpy.data.objects.remove(br_mid, do_unlink=True)
    br_far = build_lagoon_bridge("lagoon_bridge_far", mats, "far")
    br_far_t = mesh_tri_count([br_far])
    br_far_b = export_glb([br_far], os.path.join(br_dir, "lagoon-bridge-far.glb"))
    bpy.data.objects.remove(br_far, do_unlink=True)
    write_sheet(br_dir, "lagoon-bridge", {
        "footprint_m": "22.0m x 10.2m coral-stone segmental arch bridge with turned balusters, piers, bronze lamps and weathered asphalt",
        "triangles_near": br_near_t, "triangles_mid": br_mid_t, "triangles_far": br_far_t,
        "size_kb_near": round(br_near_b / 1024, 1), "size_kb_mid": round(br_mid_b / 1024, 1), "size_kb_far": round(br_far_b / 1024, 1),
        "sources": "Poly Haven coral_stone_wall, asphalt_04, large_sandstone_blocks_01 (CC0)",
    })
    print(f"EXPORTED lagoon-bridge: near={br_near_t} ({br_near_b/1024:.0f}KB) mid={br_mid_t} far={br_far_t}", flush=True)

    # 2. Blue Monster Golf Fairway + Sand Bunker + Cart Path + Flagstick.
    gf_dir = os.path.join(args.out, "doral-golf-course")
    os.makedirs(gf_dir, exist_ok=True)
    gf_near = build_golf_fairway_bunker("doral_golf_near", mats, "near")
    gf_near_t = mesh_tri_count([gf_near])
    gf_near_b = export_glb([gf_near], os.path.join(gf_dir, "doral-golf-course-near.glb"))
    gf_mid = build_golf_fairway_bunker("doral_golf_mid", mats, "mid")
    gf_mid_t = mesh_tri_count([gf_mid])
    gf_mid_b = export_glb([gf_mid], os.path.join(gf_dir, "doral-golf-course-mid.glb"))
    bpy.data.objects.remove(gf_mid, do_unlink=True)
    gf_far = build_golf_fairway_bunker("doral_golf_far", mats, "far")
    gf_far_t = mesh_tri_count([gf_far])
    gf_far_b = export_glb([gf_far], os.path.join(gf_dir, "doral-golf-course-far.glb"))
    bpy.data.objects.remove(gf_far, do_unlink=True)
    write_sheet(gf_dir, "doral-golf-course", {
        "footprint_m": "38x38m undulating fairway with sculpted kidney sand bunker, curled grass lip, concrete cart path & flagstick",
        "triangles_near": gf_near_t, "triangles_mid": gf_mid_t, "triangles_far": gf_far_t,
        "size_kb_near": round(gf_near_b / 1024, 1), "size_kb_mid": round(gf_mid_b / 1024, 1), "size_kb_far": round(gf_far_b / 1024, 1),
        "sources": "ambientCG Grass004, Poly Haven aerial_sand & concrete_floor_worn_001 (CC0)",
    })
    print(f"EXPORTED doral-golf-course: near={gf_near_t} ({gf_near_b/1024:.0f}KB) mid={gf_mid_t} far={gf_far_t}", flush=True)

    # 3. Reflective Lagoon Water Surface + Street Furniture Kit (lamp, fence, sign).
    lk_dir = os.path.join(args.out, "doral-lake-water")
    os.makedirs(lk_dir, exist_ok=True)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=40, y_subdivisions=40, size=60.0, location=(0.0, 0.0, -1.25))
    water = bpy.context.active_object
    water.name = "doral_lagoon_water"
    water.data.materials.append(mats["water"])
    lk_t = mesh_tri_count([water])
    lk_b = export_glb([water], os.path.join(lk_dir, "doral-lake-water-near.glb"))
    write_sheet(lk_dir, "doral-lake-water", {
        "footprint_m": "60x60m reflective Florida lagoon water with two-scale wind ripple & sun glitter shader",
        "triangles_near": lk_t, "size_kb_near": round(lk_b / 1024, 1),
        "sources": "Principled water shader (IOR 1.333, two-scale wind normal ripples)",
    })

    sf_dir = os.path.join(args.out, "doral-street-kit")
    os.makedirs(sf_dir, exist_ok=True)
    sf_near = build_street_furniture_kit("doral_street_kit_near", mats)
    sf_t = mesh_tri_count([sf_near])
    sf_b = export_glb([sf_near], os.path.join(sf_dir, "doral-street-kit-near.glb"))
    write_sheet(sf_dir, "doral-street-kit", {
        "contents": "Bronze resort coach street lamp (3.9m), wrought-iron perimeter fence (3m), Miami-Dade green street sign",
        "triangles_near": sf_t, "size_kb_near": round(sf_b / 1024, 1),
        "sources": "Procedural turned bronze & wrought iron geometry",
    })
    print(f"EXPORTED doral-lake-water ({lk_t} tris, {lk_b/1024:.0f}KB) + doral-street-kit ({sf_t} tris, {sf_b/1024:.0f}KB)", flush=True)

    # Render Cycles proof #1: Stone-Arch Bridge over Reflective Sun-Glitter Lagoon.
    gf_near.location = Vector((0.0, 34.0, -0.3))
    sf_near.location = Vector((-14.0, -7.0, 0.0))
    # Grass shoreline banks flanking the bridge ends.
    for sx in (-16.5, 16.5):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, 0.0, -0.85))
        bank = bpy.context.active_object
        bank.scale = (14.0, 26.0, 1.4)
        bank.data.materials.append(mats["fairway"])

    if args.blend_out:
        os.makedirs(os.path.dirname(args.blend_out), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=args.blend_out)

    add_camera("BridgeCam", loc=(-3.5, -18.5, 8.2), target=(0.5, 0.0, -0.2), lens_mm=30.0)
    br_render = os.path.join(br_dir, "cycles-render.png")
    scene.render.filepath = br_render
    bpy.ops.render.render(write_still=True)
    if args.bridge_photo and os.path.exists(args.bridge_photo):
        save_side_by_side(args.bridge_photo, br_render, os.path.join(br_dir, "compare-640.png"), crop_width=640)

    # Render Cycles proof #2: Blue Monster Golf Course Fairway, Sculpted Bunker & Lake.
    add_camera("CourseCam", loc=(12.0, 15.0, 3.2), target=(-4.5, 36.0, 0.2), lens_mm=34.0)
    gf_render = os.path.join(gf_dir, "cycles-render.png")
    scene.render.filepath = gf_render
    bpy.ops.render.render(write_still=True)
    if args.course_photo and os.path.exists(args.course_photo):
        save_side_by_side(args.course_photo, gf_render, os.path.join(gf_dir, "compare-640.png"), crop_width=640)

    # Render Cycles proof #3: Evening Dusk Light with Warm Illuminated Bridge & Street Lamps.
    hdri_dusk = os.path.join(args.assets, "hdri", "qwantani_dusk_1_puresky_2k.exr")
    setup_miami_sky(hdri_dusk, sun_elev_deg=4.5, sun_azim_deg=248.0, sun_energy=1.1, hdri_strength=0.75)
    for lx in (-10.6, 10.6):
        for ly in (-4.88, 4.88):
            pl = bpy.data.lights.new("CoachGlow", type="POINT")
            pl.energy = 180.0
            pl.color = (1.0, 0.78, 0.42)
            pl.shadow_soft_size = 0.22
            po = bpy.data.objects.new("CoachGlow", pl)
            po.location = (lx, ly, 2.05)
            scene.collection.objects.link(po)
    add_camera("EveningBridgeCam", loc=(-3.5, -18.5, 6.2), target=(0.5, 0.0, 0.2), lens_mm=30.0)
    ev_render = os.path.join(br_dir, "cycles-evening.png")
    scene.render.filepath = ev_render
    bpy.ops.render.render(write_still=True)
    print("WROTE EVENING:", ev_render, flush=True)


if __name__ == "__main__":
    main()
