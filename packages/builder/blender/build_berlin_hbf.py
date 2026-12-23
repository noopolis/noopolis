"""Headless Blender builder for Berlin Hauptbahnhof: Cycles proofs (flat Berlin sky + real trains) & desktop/phone GLBs.

Run from packages/builder:
  blender -b --factory-startup --python-exit-code 1 --python blender/build_berlin_hbf.py -- [--render=<dir>] [--out=<dir>] [--only-near] [--samples=16]
"""
import json
import math
import os
import sys
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hbf_materials import DEFAULT_TEX_DIR, create_material_library
from hbf_upper import MeshBucket, PLAT_SBAHN_Z, STADTBAHN_Z, build_upper_stadtbahn, curve_frame, to_blender
from hbf_hall import build_main_hall
from hbf_exterior import build_exterior
from hbf_tief import build_tiefbahnhof
from hbf_trains import import_train_consist
from hbf_bake import bake_group_lighting
from hbf_palette import join_paints
from hbf_lightmap import bake_all_hall_lightmaps, bake_site_envmaps


def _reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _new_collection(name: str) -> bpy.types.Collection:
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def _build_cycles_ref_context(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Surrounding Berlin Mitte blocks, leafy Washingtonplatz trees, and commuters for optional Cycles preview renders."""
    b = MeshBucket(col, mats)
    # Four exterior ground aprons around the station footprint
    b.box("plaza_granite", to_blender(0.0, 220.0, -0.2), (900.0, 390.0, 0.3))
    b.box("plaza_granite", to_blender(0.0, -220.0, -0.2), (900.0, 390.0, 0.3))
    b.box("plaza_granite", to_blender(-240.0, 0.0, -0.2), (430.0, 50.0, 0.3))
    b.box("plaza_granite", to_blender(240.0, 0.0, -0.2), (430.0, 50.0, 0.3))
    # Surrounding Berlin Mitte office & perimeter blocks with dark window bands
    city_blocks = [
        (165, -70, 26, 48, 34), (215, -30, 32, 42, 36), (175, 40, 24, 54, 30), (230, 95, 28, 46, 38),
        (-160, -75, 24, 52, 34), (-210, 15, 28, 44, 36), (-170, 95, 22, 48, 30),
        (-68, -210, 28, 44, 32), (-8, -215, 32, 44, 32), (56, -210, 26, 44, 32), (118, -200, 24, 42, 32),
        (-85, 195, 24, 48, 32), (75, 195, 26, 44, 34),
    ]
    for bx, by, bh, bw, bd in city_blocks:
        b.box("concrete_smooth", Vector((bx, by, bh * 0.5)), (bw, bd, bh))
        for wz in range(4, int(bh) - 2, 4):
            b.box("glass_curtain", Vector((bx, by, float(wz))), (bw + 0.3, bd + 0.3, 1.8))
    # Leafy Washingtonplatz street trees across the square
    for ts, tt in [(-28.0, 162.0), (-12.0, 168.0), (14.0, 166.0), (30.0, 160.0), (-44.0, 174.0), (46.0, 172.0)]:
        b.cylinder("wood_bench", to_blender(ts, tt, 2.2), 0.24, 0.16, 4.4, 8)
        for dx, dy, dz, r in ((0.0, 0.0, 5.8, 2.6), (-1.4, 0.6, 5.2, 1.9), (1.3, -0.5, 5.4, 1.8), (0.2, 0.8, 6.8, 1.7)):
            b.box("plant_green", to_blender(ts + dx, tt + dy, dz), (r * 1.9, r * 1.9, r * 1.6), bevel=r * 0.72)
    # Winter-coated commuters in Main Hall & Washingtonplatz so Cycles granite floor reflects real figures!
    hall_people = [
        (-3.2, 8.6, 0.28), (-1.2, 9.4, 0.28), (0.6, 8.2, 0.28), (2.2, 7.6, 0.28), (3.6, 8.8, 0.28),
        (4.8, 7.2, 0.28), (5.8, 9.2, 0.28), (-4.6, 6.8, 0.28), (-0.4, 6.2, 0.28), (2.8, 5.2, 0.28),
        (-6.2, 9.6, 0.28), (7.2, 9.5, 0.28), (-2.2, 3.8, 0.28), (4.2, 3.2, 0.28),
        (-7.5, 108.0, 0.12), (-3.5, 111.0, 0.12), (1.8, 109.0, 0.12), (6.5, 112.0, 0.12), (10.5, 107.0, 0.12),
    ]
    for ps, pt, pz in hall_people:
        b.cylinder("rubber_black", to_blender(ps - 0.09, pt, pz + 0.42), 0.065, 0.075, 0.84, 6)
        b.cylinder("rubber_black", to_blender(ps + 0.09, pt, pz + 0.42), 0.065, 0.075, 0.84, 6)
        b.box("luggage_dark", to_blender(ps, pt, pz + 1.12), (0.42, 0.24, 0.62), bevel=0.07)
        b.box("concrete_smooth", to_blender(ps, pt, pz + 1.56), (0.19, 0.20, 0.22), bevel=0.07)
    b.finalize("RefBerlinCity", uv_tile_m=4.0)


def _setup_cycles(zone: str = "ext") -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    used_gpu = False
    for d in prefs.devices:
        d.use = (d.type == "METAL")
        if d.use:
            used_gpu = True
    scene.cycles.device = "GPU" if used_gpu else "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 6
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 10
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    # ONE unified exposure across all halls (-0.52 = 0.6974 linear) matching Live Builder!
    scene.view_settings.exposure = -0.52

    world = scene.world or bpy.data.worlds.new("BerlinDay")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if zone == "tief":
        bg.inputs["Color"].default_value = (0.005, 0.006, 0.008, 1.0)
        bg.inputs["Strength"].default_value = 0.05
    else:
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "MULTIPLE_SCATTERING"
        sky.sun_disc = True
        sky.sun_elevation = math.radians(40.0)
        sky.sun_rotation = math.radians(-38.0)
        sky.air_density = 1.15
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = 0.52


def _add_area_light(col: bpy.types.Collection, name: str, pos: Vector, sx: float, sy: float, energy: float, color=(1.0, 0.98, 0.95)) -> None:
    ld = bpy.data.lights.new(name, type="AREA")
    ld.shape = "RECTANGLE"
    ld.size = sx
    ld.size_y = sy
    ld.energy = energy
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    lo.location = pos
    col.objects.link(lo)


def _setup_render_pass_compositor(render_dir: str, stem: str) -> None:
    """Outputs Cycles Diffuse ((Diffuse Direct+Indirect)*Diffuse Color) and Glossy ((Glossy Direct+Indirect)*Glossy Color) passes."""
    scene = bpy.context.scene
    vl = bpy.context.view_layer
    vl.use_pass_diffuse_direct = True
    vl.use_pass_diffuse_indirect = True
    vl.use_pass_diffuse_color = True
    vl.use_pass_glossy_direct = True
    vl.use_pass_glossy_indirect = True
    vl.use_pass_glossy_color = True

    nt = getattr(scene, "compositing_node_group", None)
    if nt is None:
        nt = bpy.data.node_groups.new("PassComp", "CompositorNodeTree")
        scene.compositing_node_group = nt
    nt.nodes.clear()
    nt.interface.clear()

    rl = nt.nodes.new("CompositorNodeRLayers")

    def _mix_op(blend: str, a_sock, b_sock):
        m = nt.nodes.new("ShaderNodeMix")
        m.data_type = "RGBA"
        m.blend_type = blend
        m.inputs["Factor"].default_value = 1.0
        nt.links.new(a_sock, m.inputs["A"])
        nt.links.new(b_sock, m.inputs["B"])
        return m.outputs["Result"]

    diff_light = _mix_op("ADD", rl.outputs["Diffuse Direct"], rl.outputs["Diffuse Indirect"])
    diff_out = _mix_op("MULTIPLY", diff_light, rl.outputs["Diffuse Color"])
    gloss_light = _mix_op("ADD", rl.outputs["Glossy Direct"], rl.outputs["Glossy Indirect"])
    gloss_out = _mix_op("MULTIPLY", gloss_light, rl.outputs["Glossy Color"])

    fo = nt.nodes.new("CompositorNodeOutputFile")
    fo.directory = render_dir
    fo.file_name = ""
    fo.format.media_type = "IMAGE"
    fo.format.file_format = "PNG"
    fo.format.color_mode = "RGB"
    fo.file_output_items.clear()
    fo.file_output_items.new("RGBA", f"{stem}-diffuse")
    fo.file_output_items.new("RGBA", f"{stem}-glossy")
    nt.links.new(diff_out, fo.inputs[f"{stem}-diffuse"])
    nt.links.new(gloss_out, fo.inputs[f"{stem}-glossy"])

    out_node = nt.nodes.new("NodeGroupOutput")
    nt.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    nt.links.new(rl.outputs["Image"], out_node.inputs[0])


def _render_solved_view(cam_obj: bpy.types.Object, eye_stz: list[float], yaw_deg: float, pitch_deg: float, fov_y_deg: float, out_path: str, emit_passes: bool = False) -> None:
    yr, pr = math.radians(yaw_deg), math.radians(pitch_deg)
    fwd_s = math.sin(yr) * math.cos(pr)
    fwd_t = -math.cos(yr) * math.cos(pr)
    fwd_z = math.sin(pr)
    eye = to_blender(eye_stz[0], eye_stz[1], eye_stz[2])
    tgt = to_blender(eye_stz[0] + 20.0 * fwd_s, eye_stz[1] + 20.0 * fwd_t, eye_stz[2] + 20.0 * fwd_z)
    cam_obj.location = eye
    cam_obj.rotation_euler = (tgt - eye).to_track_quat("-Z", "Y").to_euler()
    cam_obj.data.sensor_fit = "VERTICAL"
    cam_obj.data.sensor_height = 24.0
    cam_obj.data.lens = 12.0 / math.tan(math.radians(fov_y_deg) * 0.5)
    scene = bpy.context.scene
    if emit_passes:
        stem = os.path.splitext(os.path.basename(out_path))[0]
        _setup_render_pass_compositor(os.path.dirname(out_path), stem)
    else:
        scene.use_nodes = False
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    if emit_passes:
        scene.use_nodes = False
        # Rename Blender's frame-suffixed pass outputs (e.g. stem-diffuse0001.png -> stem-diffuse.png)
        rdir = os.path.dirname(out_path)
        stem = os.path.splitext(os.path.basename(out_path))[0]
        for suffix in ("diffuse", "glossy"):
            src = os.path.join(rdir, f"{stem}-{suffix}0001.png")
            dst = os.path.join(rdir, f"{stem}-{suffix}.png")
            if os.path.isfile(src):
                os.replace(src, dst)
    print("Rendered Cycles preview:", out_path)


def _render_cycles_proofs(
    render_dir: str,
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    only_views: set[str] | None = None,
    cams_path: str | None = None,
) -> None:
    os.makedirs(render_dir, exist_ok=True)
    ref_col = _new_collection("RefContext")
    _build_cycles_ref_context(ref_col, mats)

    for t_l in (-22.0, -8.0, 6.0, 20.0, 34.0):
        _add_area_light(ref_col, f"HallFill_{t_l}", to_blender(0.0, t_l, 8.35), 22.0, 10.0, 1450.0, (0.94, 0.96, 1.0))
    tief_lights_col = _new_collection("TiefLights")
    for ps in (-21.0, -7.0, 7.0, 21.0):
        for tl in (-44.0, -20.0, 4.0, 28.0, 52.0):
            _add_area_light(tief_lights_col, f"TiefLED_{ps}_{tl}", to_blender(ps, tl, 5.85), 8.0, 20.0, 4900.0, (1.0, 0.96, 0.91))
    tief_lights_col.hide_render = True

    cam_data = bpy.data.cameras.new("ProofCam")
    cam_data.clip_start = 0.2
    cam_data.clip_end = 1200.0
    cam_obj = bpy.data.objects.new("ProofCam", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    cams = json.load(open(cams_path)) if (cams_path and os.path.isfile(cams_path)) else {}
    all_specs = [
        ("02-main-hall", "hall", [-1.63, 22.82, 5.66], 4.30, -5.11, 37.51),
        ("04-lower-platform", "tief", cams.get("04-lower-platform", {}).get("eyeLocal", [-2.46, -24.46, 2.79]),
         cams.get("04-lower-platform", {}).get("yawDeg", 153.2), cams.get("04-lower-platform", {}).get("pitchDeg", 1.4), cams.get("04-lower-platform", {}).get("fovY", 50.3)),
        ("01-upper-sbahn", "upper", cams.get("01-upper-sbahn", {}).get("eyeLocal", [-4.50, -64.67, 8.20]),
         cams.get("01-upper-sbahn", {}).get("yawDeg", 191.7), cams.get("01-upper-sbahn", {}).get("pitchDeg", 8.5), cams.get("01-upper-sbahn", {}).get("fovY", 49.3)),
        ("03-outside", "ext", cams.get("03-outside", {}).get("eyeLocal", [0.38, 145.61, 1.50]),
         cams.get("03-outside", {}).get("yawDeg", -5.8), cams.get("03-outside", {}).get("pitchDeg", 11.3), cams.get("03-outside", {}).get("fovY", 33.0)),
        ("06-escalators-shops", "hall", cams.get("06-escalators-shops", {}).get("eyeLocal", [2.49, -4.14, 3.77]),
         cams.get("06-escalators-shops", {}).get("yawDeg", 160.7), cams.get("06-escalators-shops", {}).get("pitchDeg", -34.5), cams.get("06-escalators-shops", {}).get("fovY", 64.0)),
        ("05-portal-inside", "hall", cams.get("05-portal-inside", {}).get("eyeLocal", [-7.20, 42.00, 5.00]),
         cams.get("05-portal-inside", {}).get("yawDeg", 182.3), cams.get("05-portal-inside", {}).get("pitchDeg", 12.9), cams.get("05-portal-inside", {}).get("fovY", 53.6)),
    ]
    for key, zone, eye_stz, yaw_d, pitch_d, fov_d in all_specs:
        if only_views and key not in only_views:
            continue
        _setup_cycles(zone)
        is_tief = (zone == "tief")
        cols["Hbf_Exterior"].hide_render = is_tief
        cols["Hbf_UpperStadtbahn"].hide_render = is_tief
        cols["Hbf_MainHall"].hide_render = is_tief
        ref_col.hide_render = is_tief
        cols["Hbf_Tiefbahnhof"].hide_render = not is_tief
        tief_lights_col.hide_render = not is_tief
        _render_solved_view(cam_obj, eye_stz, yaw_d, pitch_d, fov_d, os.path.join(render_dir, f"cycles-{key}.png"), emit_passes=True)

    for tmp_col in (ref_col, tief_lights_col):
        for obj in list(tmp_col.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.collections.remove(tmp_col)
    for c in cols.values():
        c.hide_render = False


def build_variant(phone: bool, tex_dir: str, out_glb: str, render_dir: str | None = None, only_views: set[str] | None = None, cams_path: str | None = None, cars_dir: str | None = None, skip_bake: bool = False, samples: int | None = None) -> None:
    _reset_scene()
    max_tex = 256 if phone else 512
    mats = create_material_library(tex_dir, max_tex=max_tex)
    cols = {
        "Hbf_UpperStadtbahn": _new_collection("Hbf_UpperStadtbahn"),
        "Hbf_MainHall": _new_collection("Hbf_MainHall"),
        "Hbf_Exterior": _new_collection("Hbf_Exterior"),
        "Hbf_Tiefbahnhof": _new_collection("Hbf_Tiefbahnhof"),
    }
    build_upper_stadtbahn(cols["Hbf_UpperStadtbahn"], mats, phone=phone)
    build_main_hall(cols["Hbf_MainHall"], mats, phone=phone)
    build_exterior(cols["Hbf_Exterior"], mats, phone=phone, cars_dir=cars_dir)
    build_tiefbahnhof(cols["Hbf_Tiefbahnhof"], mats, phone=phone)

    bake_group_lighting(cols)
    if not skip_bake:
        bake_all_hall_lightmaps(cols, mats, os.path.join(tex_dir, "lightmaps"), phone=phone, samples=samples)
        bake_site_envmaps(cols, mats, os.path.join(tex_dir, "lightmaps"), phone=phone)

    if render_dir and not phone:
        _render_cycles_proofs(render_dir, cols, mats, only_views=only_views, cams_path=cams_path)
    if skip_bake:
        return
    join_paints(cols, os.path.join(tex_dir, "gen"))

    for cname, col in cols.items():
        root = bpy.data.objects.new(cname, None)
        bpy.context.scene.collection.objects.link(root)
        for obj in list(col.objects):
            obj.parent = root

    os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(obj, do_unlink=True)

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=76 if phone else 82,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    sz = os.path.getsize(out_glb)
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"Exported {out_glb}: {sz / 1024:.1f} KB, {tris} faces")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    tex_dir = DEFAULT_TEX_DIR
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/worlds/shared/three/landmarks")
    render_dir = None
    only_near = False
    skip_bake = False
    only_views = None
    cams_path = None
    cars_dir = None
    samples = None
    for a in argv:
        if a.startswith("--tex="):
            tex_dir = a.split("=", 1)[1]
        elif a.startswith("--out="):
            out_dir = a.split("=", 1)[1]
        elif a.startswith("--render="):
            render_dir = a.split("=", 1)[1]
        elif a.startswith("--views="):
            only_views = set(a.split("=", 1)[1].split(","))
        elif a.startswith("--cams="):
            cams_path = a.split("=", 1)[1]
        elif a.startswith("--cars-dir="):
            cars_dir = a.split("=", 1)[1]
        elif a.startswith("--samples="):  # Rough bake for a quick look
            samples = int(a.split("=", 1)[1])
        elif a == "--only-near":
            only_near = True
        elif a == "--skip-bake":
            skip_bake = True

    build_variant(False, tex_dir, os.path.join(out_dir, "berlin-hbf-near.glb"), render_dir=render_dir, only_views=only_views, cams_path=cams_path, cars_dir=cars_dir, skip_bake=skip_bake, samples=samples)
    if not only_near and not skip_bake:
        build_variant(True, tex_dir, os.path.join(out_dir, "berlin-hbf-phone.glb"), render_dir=None, cars_dir=None, samples=samples)


if __name__ == "__main__":
    main()
