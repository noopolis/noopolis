"""Assemble the Trump National Doral Main Entrance scene and render Cycles Metal GPU proofs.

Imports READY .glb parts from the parts folder when available, with clean
Context_StandIn placeholders for parts still in flight.

Run headless:
  blender --background --python packages/builder/blender/doral/render_entrance_scene.py
"""
from __future__ import annotations

import json
import math
import os
import sys
import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import PBR_ROOT, build_doral_materials, make_cloth_color, make_metal, make_scanned_material
from classical_parts import TAU, _box_bm, _lathe_bm, _link

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
BLEND_IN = os.path.join(SOURCE_DIR, "doral-entrance-venue.blend")
SPEC_JSON = os.environ.get("DORAL_PARTS", "") + "/entrance-spec.json"
PARTS_DIR = os.environ.get("DORAL_PARTS", "")
RENDERS_DIR = os.path.join(SOURCE_DIR, "renders")


def _configure_cycles_metal(scene: bpy.types.Scene, samples: int = 96, width: int = 1280, height: int = 800) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8

    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    # Film-like AgX tone mapping (no washed highlights or flat toy contrast)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.05
    scene.view_settings.gamma = 1.0


def _setup_miami_sky_and_sun(scene: bpy.types.Scene, spec: dict) -> None:
    """Set up true 2026-12-14 10:15 AM EST Miami sun + Poly Haven clear/partly-cloudy HDR sky."""
    world = bpy.data.worlds.new("Miami_Dec14_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.25
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Use clear bright blue Miami sky HDRI boosted slightly in blue saturation
    hdr_path = os.path.join(PBR_ROOT, "kloofendal_48d_partly_cloudy_puresky_2k.hdr")
    if os.path.exists(hdr_path):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdr_path, check_existing=True)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(-58.0))
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        hsv = nt.nodes.new("ShaderNodeHueSaturation")
        hsv.inputs["Saturation"].default_value = 1.38
        hsv.inputs["Value"].default_value = 1.15
        nt.links.new(env.outputs["Color"], hsv.inputs["Color"])
        nt.links.new(hsv.outputs["Color"], bg.inputs["Color"])
    else:
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "NISHITA"
        sky.sun_elevation = math.radians(spec["sun"]["elevationDeg"])
        sky.sun_rotation = math.radians(spec["sun"]["azimuthDegCWFromNorth"])
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])

    # Exact physical sun directional light for 2026-12-14 10:15 EST Miami (crisp sunlit warm-white front facade.)
    sun_dir = Vector(spec["sun"]["dirToSunBlender"]).normalized()
    quat = Vector((0, 0, 1)).rotation_difference(sun_dir)
    sdata = bpy.data.lights.new("Miami_Sun_Dec14_1015", type="SUN")
    sdata.energy = 6.6
    sdata.color = (1.0, 0.94, 0.85)
    sdata.angle = math.radians(0.54)
    sobj = bpy.data.objects.new("Miami_Sun_Dec14_1015", sdata)
    sobj.rotation_mode = "QUATERNION"
    sobj.rotation_quaternion = quat
    scene.collection.objects.link(sobj)


def _find_part_glb(part_name: str) -> str | None:
    d = os.path.join(PARTS_DIR, part_name)
    if not os.path.isdir(d):
        return None
    for cand in (f"{part_name}-near.glb", "near.glb", f"{part_name}.glb"):
        p = os.path.join(d, cand)
        if os.path.exists(p) and os.path.getsize(p) > 2048:
            return p
    glbs = sorted(f for f in os.listdir(d) if f.endswith(".glb") and "far" not in f and "mid" not in f)
    if glbs:
        p = os.path.join(d, glbs[0])
        if os.path.getsize(p) > 2048:
            return p
    return None


def _import_glb_at(
    col: bpy.types.Collection,
    glb_path: str,
    location: tuple[float, float, float],
    yaw_rad: float,
    scale: float = 1.0,
    label: str = "Part",
) -> bpy.types.Object | None:
    before = set(bpy.data.objects)
    try:
        bpy.ops.import_scene.gltf(filepath=glb_path)
    except Exception as e:
        print(f"WARN failed importing {glb_path}: {e}")
        return None
    added = [o for o in bpy.data.objects if o not in before]
    if not added:
        return None
    root = bpy.data.objects.new(label, None)
    col.objects.link(root)
    for o in added:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        col.objects.link(o)
        if o.parent is None:
            o.parent = root
    root.location = location
    root.rotation_euler = (0.0, 0.0, yaw_rad)
    root.scale = (scale, scale, scale)
    print(f"MOUNTED {label} from {os.path.basename(glb_path)} at {location}")
    return root


def _gltf_pos_to_blender(pos: list[float]) -> tuple[float, float, float]:
    # glTF: (+X East, +Y Up, +Z South) -> Blender: (+X East, +Y North=-Z, +Z Up=+Y)
    return (pos[0], -pos[2], pos[1])


def _build_standin_context(col: bpy.types.Collection, spec: dict, mats: dict[str, bpy.types.Material]) -> None:
    """Mount READY g20-parts from models & nature agents, using clean textured stand-ins only where missing."""
    # 1. Ground lawn, horizon & motor court paving (prefer real nature agent GLBs.)
    lawn_glb = _find_part_glb("doral-lawn")
    paving_glb = _find_part_glb("entrance-paving")
    horizon_glb = _find_part_glb("miami-sky")
    flower_glb = _find_part_glb("doral-fountain-flowerbed")

    # Textured rich Florida Bermuda grass ground plane outside the motor court + stone approach drive east of roundabout
    grass_mat = make_scanned_material(
        "Context_Bermuda_Lawn", "pavement_02",
        scale=0.32, tint=(0.14, 0.28, 0.08), tint_mix=0.72,
        rough_scale=0.9, rough_bias=0.14, normal_strength=0.45, macro_var=0.12, ao_strength=0.35,
    )
    water_mat = bpy.data.materials.new("Context_Fountain_Water")
    water_mat.use_nodes = True
    wbsdf = water_mat.node_tree.nodes["Principled BSDF"]
    wbsdf.inputs["Base Color"].default_value = (0.08, 0.32, 0.38, 1.0)
    wbsdf.inputs["Roughness"].default_value = 0.03
    wbsdf.inputs["IOR"].default_value = 1.333
    if "Transmission Weight" in wbsdf.inputs:
        wbsdf.inputs["Transmission Weight"].default_value = 0.72

    bm_g = bmesh.new()
    _box_bm(bm_g, 520.0, 520.0, 0.2, (-20, 0, -0.20), mat_idx=0)
    # Do NOT overlay pale flagstones over nature's entrance-paving! Let nature's brick drive run right up to the camera.
    mesh_g = bpy.data.meshes.new("Context_Ground_Base")
    bm_g.to_mesh(mesh_g)
    bm_g.free()
    mesh_g.materials.append(grass_mat)
    _link(bpy.data.objects.new("Context_Ground_Base", mesh_g), col)

    # Lower doral-lawn slightly (-0.04m) so stone motor-court pavers sit 100% cleanly above grass with no bleed.
    if lawn_glb:
        _import_glb_at(col, lawn_glb, (0.0, 0.0, -0.045), 0.0, 1.0, "Part_DoralLawn")
    if horizon_glb:
        _import_glb_at(col, horizon_glb, (0.0, 0.0, 0.0), 0.0, 1.0, "Part_MiamiHorizon")

    if paving_glb:
        _import_glb_at(col, paving_glb, (0.0, 0.0, 0.015), 0.0, 1.0, "Part_EntrancePaving")
    else:
        bm_p = bmesh.new()
        sides = 48
        verts = [bm_p.verts.new((27.5 * math.cos(i * TAU / sides), 25.5 * math.sin(i * TAU / sides), 0.01)) for i in range(sides)]
        f = bm_p.faces.new(verts)
        f.material_index = 0
        bmesh.ops.triangulate(bm_p, faces=[f])
        m_pad = Matrix.Translation((-22.0, -3.5, 0.008)) @ Matrix.Rotation(0.545, 4, "Z") @ Matrix.Diagonal((26.0, 34.0, 0.02, 1.0))
        ret = bmesh.ops.create_cube(bm_p, size=1.0, matrix=m_pad)
        for v in ret["verts"]:
            for ff in v.link_faces:
                ff.material_index = 1
        _lathe_bm(bm_p, [(27.4, 0.0), (27.4, 0.14), (27.85, 0.14), (27.85, 0.0)], sides=48, mat_idx=2)
        mesh_p = bpy.data.meshes.new("Context_MotorCourt_Paving")
        bm_p.to_mesh(mesh_p)
        bm_p.free()
        for _m in [mats["paving"], mats["porch_stone"], mats["trim"]]:
            mesh_p.materials.append(_m)
        _link(bpy.data.objects.new("Context_MotorCourt_Paving", mesh_p), col)

    if flower_glb:
        _import_glb_at(col, flower_glb, (0.0, 0.0, 0.01), 0.0, 1.0, "Part_FountainFlowerbed")

    # 2. Lion Fountain: use real models/lion-fountain .glb if ready, else sculpted classical stone stand-in
    lf_glb = _find_part_glb("lion-fountain")
    if lf_glb:
        _import_glb_at(col, lf_glb, (0.0, 0.0, 0.0), 0.0, 1.0, "Part_LionFountain")
    else:
        bm_f = bmesh.new()
        if not flower_glb:
            _lathe_bm(bm_f, [(6.1, 0.0), (6.0, 0.32), (5.5, 0.38), (4.4, 0.38)], sides=32, mat_idx=1)
            _lathe_bm(bm_f, [(5.5, 0.36), (5.1, 0.50), (4.5, 0.44)], sides=32, mat_idx=2)
        _lathe_bm(bm_f, [(4.45, 0.0), (4.55, 0.18), (4.40, 0.88), (4.62, 0.98), (4.55, 1.08), (4.10, 1.08), (4.05, 0.45)], sides=16, mat_idx=0)
        wv = [bm_f.verts.new((4.08 * math.cos(i * TAU / 24), 4.08 * math.sin(i * TAU / 24), 0.92)) for i in range(24)]
        wf = bm_f.faces.new(wv)
        wf.material_index = 3
        _lathe_bm(bm_f, [
            (1.15, 0.45), (0.85, 1.35), (0.68, 2.05), (1.95, 2.38), (2.25, 2.60),
            (1.90, 2.66), (0.72, 2.50), (0.58, 3.85), (1.35, 4.18), (1.58, 4.38),
            (1.30, 4.44), (0.52, 4.30), (0.42, 5.25), (0.18, 5.55),
        ], sides=20, mat_idx=0)
        for i in range(6):
            a = i * TAU / 6.0
            lx, ly = 3.1 * math.cos(a), 3.1 * math.sin(a)
            m_pl = Matrix.Translation((lx, ly, 1.20)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Diagonal((0.72, 0.82, 0.65, 1.0))
            bmesh.ops.create_cube(bm_f, size=1.0, matrix=m_pl)
            m_ln = Matrix.Translation((lx, ly, 1.85)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Diagonal((0.48, 0.72, 0.62, 1.0))
            ret = bmesh.ops.create_icosphere(bm_f, subdivisions=2, radius=0.6, matrix=m_ln)
            for v in ret["verts"]:
                for ff in v.link_faces:
                    ff.smooth = True
        mesh_f = bpy.data.meshes.new("StandIn_LionFountain")
        bm_f.to_mesh(mesh_f)
        bm_f.free()
        for _m in [mats["travertine"], mats["foliage_dark"], mats["flower_red"], water_mat]:
            mesh_f.materials.append(_m)
        _link(bpy.data.objects.new("StandIn_LionFountain", mesh_f), col)

    # 3. Vehicles: mount READY parts from g20-parts/ (police motorcycles pulled 2.5m inside the 15.2m outer curb.)
    placements = spec["placementsGltfMeters"]
    car_black = make_metal("StandIn_Car_Black", (0.018, 0.020, 0.024), metallic=0.35, roughness=0.08)
    for key, part_folder, dims, pos_override in [
        ("the-beast", "the-beast", (5.5, 2.05, 1.68), None),
        ("suburban-1", "suburban-escort", (5.7, 2.06, 1.92), None),
        ("suburban-2", "suburban-escort", (5.7, 2.06, 1.92), None),
        ("police-moto-1", "police-motorcycle", (2.3, 0.9, 1.45), (11.6, -4.4, 0.02)),
        ("police-moto-2", "police-motorcycle", (2.3, 0.9, 1.45), (10.6, 0.8, 0.02)),
    ]:
        p = placements[key]
        loc = pos_override if pos_override else _gltf_pos_to_blender(p["pos"])
        yaw = p["yawRad"]
        glb = _find_part_glb(part_folder)
        if glb:
            _import_glb_at(col, glb, loc, yaw, 1.0, f"Part_{key}")
        elif "moto" not in key:
            bm_c = bmesh.new()
            L, W, H = dims
            _box_bm(bm_c, W, L, H * 0.45, (0, 0, H * 0.35), bevel=0.14)
            _box_bm(bm_c, W * 0.86, L * 0.56, H * 0.38, (0, -L * 0.04, H * 0.74), bevel=0.12)
            mc = bpy.data.meshes.new(f"StandIn_{key}")
            bm_c.to_mesh(mc)
            bm_c.free()
            mc.materials.append(car_black)
            co = bpy.data.objects.new(f"StandIn_{key}", mc)
            co.location = loc
            co.rotation_euler = (0.0, 0.0, yaw)
            _link(co, col)

    # 4. Rich resort life & summit dressing: palms close to walls, wall ferns, hedges, cones, barricades & G20 arrival sign.
    palm_glbs = [p for p in (_find_part_glb("royal-palm-a"), _find_part_glb("royal-palm-b"), _find_part_glb("royal-palm-c")) if p]
    date_glb = _find_part_glb("date-palm")
    hedge_glb = _find_part_glb("doral-hedge")
    wall_plant_glb = _find_part_glb("doral-wall-plants")
    palm_spots = [
        (15.5, -14.5, 0.2), (18.0, 13.5, 1.1), (8.5, -21.5, 2.3), (10.0, 21.0, 0.8),
        (-6.0, -25.0, 1.7), (-4.0, 24.5, 2.9), (-16.0, 22.0, 0.4), (24.0, -22.0, 1.9),
        (26.0, 20.5, 2.6), (-18.0, -26.5, 0.9), (-26.0, 34.0, 1.4), (-14.0, 44.0, 2.1),
        (-42.0, 48.0, 0.7), (-5.0, 52.0, 1.8), (12.0, 46.0, 2.5), (-32.0, 16.5, 1.3),
        (-22.0, -23.0, 2.2), (-33.0, 26.5, 0.6), (1.0, 29.0, 1.5),
    ]
    if palm_glbs:
        for i, (px, py, pyaw) in enumerate(palm_spots):
            _import_glb_at(col, palm_glbs[i % len(palm_glbs)], (px, py, 0.0), pyaw, 1.0, f"Part_RoyalPalm_{i}")
    if date_glb:
        for i, (dx, dy, dyaw) in enumerate([(-24.0, 29.0, 0.5), (-35.0, 42.0, 1.8), (-10.0, 36.0, 2.4), (-22.0, -18.5, 1.1)]):
            _import_glb_at(col, date_glb, (dx, dy, 0.0), dyaw, 1.0, f"Part_DatePalm_{i}")
    if wall_plant_glb:
        for i, (wx, wy, wyaw) in enumerate([
            (-20.0, -22.5, 0.55), (-18.0, -26.5, 0.55), (-35.0, 18.0, 1.2),
            (-36.5, 23.5, 1.4), (-37.0, 28.0, 1.5), (-37.5, 33.5, 1.6),
        ]):
            _import_glb_at(col, wall_plant_glb, (wx, wy, 0.0), wyaw, 1.1, f"Part_WallPlants_{i}")
    if hedge_glb:
        for i, (hx, hy, hyaw) in enumerate([
            (-28.0, 46.0, 0.0), (-16.0, 46.0, 0.0), (-4.0, 46.0, 0.0), (8.0, 46.0, 0.0),
            (17.5, -13.0, 0.6), (17.5, 11.5, -0.6), (11.5, -18.0, 0.3), (11.5, 17.5, -0.3),
        ]):
            _import_glb_at(col, hedge_glb, (hx, hy, 0.0), hyaw, 1.15, f"Part_Hedge_{i}")

    # G20 summit arrival lane traffic cones & security barricades along roundabout apron
    cone_mat = make_cloth_color("Summit_Cone_Orange", (0.92, 0.24, 0.04), roughness=0.42)
    bar_mat = make_metal("Summit_Barricade_Steel", (0.72, 0.74, 0.76), metallic=0.88, roughness=0.35)
    bm_d = bmesh.new()
    for cx_c, cy_c in [(15.2, -7.2), (16.5, -7.5), (15.2, 5.5), (16.5, 5.8), (-10.2, -13.0), (-11.0, 12.2)]:
        _box_bm(bm_d, 0.34, 0.34, 0.04, (cx_c, cy_c, 0.04), mat_idx=0)
        _lathe_bm(bm_d, [(0.13, 0.06), (0.04, 0.68), (0.035, 0.70)], sides=10, mat_idx=0, cap_top=True)
        for v in bm_d.verts[-30:]:
            v.co.x += cx_c
            v.co.y += cy_c
    # Steel crowd/security barricades flanking arrival entrance drive
    for bx, by, byaw in [(14.5, -10.0, 0.45), (16.8, -11.2, 0.45), (14.5, 9.2, -0.45), (16.8, 10.4, -0.45)]:
        m_b = Matrix.Translation((bx, by, 0.55)) @ Matrix.Rotation(byaw, 4, "Z")
        for dy in (-1.0, 1.0):
            ret = bmesh.ops.create_cube(bm_d, size=1.0, matrix=m_b @ Matrix.Translation((0, dy, 0)) @ Matrix.Diagonal((0.05, 0.05, 1.05, 1.0)))
            for v in ret["verts"]:
                for ff in v.link_faces: ff.material_index = 1
        for dz in (0.48, -0.35):
            ret = bmesh.ops.create_cube(bm_d, size=1.0, matrix=m_b @ Matrix.Translation((0, 0, dz)) @ Matrix.Diagonal((0.05, 2.05, 0.05, 1.0)))
            for v in ret["verts"]:
                for ff in v.link_faces: ff.material_index = 1
    md = bpy.data.meshes.new("Summit_Arrival_Dressing")
    bm_d.to_mesh(md)
    bm_d.free()
    md.materials.append(cone_mat)
    md.materials.append(bar_mat)
    _link(bpy.data.objects.new("Summit_Arrival_Dressing", md), col)
    if not palm_glbs:
        trunk_mat = make_scanned_material("StandIn_Palm_Trunk", "white_plaster_02", scale=0.4, tint=(0.68, 0.66, 0.62), tint_mix=0.4)
        crown_mat = make_cloth_color("StandIn_Palm_Crown", (0.16, 0.34, 0.11), roughness=0.55)
        for i, (px, py, pyaw) in enumerate(palm_spots):
            h = 12.5 + (i % 3) * 1.6
            bm_t = bmesh.new()
            _lathe_bm(bm_t, [(0.34, 0.0), (0.28, 1.2), (0.26, h * 0.55), (0.22, h * 0.84)], sides=12, mat_idx=0)
            _lathe_bm(bm_t, [(0.23, h * 0.84), (0.21, h)], sides=12, mat_idx=1)
            # Arching palm fronds
            for k in range(14):
                a = k * TAU / 14.0 + pyaw
                tilt = 0.25 + (k % 3) * 0.38
                m_fr = (
                    Matrix.Translation((0, 0, h))
                    @ Matrix.Rotation(a, 4, "Z")
                    @ Matrix.Rotation(tilt, 4, "Y")
                    @ Matrix.Translation((2.2, 0, 0))
                    @ Matrix.Diagonal((4.4, 0.65, 0.08, 1.0))
                )
                ret = bmesh.ops.create_cube(bm_t, size=1.0, matrix=m_fr)
                for v in ret["verts"]:
                    for ff in v.link_faces:
                        ff.material_index = 1
            mt = bpy.data.meshes.new(f"StandIn_Palm_{i}")
            bm_t.to_mesh(mt)
            bm_t.free()
            for _m in [trunk_mat, crown_mat]:
                mt.materials.append(_m)
            po = bpy.data.objects.new(f"StandIn_Palm_{i}", mt)
            po.location = (px, py, 0.0)
            _link(po, col)


def _create_camera(
    scene: bpy.types.Scene,
    name: str,
    pos: tuple[float, float, float],
    target: tuple[float, float, float],
    lens_mm: float,
    sensor_w: float = 36.0,
) -> bpy.types.Object:
    cdata = bpy.data.cameras.new(name)
    cdata.lens = lens_mm
    cdata.sensor_width = sensor_w
    cdata.clip_start = 0.1
    cdata.clip_end = 1000.0
    cobj = bpy.data.objects.new(name, cdata)
    cobj.location = Vector(pos)
    direction = Vector(target) - Vector(pos)
    cobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cobj)
    return cobj


def main() -> None:
    os.makedirs(RENDERS_DIR, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=BLEND_IN)
    scene = bpy.context.scene
    spec = json.load(open(SPEC_JSON))
    mats = build_doral_materials()

    samples = int(os.environ.get("SAMPLES", "96"))
    _configure_cycles_metal(scene, samples=samples, width=1280, height=800)
    _setup_miami_sky_and_sun(scene, spec)

    col_ctx = bpy.data.collections.new("Context_StandIn")
    scene.collection.children.link(col_ctx)
    _build_standin_context(col_ctx, spec, mats)

    # Render 1: Hero Main Entrance (exact shared camera from entrance-spec.json)
    c_hero = spec["camera"]
    cam1 = _create_camera(scene, "Cam_Entrance_Hero", tuple(c_hero["positionBlender"]), tuple(c_hero["targetBlender"]), c_hero["lensMm"], c_hero["sensorWidthMm"])
    scene.camera = cam1
    out1 = os.path.join(RENDERS_DIR, "entrance-hero-cycles.png")
    scene.render.filepath = out1
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out1)

    # Render 2: Close-up Porte-Cochere columns, hanging lantern & arrival apron
    c_close = spec["cameraClosePorteCochere"]
    cam2 = _create_camera(scene, "Cam_Entrance_PorteCochere", tuple(c_close["positionBlender"]), tuple(c_close["targetBlender"]), c_close["lensMm"], c_close["sensorWidthMm"])
    scene.camera = cam2
    out2 = os.path.join(RENDERS_DIR, "entrance-porte-cochere-cycles.png")
    scene.render.filepath = out2
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out2)


if __name__ == "__main__":
    main()
