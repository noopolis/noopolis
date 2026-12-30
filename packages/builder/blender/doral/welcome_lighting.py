"""Welcome lighting for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
import os
from mathutils import Vector
from welcome_fittings import HDRI_EXR


def _setup_welcome_lighting(scene: bpy.types.Scene) -> None:
    """Bright warm Florida morning light + bright partly-cloudy sky for crisp glass reflections + subtle warm interior."""
    world = bpy.data.worlds.new("Welcome_Miami_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 2.95
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if os.path.exists(HDRI_EXR):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(HDRI_EXR, check_existing=True)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(215.0))
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])

    # Bright soft Florida morning sun hitting central pillar (~228), fluted columns, fountain & red carpet cleanly.
    sun_d = bpy.data.lights.new("Welcome_Sun", type="SUN")
    sun_d.energy = 6.8
    sun_d.color = (1.0, 0.94, 0.80)
    sun_d.angle = math.radians(5.5)  # Soft Florida morning sky diffuser matching the arrival photo's gentle shadows.
    sun_o = bpy.data.objects.new("Welcome_Sun", sun_d)
    sun_o.rotation_euler = Vector((-0.22, 0.94, -0.26)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun_o)

    # Subtle warm ballroom interior glow deep behind the reflective French doors
    for idx, lx in enumerate((-2.95, 2.25, 7.45)):
        ld = bpy.data.lights.new(f"Interior_Warm_{idx}", type="AREA")
        ld.size = 2.4
        ld.size_y = 1.8
        ld.energy = 24.0
        ld.color = (1.0, 0.86, 0.66)
        lo = bpy.data.objects.new(f"Interior_Warm_{idx}", ld)
        lo.location = (lx, 15.2, 3.25)
        scene.collection.objects.link(lo)


def _configure_cycles(scene: bpy.types.Scene, samples: int = 96, res: tuple[int, int] = (1440, 960)) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 14
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.38


GLTF_SCANNED_SPECS: dict[str, dict] = {
    "Welcome_Sunlit_Pillar": {"folder": "white_plaster_02", "size": 512, "tint": (0.97, 0.95, 0.90), "mix": 0.84, "rough": 0.68, "nor": 0.26},
    "Welcome_Cream_Stucco": {"folder": "beige_wall_001", "size": 512, "tint": (0.94, 0.91, 0.85), "mix": 0.74, "rough": 0.76, "nor": 0.32},
    "Welcome_Cream_Trim": {"folder": "white_plaster_02", "size": 512, "tint": (0.95, 0.92, 0.87), "mix": 0.78, "rough": 0.66, "nor": 0.24},
    "Welcome_Travertine": {"folder": "marble_01", "size": 512, "tint": (0.90, 0.85, 0.76), "mix": 0.70, "rough": 0.56, "nor": 0.26},
    "Welcome_Porch_Soffit": {"folder": "white_plaster_02", "size": 512, "tint": (0.72, 0.66, 0.58), "mix": 0.78, "rough": 0.85, "nor": 0.18},
    "Welcome_Door_White": {"folder": "white_plaster_02", "size": 512, "tint": (0.97, 0.96, 0.94), "mix": 0.90, "rough": 0.36, "nor": 0.08},
    "Welcome_Scarlet_Carpet": {"folder": "white_plaster_02", "picture": "carpet-pile.png", "nor_folder": "fabric_pattern_07", "size": 512, "tint": (1.0, 1.0, 1.0), "mix": 0.0, "rough": 0.97, "nor": 0.60},
    "Welcome_Event_Runner": {"folder": "white_plaster_02", "picture": "carpet-pile.png", "nor_folder": "fabric_pattern_07", "size": 512, "tint": (1.0, 1.0, 1.0), "mix": 0.0, "rough": 0.97, "nor": 0.60},
}


def _prepare_tinted_scan(src_path: str, dst_path: str, size: int, tint: tuple[float, float, float], mix: float, is_color: bool) -> str:
    img = bpy.data.images.load(src_path, check_existing=False)
    img.scale(size, size)
    if is_color:
        px = list(img.pixels[:])
        tr, tg, tb = tint
        imix = 1.0 - mix
        for idx_p in range(0, len(px), 4):
            r0, g0, b0 = px[idx_p], px[idx_p + 1], px[idx_p + 2]
            px[idx_p] = min(1.0, r0 * imix + tr * mix)
            px[idx_p + 1] = min(1.0, g0 * imix + tg * mix)
            px[idx_p + 2] = min(1.0, b0 * imix + tb * mix)
        img.pixels.foreach_set(px)
    img.filepath_raw = dst_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return dst_path


def _apply_world_box_uv(obj: bpy.types.Object, density: float = 0.50) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    glass_idx = next((i for i, m in enumerate(obj.data.materials) if m and m.name == "Welcome_Door_Glass"), -1)
    mw = obj.matrix_world
    for f in bm.faces:
        if f.material_index == glass_idx:
            for loop in f.loops:
                wp = mw @ loop.vert.co
                # The mirrored view runs along the whole front: ground floor in the lower half, gallery in the upper half
                high = f.calc_center_median().z > 3.72
                v = max(0.01, min(0.99, (wp.z - 3.72) / 3.2 if high else (wp.z - 0.85) / 2.9))
                loop[uv_layer].uv = ((wp.x + 26.0) / 52.0, 0.5 * v + (0.5 if high else 0.0))
            continue
        n = (mw.to_3x3() @ f.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            wp = mw @ loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (wp.x * density, wp.y * density)
            elif ax >= ay:
                loop[uv_layer].uv = (wp.y * density, wp.z * density)
            else:
                loop[uv_layer].uv = (wp.x * density, wp.z * density)
    bm.to_mesh(obj.data)
    bm.free()
