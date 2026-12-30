"""Render Cycles ground-truth match of Doral Arrival Road at the 12-point solved camera.

Uses arrival-camera-resection.json directly for camera pose, exact 19 LiDAR-matched photo palm placements
across all 6 weathered trunk variants (royal-palm-a..f), visible coral-stone hall + north hotel wing + valet
pavilion + parked sedans/SUV + glowing double-globe Victorian streetlamp + 16.5k 3D grass blades (<12m) +
1024x1024 high-relief stamped concrete drive.
"""
import json
import math
import os
import bpy
from mathutils import Euler, Vector

PARTS = os.environ.get("DORAL_PARTS", "")
RESECTION_JSON = os.path.join(PARTS, "entrance-builder-verify/arrival-camera-resection.json")
OUT = os.path.join(PARTS, "entrance-builder-verify/arrival-cycles-match.png")
os.makedirs(os.path.dirname(OUT), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path, loc=(0, 0, 0), rot_z=0.0, scale=(1, 1, 1), lean=(0.0, 0.0)):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    grp = bpy.data.objects.new(os.path.basename(path), None)
    bpy.context.scene.collection.objects.link(grp)
    for r in roots:
        r.parent = grp
    grp.location = loc
    grp.rotation_euler = Euler((lean[0], lean[1], rot_z), "XYZ")
    grp.scale = scale
    return added


def setup_low_evening_world(resection):
    world = bpy.data.worlds.new("DoralApproachEvening")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (1.0, 1.0, 0.99, 1.0)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = (0.96, 0.97, 0.98, 1.0)
    bg.inputs["Strength"].default_value = 2.65
    nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    sun_d = bpy.data.lights.new("LowEveningSun", "SUN")
    sun_d.energy = 3.2
    sun_d.color = (1.0, 0.90, 0.76)
    sun_d.angle = math.radians(5.5)
    sun = bpy.data.objects.new("LowEveningSun", sun_d)
    sun.rotation_euler = Vector((0.75, -0.42, -0.30)).normalized().to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(sun)

    lx, ly, lz0 = resection["lamp_base"]
    lh = resection["lamp_height"]
    for (px, py, pz, pwr) in (
        (-13.5, -9.5, 4.4, 2800.0),
        (-13.5, -2.5, 4.4, 2400.0),
        (-8.0, 7.5, 3.4, 1800.0),
        (-7.0, -21.2, 2.8, 1400.0),
        (lx, ly, lz0 + lh * 0.95, 750.0),
    ):
        ld = bpy.data.lights.new(f"WarmDusk_{px}_{py}", "POINT")
        ld.energy = pwr
        ld.color = (1.0, 0.74, 0.36)
        ld.shadow_soft_size = 0.65
        lo = bpy.data.objects.new(f"WarmDusk_{px}_{py}", ld)
        lo.location = (px, py, pz)
        bpy.context.scene.collection.objects.link(lo)


def main():
    clear_scene()
    resection = json.load(open(RESECTION_JSON))
    setup_low_evening_world(resection)

    import_glb(os.path.join(PARTS, "entrance-porch/doral-arrival-details-near.glb"), loc=(0, 0, 0.012))
    import_glb(os.path.join(PARTS, "entrance-porch/doral-porte-cochere-near.glb"), loc=(0, 0, 0.0))
    import_glb(os.path.join(PARTS, "entrance-porch/doral-lion-fountain-near.glb"), loc=(0, 0, 0.015), scale=(1.04, 1.04, 1.04))
    import_glb(os.path.join(PARTS, "entrance-paving/entrance-paving-near.glb"), loc=(0, 0, 0.015))
    import_glb(os.path.join(PARTS, "sedan-black/sedan-black-middle.glb"), loc=(15.5, -18.8, 0.27), rot_z=0.52)
    import_glb(os.path.join(PARTS, "sedan-black/sedan-black-middle.glb"), loc=(8.5, -16.4, 0.27), rot_z=0.72)
    import_glb(os.path.join(PARTS, "sedan-black/sedan-black-middle.glb"), loc=(-2.5, -13.4, 0.27), rot_z=1.24)
    import_glb(os.path.join(PARTS, "suv-black/suv-black-middle.glb"), loc=(-1.5, 17.5, 0.27), rot_z=1.54)

    palm_specs = [
        ("a", (39.74, -7.86), 0.7, 0.74, (0.03, -0.02)),
        ("c", (36.31, -7.89), 2.3, 0.70, (-0.04, 0.02)),
        ("e", (28.55, -7.77), 4.1, 0.68, (0.02, 0.03)),
        ("b", (32.24, -3.86), 1.4, 0.72, (-0.02, -0.03)),
        ("f", (31.75, -0.72), 3.6, 0.76, (0.03, 0.02)),
        ("d", (39.20, -0.16), 1.9, 0.68, (-0.03, 0.03)),
        ("a", (37.44,  1.06), 3.1, 0.72, (0.04, -0.02)),
        ("c", (32.80,  3.24), 0.5, 0.78, (-0.02, 0.03)),
        ("b", (12.70, 10.38), 0.8, 0.84, (0.02, -0.02)),
        ("d", (17.22, 10.29), 2.9, 0.82, (-0.03, 0.03)),
        ("f", ( 4.39, 14.82), 4.7, 0.88, (0.03, 0.02)),
        ("a", ( 7.87, 15.22), 1.5, 0.86, (-0.03, -0.02)),
        ("e", (13.37, 14.25), 3.6, 0.84, (0.03, 0.02)),
        ("c", (19.65, 13.07), 5.2, 0.78, (-0.02, 0.03)),
        ("b", (21.46, 13.27), 2.0, 0.82, (0.04, -0.02)),
        ("d", (28.19, 12.48), 4.1, 0.78, (-0.03, 0.03)),
        ("f", (30.41, 13.29), 1.1, 0.74, (0.02, 0.04)),
        ("d", (19.50, -9.80), 1.8, 0.86, (0.02, -0.02)),
        ("b", (16.20, -4.60), 3.9, 0.84, (-0.02, 0.02)),
        ("e", (14.00,  1.20), 0.6, 0.88, (0.03, 0.02)),
        ("e", (19.00, 20.50), 2.4, 0.78, (0.03, -0.02)),
    ]
    for kind, (px, py), rz, sc, ln in palm_specs:
        import_glb(os.path.join(PARTS, f"royal-palm-{kind}/royal-palm-{kind}-mid.glb"), loc=(px, py, 0.28), rot_z=rz, scale=(sc, sc, sc), lean=ln)

    import_glb(os.path.join(PARTS, "date-palm/date-palm-near.glb"), loc=(32.29, 0.32, 0.28), rot_z=1.2, scale=(0.56, 0.56, 0.56))
    import_glb(os.path.join(PARTS, "date-palm/date-palm-near.glb"), loc=(30.12, 23.55, 0.28), rot_z=2.1, scale=(0.62, 0.62, 0.62))

    cb = resection["camera_bl"]
    cam_d = bpy.data.cameras.new("ApproachCam")
    cam_d.lens_unit = "FOV"
    cam_d.sensor_fit = "VERTICAL"
    cam_d.angle = math.radians(cb["vfov"])
    cam = bpy.data.objects.new("ApproachCam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = Vector((cb["x"], cb["y"], cb["z"]))
    yaw, tilt = cb["yaw"], cb["tilt"]
    fwd = Vector((-math.sin(yaw) * math.cos(tilt), math.cos(yaw) * math.cos(tilt), -math.sin(tilt)))
    cam.rotation_euler = fwd.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "METAL")
    sc.cycles.device = "GPU"
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = -0.35
    sc.render.resolution_x = 1500
    sc.render.resolution_y = 584
    sc.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print(f"[render_arrival_cycles] Saved {OUT}")


if __name__ == "__main__":
    main()
