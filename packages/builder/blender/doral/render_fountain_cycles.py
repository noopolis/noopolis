"""Render Cycles ground-truth match of Doral Lion Fountain + Porte-Cochere + flanking palms at exact FOUNTAIN_PAIR_POSE.

Produces:
  entrance-builder-verify/fountain-cycles-match.png
Usage:
  blender --background --factory-startup --python packages/builder/blender/doral/render_fountain_cycles.py
"""
import math
import os
import bpy
from mathutils import Euler, Vector

PARTS = os.environ.get("DORAL_PARTS", "")
OUT = os.path.join(PARTS, "entrance-builder-verify/fountain-cycles-match.png")
os.makedirs(os.path.dirname(OUT), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path, loc=(0, 0, 0), rot_z=0.0, scale=(1, 1, 1)):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    # Wrap roots under a single parent Empty so uniform scale & rotation apply around the GLB origin (just like Three.js Group.)
    grp = bpy.data.objects.new(os.path.basename(path), None)
    bpy.context.scene.collection.objects.link(grp)
    for r in roots:
        r.parent = grp
    grp.location = loc
    grp.rotation_euler = Euler((0.0, 0.0, rot_z), "XYZ")
    grp.scale = scale
    return added


def enable_vertex_colors():
    """Ensure every stone material multiplies COLOR_0 vertex colors in Cycles just like Three.js does."""
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        # Only wire vertex color multiply for Fountain materials that carry baked COLOR_0 weathering
        if mat.name.startswith("Fountain_") and bsdf.inputs["Base Color"].is_linked:
            src_sock = bsdf.inputs["Base Color"].links[0].from_socket
            if src_sock.node.type == "MIX":
                continue
            vc = nt.nodes.new("ShaderNodeVertexColor")
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            nt.links.new(src_sock, mix.inputs[6])
            nt.links.new(vc.outputs["Color"], mix.inputs[7])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])


def setup_evening_world():
    world = bpy.data.worlds.new("DoralEveningWorld")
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
    ramp.color_ramp.elements[0].color = (0.86, 0.90, 0.96, 1.0)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = (0.74, 0.84, 0.95, 1.0)
    bg.inputs["Strength"].default_value = 1.85
    nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Soft diffused Miami late-afternoon / light-evening sun angled front-right so bas-relief standing figures cast crisp shadows.
    sun_d = bpy.data.lights.new("EveningSun", "SUN")
    sun_d.energy = 2.8
    sun_d.color = (1.0, 0.95, 0.88)
    sun_d.angle = math.radians(3.5)
    sun = bpy.data.objects.new("EveningSun", sun_d)
    sun.rotation_euler = Euler((math.radians(52), math.radians(24), math.radians(48)), "XYZ")
    bpy.context.scene.collection.objects.link(sun)

    # Warm amber downlights under the Porte-Cochere canopy (matching photo.)
    for py in (-7.5, -2.5, 2.5, 7.5):
        ld = bpy.data.lights.new(f"PorchLamp_{py}", "AREA")
        ld.energy = 1100.0
        ld.color = (1.0, 0.72, 0.36)
        ld.size = 1.8
        lo = bpy.data.objects.new(f"PorchLamp_{py}", ld)
        lo.location = (-13.5, py, 4.75)
        bpy.context.scene.collection.objects.link(lo)


def main():
    clear_scene()
    setup_evening_world()

    # Load exact same near GLBs as Builder.
    import_glb(os.path.join(PARTS, "entrance-porch/doral-lion-fountain-near.glb"), loc=(0, 0, 0.015), rot_z=0.0, scale=(1.04, 1.04, 1.04))
    import_glb(os.path.join(PARTS, "entrance-porch/doral-porte-cochere-near.glb"), loc=(0, 0, 0.0), rot_z=0.0)
    import_glb(os.path.join(PARTS, "entrance-paving/entrance-paving-near.glb"), loc=(0, 0, 0.015), rot_z=0.0)
    # Two slender flanking royal palms matching the two tall dark trunks in the photo.
    import_glb(os.path.join(PARTS, "royal-palm-a/royal-palm-a-near.glb"), loc=(-4.2, -5.0, 0.0), rot_z=0.4, scale=(0.48, 0.48, 1.05))
    import_glb(os.path.join(PARTS, "royal-palm-b/royal-palm-b-near.glb"), loc=(-4.2, 5.2, 0.0), rot_z=2.1, scale=(0.48, 0.48, 1.05))
    # Golf carts parked under far left & right porch wings (matching photo.)
    import_glb(os.path.join(PARTS, "golf-cart/golf-cart-middle.glb"), loc=(-10.2, -9.2, 0.02), rot_z=0.25)
    import_glb(os.path.join(PARTS, "golf-cart/golf-cart-middle.glb"), loc=(-10.2, 9.6, 0.02), rot_z=-0.35)

    enable_vertex_colors()

    # Exact FOUNTAIN_PAIR_POSE camera: pos_blender = (+13.9, 0.0, 1.88), looking west (-X) toward fountain center (0, 0, 3.62)
    cam_d = bpy.data.cameras.new("FountainCam")
    cam_d.lens_unit = "FOV"
    cam_d.sensor_fit = "VERTICAL"
    cam_d.angle = math.radians(37.8)
    cam = bpy.data.objects.new("FountainCam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = Vector((13.9, 0.0, 1.88))
    target = Vector((0.0, 0.0, 3.62))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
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
    sc.view_settings.exposure = -0.15
    sc.render.resolution_x = 1024
    sc.render.resolution_y = 786
    sc.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print(f"[render_fountain_cycles] Saved {OUT}")


if __name__ == "__main__":
    main()
