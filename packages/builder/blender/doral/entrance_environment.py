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
