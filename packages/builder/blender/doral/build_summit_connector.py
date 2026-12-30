"""Build, GI-bake (Cycles Metal GPU), and export the continuous architectural connectors for the uncut Doral G20 walk:
  1. Sunlit Palm-Lined Limestone & Red-Carpet Promenade (Porte-Cochere -> Welcome Spot)
  2. Grand Doral Interior Summit Corridor (Welcome Spot open double doors -> Plenary Hall South double doors):
       - Warm yellow-cream classically paneled gallery with solid raised mouldings, champagne-gold chair rail & cornice
       - Real PnP-rectified Doral patterned ballroom carpet + 5 wide red-carpeted transition steps down to Plenary level
       - Arched sunlit garden windows on West wall, framed G20 MIAMI 2026 banners on East wall, warm brass wall sconces
       - Open classical mahogany double ballroom doors framing Plenary Hall ahead (zero holes, zero black walls!)
  3. VIP Interior Vestibule (Plenary Hall West double doors -> Bilateral Room Left doorway)
  4. Sunlit Shaded Colonnade Bridge (Bilateral Room Right white door -> Family Terrace upper red-carpeted landing)

All placed in ENTRANCE_ORIGIN local meters (Blender Z-up; glTF export converts to Y-up automatically!).
Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_summit_connector.py
"""

from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import json
from materials import make_emissive, make_metal
from mathutils import Vector
from venue_lightmap import bake_venue_gi_lightmap
from connector_materials import BTEX_DIR, PARTS_ROOT, PART_DIR, PART_ID, TEX_CACHE, _make_img_mat, _make_scan_mat
from connector_geometry import _build_connectors


def _setup_connector_lights(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new("Connector_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.96, 0.88, 1.0)
    bg.inputs["Strength"].default_value = 0.72

    sun = bpy.data.lights.new("Conn_Sun", type="SUN")
    sun.energy = 3.6
    sun.color = (1.0, 0.94, 0.82)
    so = bpy.data.objects.new("Conn_Sun", sun)
    so.rotation_euler = Vector((0.42, 0.56, -0.71)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(so)

    # Warm chandelier & sconce interior pools along the Grand Corridor & VIP Vestibule.
    def add_pt(name: str, loc: tuple[float, float, float], energy: float) -> None:
        ld = bpy.data.lights.new(name, type="POINT")
        ld.energy = energy
        ld.color = (1.0, 0.91, 0.78)
        ld.shadow_soft_size = 0.55
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        scene.collection.objects.link(lo)

    for k in range(6):
        add_pt(f"Corr_Lamp_{k}", (6.0, -62.2 - k * 3.55, 5.45), 185.0)
    add_pt("Vest_Lamp_0", (26.9, -93.5, 4.45), 145.0)
    add_pt("Loggia_Lamp_0", (42.0, -93.5, 4.85), 190.0)


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(PART_DIR, exist_ok=True)

    carpet_p = os.path.join(BTEX_DIR, "bilateral-carpet-photo.png")
    if not os.path.exists(carpet_p):
        carpet_p = os.path.join(BTEX_DIR, "bilateral-carpet.png")
    damask_p = os.path.join(BTEX_DIR, "bilateral-damask-wall.png")
    window_p = os.path.join(BTEX_DIR, "corridor-garden-window.png")

    mats = {
        "cream_wall": _make_img_mat("Conn_Cream_Wall", damask_p, rough=0.84),
        "trim_white": _make_scan_mat("Conn_Trim_White", "white_plaster_02", (0.90, 0.89, 0.85), 0.92, 0.42, 0.06),
        "doral_carpet": _make_img_mat("Conn_Doral_Carpet", carpet_p, rough=0.92),
        "scarlet_carpet": _make_scan_mat("Conn_Scarlet_Carpet", "white_plaster_02", (0.50, 0.006, 0.008), 0.94, 0.94, 0.45, nor_folder="fabric_pattern_07"),
        "walnut_door": _make_scan_mat("Conn_Walnut_Door", "wood_table_worn", (0.20, 0.10, 0.05), 0.74, 0.34, 0.25),
        "brass_gold": make_metal("Conn_Brass_Gold", (0.85, 0.67, 0.26), metallic=0.88, roughness=0.26),
        "limestone_pave": _make_scan_mat("Conn_Limestone", "pavement_02", (0.84, 0.78, 0.68), 0.76, 0.78, 0.24),
        "warm_sconce": make_emissive("Conn_Warm_Sconce", (1.0, 0.88, 0.68), strength=2.2),
        "sky_window": _make_img_mat("Conn_Garden_Window", window_p, rough=0.14),
        "plant_leaf": _make_scan_mat("Conn_Plant_Leaf", "white_plaster_02", (0.045, 0.125, 0.032), 0.90, 0.64, 0.18, nor_folder="fabric_pattern_07"),
        "bench_leather": _make_scan_mat("Conn_Bench_Leather", "leather_white", (0.78, 0.74, 0.67), 0.84, 0.48, 0.20),
    }
    bs_gw = mats["sky_window"].node_tree.nodes["Principled BSDF"]
    td_gw = next(n for n in mats["sky_window"].node_tree.nodes if n.type == "TEX_IMAGE")
    if "Emission Color" in bs_gw.inputs:
        mats["sky_window"].node_tree.links.new(td_gw.outputs["Color"], bs_gw.inputs["Emission Color"])
        bs_gw.inputs["Emission Strength"].default_value = 0.55

    col = bpy.data.collections.new("Venue_SummitConnector")
    scene.collection.children.link(col)
    objs = _build_connectors(col, mats)
    _setup_connector_lights(scene)

    lm_carrier = bake_venue_gi_lightmap(
        objs,
        os.path.join(TEX_CACHE, "connector_lm_gi.png"),
        scene.collection,
        res=2048,
        samples=2048,
        margin=8,
        img_name="ConnectorLmGi",
    )

    info = {"part": PART_ID, "origin_gltf": [0.0, 0.0, 0.0], "lods": {}}
    for lod_name in ("near", "mid", "far"):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs + [lm_carrier]:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=78,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"file": os.path.basename(glb_path), "size_kb": size_kb}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | {size_kb} KB")

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)


if __name__ == "__main__":
    main()
