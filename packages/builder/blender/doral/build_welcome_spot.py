"""Build and compose the Trump National Doral G20 Welcome Spot (where leaders were greeted).

Owns: ground, plush scarlet red carpet, 2-person protocol standing marks, lush multi-color
flower bed (red/yellow/white/violet poinsettias, marigolds, petunias, mulch), 3 stepped rows
of sculpted dark boxwood hedges with dense leaf detail, lighting, and the full scene join
with venue-welcome-front (g20-venue) and g20-letters + horse-fountain (g20-models).

Exports:
  welcome-ground-garden/welcome-ground-garden-{near,mid,far}.glb
  welcome-spot/welcome-join-spec.json
  welcome-spot/welcome-cycles.png
  welcome-spot/welcome-photo-ours-640.png

Usage:
  blender --background --factory-startup --python packages/builder/blender/doral/build_welcome_spot.py
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import json
import math
import subprocess
from mathutils import Euler, Matrix, Vector
from welcome_paving import (
    ASSETS_DIR, HERO_PHOTO, JOIN_SPEC, OUT_GARDEN, OUT_SPOT,
    PARTS_DIR, build_ground_and_carpet, clear_scene, gltf_to_blender, make_mat,
)
from welcome_planting import build_box_hedges, build_flower_bed


def build_single_basin_fountain(col, statue_lod_file):
    """Build exact single-basin Welcome Spot fountain using g20-models' museum-scanned standing statue.

    Matches the photo: ONE ornate scalloped stone basin at chest height
    (rim z=1.42m, diam=1.60m), compact pedestal hidden behind box hedges (no white ground rim peeking
    in front of MIAMI 2026), arched falling water jets, and lower standing classical statue (top z=2.76m).
    """
    stone_mat = make_mat("WelcomeFountain_Stone", (0.76, 0.78, 0.72), roughness=0.72)
    wet_mat = make_mat("WelcomeFountain_WetStone", (0.56, 0.58, 0.54), roughness=0.40)
    water_mat = make_mat("WelcomeFountain_ClearWater", (0.82, 0.88, 0.90), roughness=0.08, spec=0.65)
    pool_mat = make_mat("WelcomeFountain_Water", (0.04, 0.06, 0.07), roughness=0.06)

    # 1. Import museum-scanned standing statue & amphora from g20-models horse-fountain GLB
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=statue_lod_file)
    imported = [o for o in bpy.data.objects if o not in before]
    keep_names = ("Fountain_TopStatue", "Fountain_StoneAmphora")
    for o in imported:
        if o.type == "MESH" and any(o.name.startswith(k) for k in keep_names):
            # Bake world transform and lower statue from z=[2.10, 3.34] -> z=[1.48, 2.74] atop the single basin
            o.parent = None
            me_s = o.data
            for v in me_s.vertices:
                w = o.matrix_world @ v.co
                v.co = Vector((w.x * 1.04, w.y * 1.04, (w.z - 2.10) * 1.04 + 1.48))
            o.matrix_world = Matrix.Identity(4)
            me_s.update()
            for c in list(o.users_collection):
                c.objects.unlink(o)
            col.objects.link(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)

    # 2. Build ONE ornate 16-lobe scalloped basin (rim z=1.44m, diam=1.64m) + fluted pedestal (hidden behind hedges)
    bm = bmesh.new()
    segs = 32
    # Lathe profile (r, z) for pedestal + single wide scalloped basin + central statue plinth
    profile = [
        (0.54, 0.00), (0.52, 0.14), (0.34, 0.24), (0.26, 0.55), (0.23, 0.96),
        (0.32, 1.12), (0.58, 1.22), (0.80, 1.33), (0.84, 1.42), (0.82, 1.47),
        (0.74, 1.47), (0.68, 1.38), (0.44, 1.30), (0.28, 1.32), (0.26, 1.49), (0.01, 1.49),
    ]
    rings = []
    for (r, z) in profile:
        ring = []
        scallop = 1.0 if z < 1.18 or r < 0.45 else 1.0
        for i in range(segs):
            a = (i / segs) * math.tau
            lobe = 1.0 + (0.048 * math.cos(a * 16.0) if (1.20 <= z <= 1.48 and r >= 0.60) else 0.0)
            rr = r * lobe * scallop
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(ring)
    for j in range(len(rings) - 1):
        r0, r1 = rings[j], rings[j + 1]
        for i in range(segs):
            i2 = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[i2], r1[i2], r1[i]))
            f.material_index = 1 if profile[j][1] >= 1.15 else 0
            f.smooth = True

    # Subtle water surface inside the single bowl
    w_ring = [bm.verts.new((0.72 * math.cos((i / segs) * math.tau), 0.72 * math.sin((i / segs) * math.tau), 1.42)) for i in range(segs)]
    wf = bm.faces.new(w_ring)
    wf.material_index = 3

    # Compact hidden ground catch basin (radius 0.50m, height 0.10m -> completely hidden behind hedges & MIAMI 2026)
    g_prof = [(0.50, 0.0), (0.50, 0.10), (0.44, 0.10), (0.42, 0.04)]
    g_rings = [[bm.verts.new((r * math.cos((i / segs) * math.tau), r * math.sin((i / segs) * math.tau), z)) for i in range(segs)] for (r, z) in g_prof]
    for j in range(len(g_rings) - 1):
        for i in range(segs):
            i2 = (i + 1) % segs
            f = bm.faces.new((g_rings[j][i], g_rings[j][i2], g_rings[j + 1][i2], g_rings[j + 1][i]))
            f.material_index = 0
            f.smooth = True

    # 20 delicate arched translucent falling water streams cascading from the single basin rim
    for s in range(20):
        a = (s / 20.0) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        tx, ty = -sa, ca
        prev = None
        for k in range(7):
            t = k / 6.0
            rad = 0.81 + 0.30 * t
            zz = 1.44 - 1.16 * (t * t)
            hw = 0.011 + 0.008 * t
            v0 = bm.verts.new((rad * ca - tx * hw, rad * sa - ty * hw, zz))
            v1 = bm.verts.new((rad * ca + tx * hw, rad * sa + ty * hw, zz))
            if prev is not None:
                f = bm.faces.new((prev[0], prev[1], v1, v0))
                f.material_index = 2
            prev = (v0, v1)

    bm.normal_update()
    me = bpy.data.meshes.new("WelcomeFountain_SingleBasin")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("WelcomeFountain_SingleBasin", me)
    for m in (stone_mat, wet_mat, water_mat, pool_mat):
        obj.data.materials.append(m)
    col.objects.link(obj)


def export_fountain_lod(lod_name, src_lod):
    """Export single-basin welcome-fountain GLB reusing g20-models' museum-scanned statue."""
    clear_scene()
    col = bpy.data.collections.new("WelcomeFountain")
    bpy.context.scene.collection.children.link(col)
    src_path = os.path.join(PARTS_DIR, f"horse-fountain/horse-fountain-{src_lod}.glb")
    build_single_basin_fountain(col, src_path)
    out_path = os.path.join(OUT_GARDEN, f"welcome-fountain-{lod_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in col.objects if o.type == "MESH")
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported fountain {lod_name}: {tris} polys, {kb:.0f} KB -> {out_path}")
    return out_path


def export_garden_lod(lod_name, density):
    """Build and export our owned welcome-ground-garden GLB at given LOD density."""
    clear_scene()
    col = bpy.data.collections.new("WelcomeGroundGarden")
    bpy.context.scene.collection.children.link(col)
    build_ground_and_carpet(col)
    build_box_hedges(col, density=density)
    build_flower_bed(col, density=density)
    out_path = os.path.join(OUT_GARDEN, f"welcome-ground-garden-{lod_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in col.objects if o.type == "MESH")
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported {lod_name}: {tris} polys, {kb:.0f} KB -> {out_path}")
    return out_path


def import_glb_placed(path, name, pos_gltf, rot_y, scale):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    holder = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(holder)
    holder.location = gltf_to_blender(pos_gltf)
    holder.rotation_euler = Euler((0.0, 0.0, rot_y), "XYZ")
    holder.scale = Vector((scale, scale, scale))
    for o in added:
        if o.parent is None:
            o.parent = holder
    return holder, added


def setup_world_and_light():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for dev in prefs.devices:
        dev.use = True
    scene.cycles.device = "GPU"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 8

    # AgX Medium High Contrast (identical to Entrance & Venue)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.10

    # Real Miami HDRI sky light
    world = bpy.data.worlds.new("WelcomeWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.15
    hdri_path = os.path.join(ASSETS_DIR, "hdri/kloofendal_43d_clear_puresky_2k.exr")
    if os.path.exists(hdri_path):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdri_path)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(146.5))
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        bg.inputs["Color"].default_value = (0.45, 0.66, 0.92, 1.0)
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Soft bright warm morning sun hitting front colonnade from SSE (matching the photo)
    sun_data = bpy.data.lights.new("MiamiMorningSun", type="SUN")
    sun_data.energy = 3.1
    sun_data.color = (1.0, 0.96, 0.90)
    sun_data.angle = math.radians(5.5)  # Soft hazy coastal morning sun matching arrival photos
    sun_obj = bpy.data.objects.new("MiamiMorningSun", sun_data)
    bpy.context.scene.collection.objects.link(sun_obj)
    # Direction TO sun in Blender coords: [0.32, -0.76, 0.56] -> light points along [-0.32, +0.76, -0.56]
    sun_dir = Vector((-0.32, 0.76, -0.56)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()


def render_composed_welcome():
    """Compose all 4 parts (garden/carpet + venue-welcome-front + g20-letters + horse-fountain) and render."""
    clear_scene()
    col = bpy.data.collections.new("WelcomeGroundGarden")
    bpy.context.scene.collection.children.link(col)
    build_ground_and_carpet(col)
    build_box_hedges(col, density=1.0)
    build_flower_bed(col, density=1.0)

    # Mount peer GLBs at exact join positions
    p = JOIN_SPEC["parts"]
    _, front_objs = import_glb_placed(
        os.path.join(PARTS_DIR, "venue-welcome-front/venue-welcome-front-near.glb"),
        "VenueWelcomeFront",
        p["venue-welcome-front"]["pos_gltf"],
        p["venue-welcome-front"]["rotY"],
        p["venue-welcome-front"]["scale"],
    )
    # Soften imported glass/sconce reflections in Cycles so doors mirror soft outdoor garden light like the photo
    for mat in bpy.data.materials:
        if mat.name.startswith("Welcome_Door_Glass") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.045, 0.055, 0.050, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.06
                if "Coat Weight" in bsdf.inputs:
                    bsdf.inputs["Coat Weight"].default_value = 0.85
        elif mat.name.startswith("Welcome_Warm_Glow") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf and "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 0.22
        elif mat.name.startswith("Welcome_Scarlet_Carpet") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.42, 0.008, 0.008, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.90
    import_glb_placed(
        os.path.join(PARTS_DIR, "g20-letters/g20-letters-near.glb"),
        "G20Letters",
        p["g20-letters"]["pos_gltf"],
        p["g20-letters"]["rotY"],
        p["g20-letters"]["scale"],
    )
    import_glb_placed(
        os.path.join(OUT_GARDEN, "welcome-fountain-near.glb"),
        "WelcomeFountain",
        p["welcome-fountain"]["pos_gltf"],
        p["welcome-fountain"]["rotY"],
        p["welcome-fountain"]["scale"],
    )

    setup_world_and_light()

    # Exact 92mm long-lens camera with real shallow DoF (focus on 2-person standing mark at 13.8m -> soft background.)
    cam_spec = JOIN_SPEC["cameraArrival"]
    cam_data = bpy.data.cameras.new("WelcomeCam")
    cam_data.lens = cam_spec["lens_mm_ff"]
    cam_data.sensor_width = cam_spec["sensor_width_mm"]
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = cam_spec["focus_dist_m"]
    cam_data.dof.aperture_fstop = cam_spec["fstop"]
    cam_obj = bpy.data.objects.new("WelcomeCam", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    cam_pos = gltf_to_blender(cam_spec["pos_gltf"])
    cam_tgt = gltf_to_blender(cam_spec["target_gltf"])
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (cam_tgt - cam_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj

    scene = bpy.context.scene
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    out_png = os.path.join(OUT_SPOT, "welcome-cycles.png")
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)

    # Save join spec + build 2-panel (Photo | Ours) 640px sheet
    with open(os.path.join(OUT_SPOT, "welcome-join-spec.json"), "w") as f:
        json.dump(JOIN_SPEC, f, indent=2)
        f.write("\n")

    pair_png = os.path.join(OUT_SPOT, "welcome-photo-ours-640.png")
    subprocess.run([
        "ffmpeg", "-v", "error", "-y",
        "-i", HERO_PHOTO, "-i", out_png,
        "-filter_complex",
        "[0:v]scale=640:427:force_original_aspect_ratio=increase,crop=640:427[a];"
        "[1:v]scale=640:427:force_original_aspect_ratio=increase,crop=640:427[b];"
        "[a][b]hstack=inputs=2",
        pair_png,
    ], check=True, timeout=30)
    print(f"Rendered Welcome Spot -> {out_png} and sheet -> {pair_png}")


def main():
    export_garden_lod("near", 1.0)
    export_garden_lod("mid", 0.42)
    export_garden_lod("far", 0.14)
    export_fountain_lod("near", "near")
    export_fountain_lod("mid", "middle")
    export_fountain_lod("far", "far")
    if "--export-only" not in sys.argv:
        render_composed_welcome()


if __name__ == "__main__":
    main()
