"""Build, render (Cycles Metal GPU), bake AO, and export the G20 Presidential Bilateral Room (venue-bilateral-room).

Matched via 14-point PnP camera solve (RMS 4.94 px @ 1280x853, bilateral-spec.json) to the photo
(bilateral signing room, Dec 14 2026, Trump National Doral Miami):
  - Cream damask G20 wallpapered walls with raised white picture-frame moldings, wainscoting & tall baseboards
  - Raised 3D circular brushed-gold MIAMI G20 2026 wall seal medallion centered at (0.0, 2.26, 2.35), radius 0.68m
  - Right-wall crisp white 2-panel classical door with polished brass lever handle
  - Iconic Trump National Doral royal-navy & warm-cream diamond medallion woven ballroom carpet
  - Four deep-folded gravity-draped national flags (US, India, US, India) on brass poles with gold spear finials
  - Royal-blue pleated velvet-draped bilateral table with raised Presidential Seal medallion, wood-mounted
    INDIA & UNITED STATES G20 nameplates, signing folders, two cream leather brass-nailhead armchairs,
    white-and-gold floral console bowl, and foreground gold cross-back press/delegation chairs.

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_bilateral_room.py
"""

from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import json
import math
from materials import make_metal
from mathutils import Matrix, Vector
from venue_lightmap import bake_venue_gi_lightmap
from bilateral_room_shell import (
    BLEND_OUT, BTEX_DIR, CAM_LENS, CAM_PITCH, CAM_POS,
    CAM_ROLL, CAM_YAW, PARTS_ROOT, PART_DIR, PART_ID,
    RENDERS_DIR, SOURCE_DIR, _build_room_shell_and_door, _img_mat, _solid_mat,
)
from bilateral_furniture import _build_bilateral_furniture


def _setup_bilateral_lighting(scene: bpy.types.Scene) -> None:
    """Warm cream salon broadcast lighting matched to the photo (walls warm cream ~[225,222,205], NOT burnt white!)."""
    world = bpy.data.worlds.new("Bilateral_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.98, 0.92, 1.0)
    bg.inputs["Strength"].default_value = 0.06

    def area(name: str, loc: tuple[float, float, float], rot_deg: tuple[float, float, float], sx: float, sy: float, energy: float, color: tuple[float, float, float]) -> None:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    # Balanced warm-cream 4800K chandelier + press fill (keeps wall p95 <= 230 with crisp moulding relief & no burnt whites.)
    area("Bilateral_Key_Ceil", (0.0, -0.65, 3.85), (10, 0, 0), 3.2, 2.0, 128.0, (1.0, 0.97, 0.90))
    area("Bilateral_Wall_Wash", (0.45, 0.35, 3.70), (26, 0, 0), 3.8, 1.1, 92.0, (1.0, 0.97, 0.90))
    area("Bilateral_Press_Front", (-0.35, -3.40, 2.40), (62, 0, 0), 2.6, 1.3, 62.0, (1.0, 0.98, 0.94))
    area("Bilateral_Table_Rake", (-2.65, -2.10, 1.85), (72, 0, -48), 1.4, 1.0, 52.0, (1.0, 0.98, 0.93))
    area("Bilateral_Flag_BackFill", (0.0, 2.12, 1.75), (-82, 0, 0), 4.2, 1.4, 30.0, (1.0, 0.97, 0.91))


def _export_bilateral_glbs(col: bpy.types.Collection) -> dict:
    os.makedirs(PART_DIR, exist_ok=True)
    meshes = [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0]

    def _join(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.data = o.data.copy()
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        m_o = bpy.context.view_layer.objects.active
        m_o.name = name
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        return m_o

    # Partition into 4 clean square 1024x1024 quadrants in a 2048px 96-spp Cycles GI lightmap (16x cleaner mouldings, no noise!):
    #   Q0: walls_trim (Bilateral_Damask_Walls + Bilateral_Wall_Trim_Door -> silky-clean mouldings & soft shadows.)
    #   Q1: table_carpet (Bilateral_Blue_Table + Bilateral_Doral_Carpet -> crisp vertical tablecloth folds & floor shade.)
    #   Q2: flags_group (ONLY the 4 UV-mapped solidified cloth flags! Keep UV-less brass poles in Q3 so flag UV0 stays 100% intact.)
    #   Q3: props_group (brass flag poles, G20 seal, Presidential Seal, INDIA/US plates, cream leather chairs, press chairs, folders)
    q_walls = [o for o in meshes if o.name in ("Bilateral_Damask_Walls", "Bilateral_Wall_Trim_Door")]
    q_table = [o for o in meshes if o.name in ("Bilateral_Blue_Table", "Bilateral_Doral_Carpet")]
    q_flags = [o for o in meshes if o.name.startswith("Flag_") and not o.name.endswith("_Pole")]
    q_props = [o for o in meshes if o not in q_walls and o not in q_table and o not in q_flags]

    # Put UV-mapped objects FIRST in each join so Blender ALWAYS keeps UVMap as active UV0 on the joined mesh.
    q_walls.sort(key=lambda o: 0 if len(o.data.uv_layers) > 0 else 1)
    q_table.sort(key=lambda o: 0 if len(o.data.uv_layers) > 0 else 1)
    q_props.sort(key=lambda o: 0 if len(o.data.uv_layers) > 0 else 1)

    m_walls = _join(q_walls, "Bilateral_Q0_WallsTrim")
    m_table = _join(q_table, "Bilateral_Q1_TableCarpet")
    m_flags = _join(q_flags, "Bilateral_Q2_Flags")
    m_props = _join(q_props, "Bilateral_Q3_Props")
    quad_objs = [m_walls, m_table, m_flags, m_props]

    # Bake 2048px 2048-spp OIDN (albedo+normal) 8px-padded Cycles GI lightmap (silky denoised mouldings & tablecloth folds.)
    lm_carrier = bake_venue_gi_lightmap(
        quad_objs,
        os.path.join(SOURCE_DIR, "bilateral-tex", "bilateral_lm_gi.png"),
        bpy.context.scene.collection,
        res=2048,
        samples=2048,
        margin=8,
        img_name="BilateralLmGi",
    )

    info = {
        "part": PART_ID,
        "origin_gltf": [0.0, 0.0, 0.0],
        "spec": os.path.join(PARTS_ROOT, "bilateral-spec.json"),
        "lods": {},
        "sources": "the photo (14-pt PnP 4.94px RMS) + photo-rectified carpet + 2048px 96spp 4-quadrant Cycles GI",
    }
    for lod_name, ratio in (("near", 1.0), ("mid", 0.50), ("far", 0.22)):
        dups = []
        for qo in quad_objs:
            dup = qo.copy()
            dup.data = qo.data.copy()
            bpy.context.scene.collection.objects.link(dup)
            if ratio < 0.99 and qo != m_walls:
                mod = dup.modifiers.new("Decimate", type="DECIMATE")
                mod.ratio = ratio
                mod.delimit = {"UV"}
                bpy.context.view_layer.objects.active = dup
                bpy.ops.object.modifier_apply(modifier=mod.name)
            dup.data.validate(verbose=False)
            dups.append(dup)
        exp_objs = dups + [lm_carrier]
        tris = 0
        for eo in exp_objs:
            bm = bmesh.new()
            bm.from_mesh(eo.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris += len(bm.faces)
            bm.free()

        bpy.ops.object.select_all(action="DESELECT")
        for eo in exp_objs:
            eo.select_set(True)
        bpy.context.view_layer.objects.active = dups[0]
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=80,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | tris={tris} | {size_kb} KB")
        for d in dups:
            mt = d.data
            bpy.data.objects.remove(d, do_unlink=True)
            bpy.data.meshes.remove(mt, do_unlink=True)

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    carpet_path = os.path.join(BTEX_DIR, "bilateral-carpet-photo.png")
    if not os.path.exists(carpet_path):
        carpet_path = os.path.join(BTEX_DIR, "bilateral-carpet.png")
    mats = {
        "carpet": _img_mat("Bilateral_Carpet", carpet_path, rough=0.92, nor_folder="fabric_pattern_07", nor_strength=0.14, nor_scale=18.0),
        "damask_wall": _img_mat("Bilateral_Damask", os.path.join(BTEX_DIR, "bilateral-damask-wall.png"), rough=0.84, nor_folder="white_plaster_02", nor_strength=0.06, nor_scale=3.0),
        "g20_seal": _img_mat("Bilateral_G20_Seal", os.path.join(BTEX_DIR, "bilateral-seal-g20.png"), rough=0.42, metal=0.08),
        "pres_seal": _img_mat("Bilateral_Pres_Seal", os.path.join(BTEX_DIR, "bilateral-pres-seal.png"), rough=0.48, metal=0.0),
        "flag_US": _img_mat("Bilateral_Flag_US", os.path.join(BTEX_DIR, "bilateral-flag-US.png"), rough=0.82, nor_folder="fabric_pattern_07", nor_strength=0.12, nor_scale=14.0),
        "flag_IN": _img_mat("Bilateral_Flag_IN", os.path.join(BTEX_DIR, "bilateral-flag-IN.png"), rough=0.82, nor_folder="fabric_pattern_07", nor_strength=0.12, nor_scale=14.0),
        "plate_IN": _img_mat("Bilateral_Plate_IN", os.path.join(BTEX_DIR, "bilateral-plate-IN.png"), rough=0.58, metal=0.0),
        "plate_US": _img_mat("Bilateral_Plate_US", os.path.join(BTEX_DIR, "bilateral-plate-US.png"), rough=0.58, metal=0.0),
        "trim_white": _solid_mat("Bilateral_Trim_White", (0.89, 0.88, 0.84), rough=0.42),
        # Calm, darker photographic banquet royal blue (renders ~rgb[25,85,150] in light, no canvas noise.)
        "royal_cloth": _solid_mat("Bilateral_Royal_Cloth", (0.015, 0.095, 0.295), rough=0.86),
        "cream_leather": _solid_mat("Bilateral_Cream_Leather", (0.76, 0.72, 0.66), rough=0.48, nor_folder="leather_white", nor_strength=0.18, nor_scale=5.0),
        "wood_base": _solid_mat("Bilateral_Wood_Base", (0.16, 0.085, 0.045), rough=0.34, nor_folder="wood_table_worn", nor_strength=0.22, nor_scale=2.5),
        "brass": make_metal("Bilateral_Brass", (0.86, 0.68, 0.25), metallic=0.92, roughness=0.22),
        "gold_frame": make_metal("Bilateral_Gold_Frame", (0.78, 0.62, 0.24), metallic=0.84, roughness=0.28),
    }

    col = bpy.data.collections.new("Venue_BilateralRoom")
    scene.collection.children.link(col)
    _build_room_shell_and_door(col, mats)
    _build_bilateral_furniture(col, mats)
    _setup_bilateral_lighting(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT}")

    # Render Cycles Metal GPU from EXACT 14-point PnP camera (1280x853 matching the photo.)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = int(os.environ.get("SAMPLES", "80"))
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 853
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.05

    cd = bpy.data.cameras.new("Cam_Bilateral_PnP")
    cd.lens = CAM_LENS
    cd.sensor_width = 36.0
    co = bpy.data.objects.new("Cam_Bilateral_PnP", cd)
    co.location = CAM_POS
    cyw, syw = math.cos(CAM_YAW), math.sin(CAM_YAW)
    cp, sp = math.cos(CAM_PITCH), math.sin(CAM_PITCH)
    cr, sr = math.cos(CAM_ROLL), math.sin(CAM_ROLL)
    fwd = Vector((syw * cp, cyw * cp, sp))
    r0 = Vector((cyw, -syw, 0.0))
    u0 = r0.cross(fwd)
    right = r0 * cr + u0 * sr
    up = -r0 * sr + u0 * cr
    co.rotation_euler = Matrix((
        (right.x, up.x, -fwd.x, 0.0),
        (right.y, up.y, -fwd.y, 0.0),
        (right.z, up.z, -fwd.z, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    )).to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
        out_img = os.path.join(RENDERS_DIR, "bilateral-r7-cycles.png")
        scene.render.filepath = out_img
        bpy.ops.render.render(write_still=True)
        print("RENDERED", out_img)

    if os.environ.get("RENDER_ONLY") == "1":
        return

    info = _export_bilateral_glbs(col)
    print("BILATERAL_EXPORT_DONE", json.dumps(info["lods"]))


if __name__ == "__main__":
    main()
