"""Headless Blender builder for Berlin Hauptbahnhof: Cycles proofs (flat Berlin sky + real trains) & desktop/phone GLBs.

Run from packages/builder:
  blender -b --factory-startup --python-exit-code 1 --python blender/build_berlin_hbf.py -- [--render=<dir>] [--out=<dir>] [--only-near]
"""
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
from hbf_lightmap import bake_main_hall_lightmaps


def _reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _new_collection(name: str) -> bpy.types.Collection:
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def _build_cycles_ref_context(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Real finished BR 481 S-Bahn train + flat Berlin Mitte perimeter blocks ONLY for Cycles proofs (excluded from GLB)."""
    # 1. Import our REAL finished 4-car S-Bahn BR 481 on outer Gleis 16 (visible from sunlit north atrium looking up in View 1!)
    placements = []
    for idx, kind in enumerate(["cab", "middle", "middle", "cab"]):
        s_car = -18.0 + idx * 18.6
        tc, _, across, yaw_b = curve_frame(s_car)
        pos = to_blender(s_car + across[0] * (-32.15), tc + across[1] * (-32.15), STADTBAHN_Z)
        placements.append((kind, pos, yaw_b + (math.pi if idx == 0 else 0.0)))
    import_train_consist("sbahn-br481-near.glb", col, placements)

    # 2. Flat Berlin Mitte city backdrop blocks & ground plane (NO green hills or brown fields!)
    b = MeshBucket(col, mats)
    b.box("plaza_granite", Vector((0.0, 0.0, -0.2)), (900.0, 900.0, 0.3))
    # Surrounding Mitte office & Altbau perimeter blocks (Europacity north, Humboldthafen east, Moabit west, Spreebogen south)
    city_blocks = [
        (165, -70, 26, 48, 34), (215, -30, 32, 42, 36), (175, 40, 24, 54, 30), (230, 95, 28, 46, 38),
        (-160, -75, 24, 52, 34), (-210, 15, 28, 44, 36), (-170, 95, 22, 48, 30),
        (-65, -165, 38, 42, 34), (10, -175, 42, 46, 32), (85, -160, 34, 40, 36),
        (-85, 195, 24, 48, 32), (75, 195, 26, 44, 34),
    ]
    for bx, by, bh, bw, bd in city_blocks:
        b.box("concrete_smooth", Vector((bx, by, bh * 0.5)), (bw, bd, bh))
    b.finalize("RefBerlinCity", uv_tile_m=4.0)


def _setup_cycles(underground: bool = False) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    used_gpu = False
    for d in prefs.devices:
        if d.type == "METAL":
            d.use = True
            used_gpu = True
        else:
            d.use = False
    scene.cycles.device = "GPU" if used_gpu else "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.0 if underground else -0.35

    # Physical Berlin midday sky (flat urban horizon, ZERO hills/fields!) or pitch-black subterranean world
    world = scene.world or bpy.data.worlds.new("BerlinDay")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if underground:
        bg.inputs["Color"].default_value = (0.01, 0.012, 0.015, 1.0)
        bg.inputs["Strength"].default_value = 0.1
    else:
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "MULTIPLE_SCATTERING"
        sky.sun_disc = True
        sky.sun_elevation = math.radians(44.0)
        sky.sun_rotation = math.radians(-38.0)
        sky.air_density = 1.15
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = 0.55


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


def _render_view(cam_obj: bpy.types.Object, eye: Vector, target: Vector, focal_mm: float, out_path: str) -> None:
    cam_obj.location = eye
    cam_obj.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
    cam_obj.data.lens = focal_mm
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print("Rendered Cycles proof:", out_path)


def _render_cycles_proofs(render_dir: str, cols: dict[str, bpy.types.Collection], mats: dict[str, bpy.types.Material]) -> None:
    os.makedirs(render_dir, exist_ok=True)
    _setup_cycles(underground=False)
    ref_col = _new_collection("RefContext")
    _build_cycles_ref_context(ref_col, mats)

    # Warm hall shopfill & underground LED area lights (Cycles lighting only, removed before GLB export)
    for t_l in (-36.0, -10.0, 16.0, 42.0):
        _add_area_light(ref_col, f"HallFill_{t_l}", to_blender(0.0, t_l, 8.6), 16.0, 14.0, 4200.0, (1.0, 0.95, 0.88))
    tief_lights_col = _new_collection("TiefLights")
    for ps in (-21.0, -7.0, 7.0, 21.0):
        for tl in (-44.0, -16.0, 12.0, 40.0):
            _add_area_light(tief_lights_col, f"TiefLED_{ps}_{tl}", to_blender(ps, tl, 5.9), 4.0, 24.0, 4800.0, (0.97, 0.98, 1.0))
    tief_lights_col.hide_render = True

    cam_data = bpy.data.cameras.new("ProofCam")
    cam_data.clip_start = 0.2
    cam_data.clip_end = 1200.0
    cam_obj = bpy.data.objects.new("ProofCam", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    # 1. VIEW 1 (upper-tracks-03_01m35s5.jpg): Looking UP from open north sunlit atrium gallery to S-Bahn BR 481 on elevated viaduct, glass arch & Buegelbau!
    cols["Hbf_Tiefbahnhof"].hide_render = True
    _render_view(cam_obj, to_blender(4.5, -56.0, 5.8), to_blender(18.0, -34.0, 12.2), 24.0, os.path.join(render_dir, "cycles-01-upper-sbahn.png"))

    # 2. VIEW 2 (screens-and-clocks-01_01m07s5.jpg): High from 1. OG gallery looking DOWN across busy hall, banners, shops, escalators & info pillars!
    _render_view(cam_obj, to_blender(-6.5, 22.0, 7.6), to_blender(4.5, -14.0, 2.2), 24.0, os.path.join(render_dir, "cycles-02-main-hall.png"))

    # 3. VIEW 3 (outside-02_00m10s5.jpg): Washingtonplatz looking up at dark-teal mirroring glass portal, canopy, Berlin Hauptbahnhof & Buegelbauten!
    _render_view(cam_obj, to_blender(-4.0, 122.0, 1.9), to_blender(0.0, 80.0, 15.5), 24.0, os.path.join(render_dir, "cycles-03-outside.png"))

    # 4. VIEW 4 (lower-tracks-06_01m49s0.jpg): Standing on Gleis 5/6 platform edge looking across track & H-marker toward dark pillars, slanted escalators & ICE nose!
    _setup_cycles(underground=True)
    cols["Hbf_Exterior"].hide_render = True
    cols["Hbf_UpperStadtbahn"].hide_render = True
    cols["Hbf_MainHall"].hide_render = True
    ref_col.hide_render = True
    cols["Hbf_Tiefbahnhof"].hide_render = False
    tief_lights_col.hide_render = False
    _render_view(cam_obj, to_blender(3.2, -20.0, 2.2), to_blender(-5.2, 16.0, 2.3), 26.0, os.path.join(render_dir, "cycles-04-lower-platform.png"))

    # Clean up temporary Cycles-only objects before exporting GLB
    for tmp_col in (ref_col, tief_lights_col):
        for obj in list(tmp_col.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.collections.remove(tmp_col)
    for c in cols.values():
        c.hide_render = False


def build_variant(phone: bool, tex_dir: str, out_glb: str, render_dir: str | None = None) -> None:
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
    build_exterior(cols["Hbf_Exterior"], mats, phone=phone)
    build_tiefbahnhof(cols["Hbf_Tiefbahnhof"], mats, phone=phone)

    # Bake real roof shadows, skylight pools, warm shop bounce and underground LED pools into COLOR_0
    bake_group_lighting(cols)
    # Bake real Cycles 4-bounce Global Illumination lightmaps (Sky bounce + Lamp bounce) onto UVMap_Light for Hbf_MainHall!
    bake_main_hall_lightmaps(cols, mats, os.path.join(tex_dir, "lightmaps"), res=512 if phone else 1024)

    if render_dir and not phone:
        _render_cycles_proofs(render_dir, cols, mats)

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
    for a in argv:
        if a.startswith("--tex="):
            tex_dir = a.split("=", 1)[1]
        elif a.startswith("--out="):
            out_dir = a.split("=", 1)[1]
        elif a.startswith("--render="):
            render_dir = a.split("=", 1)[1]
        elif a == "--only-near":
            only_near = True

    build_variant(False, tex_dir, os.path.join(out_dir, "berlin-hbf-near.glb"), render_dir=render_dir)
    if not only_near:
        build_variant(True, tex_dir, os.path.join(out_dir, "berlin-hbf-phone.glb"), render_dir=None)


if __name__ == "__main__":
    main()
