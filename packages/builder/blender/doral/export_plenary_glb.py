"""Bake Cycles Metal GPU AO/shade and export glTF 2.0 WebP+Meshopt LODs (near, mid, far) for venue-plenary-hall.

Outputs to:
  $DORAL_PARTS/venue-plenary-hall/
    - venue-plenary-hall-near.glb
    - venue-plenary-hall-mid.glb
    - venue-plenary-hall-far.glb
    - sheet.json
    - plenary-spec.json  (exact glTF coords for all 39 seats, room bounds, camera & warm broadcast light spec)

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/export_plenary_glb.py
"""

from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import json
import math
from build_plenary_hall import SEAT_PLATE_INDICES, SEAT_START_ANGLE, _seat_angles
from glb_precision import keep_fine_positions
from mathutils.kdtree import KDTree
from plenary_real_size import TABLE_DROP, hall_point, lights_to_real_size
from venue_lightmap import bake_venue_gi_lightmap
from plenary_glb_materials import (
    BLEND_IN, COUNTRIES, PARTS_ROOT, PART_DIR, PART_ID,
    SEATS_PART_ID, TEX_CACHE, _convert_materials_for_gltf, _drop_unseen_sides, _hang_flat,
    _join_objects,
)


def _bake_cycles_ao(objs: list[bpy.types.Object], neutral_white_objs: list[bpy.types.Object]) -> None:
    """Bake real Cycles Metal GPU AO into vertex colors for architectural shade; keep signage crisp white."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = 24
    scene.render.bake.target = "VERTEX_COLORS"
    scene.render.bake.margin = 2

    if scene.world is None:
        scene.world = bpy.data.worlds.new("AO_World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    for obj in objs:
        mesh = obj.data
        ca = mesh.color_attributes.get("Col") or mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        mesh.color_attributes.active_color = ca
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.bake(type="AO")
            # Lift dark shadows gently (0.48..1.0) with warm ballroom cream bounce
            for item in ca.data:
                v = 0.48 + 0.52 * item.color[0]
                item.color = (min(1.0, v * 1.01), min(1.0, v * 0.99), min(1.0, v * 0.96), 1.0)
            print(f"BAKED Cycles AO -> {obj.name} ({len(mesh.polygons)} polys)")
        except Exception as e:
            print(f"WARN AO bake skipped on {obj.name}: {e}")

    for obj in neutral_white_objs:
        mesh = obj.data
        ca = mesh.color_attributes.get("Col") or mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        mesh.color_attributes.active_color = ca
        for item in ca.data:
            item.color = (1.0, 1.0, 1.0, 1.0)


def _light_edges_like_faces(obj: bpy.types.Object) -> None:
    """The rims of raised signs are narrower than a light texel: they take the light of the face beside them."""
    mesh, light = obj.data, obj.data.uv_layers["UVMap_Light"].data
    signs = {i for i, m in enumerate(mesh.materials) if m.name.startswith(("Plenary_Sign_", "Plenary_Letters_", "Plenary_Star_Pearl"))}
    rims = [p for p in mesh.polygons if p.material_index in signs and p.normal.y * math.copysign(1.0, p.center.y) > -0.9]
    hidden = {p.index for p in rims}
    fronts = [p for p in mesh.polygons if p.material_index in signs and p.index not in hidden]
    tree = KDTree(sum(len(p.loop_indices) for p in fronts))
    for p in fronts:
        for li in p.loop_indices:
            tree.insert(mesh.vertices[mesh.loops[li].vertex_index].co, li)
    tree.balance()
    for p in rims:
        uv = light[tree.find(p.center)[1]].uv.copy()
        for li in p.loop_indices:
            light[li].uv = uv


def _export_lods(
    arch_obj: bpy.types.Object,
    signage_objs: list[bpy.types.Object],
    lm_carrier: bpy.types.Object,
    ratios: tuple[float, float, float] = (1.0, 0.38, 0.14),
    part_id: str = PART_ID,
) -> dict:
    part_dir = os.path.join(PARTS_ROOT, part_id)
    os.makedirs(part_dir, exist_ok=True)
    info = {
        "part": part_id,
        "origin_gltf": [0.0, 0.0, 0.0],
        "room_bounds_gltf_m": {"x": [-11.1, 11.1], "y": [0.0, 3.57], "z": [-7.32, 6.9]},
        "table_oval_m": {"rx": 7.2, "rz": 3.48, "width": 0.84, "top_y": 0.725, "seats": 39},
        "lods": {},
        "sources": "Legends Ballroom the resort + summit TV pictures + Poly Haven CC0 2K PBR scans + Cycles GI lightmap",
    }

    for lod_name, ratio in zip(("near", "mid", "far"), ratios):
        bpy.ops.object.select_all(action="DESELECT")
        dup_arch = arch_obj.copy()
        dup_arch.data = arch_obj.data.copy()
        bpy.context.scene.collection.objects.link(dup_arch)

        dup_sigs = []
        for s_obj in signage_objs:
            ds = s_obj.copy()
            ds.data = s_obj.data.copy()
            bpy.context.scene.collection.objects.link(ds)
            dup_sigs.append(ds)

        if ratio < 0.99:
            mod = dup_arch.modifiers.new("Decimate", type="DECIMATE")
            mod.ratio = ratio
            mod.delimit = {"UV"}
            bpy.context.view_layer.objects.active = dup_arch
            bpy.ops.object.modifier_apply(modifier=mod.name)
            if lod_name == "far":
                for ds in dup_sigs:
                    mod2 = ds.modifiers.new("Decimate", type="DECIMATE")
                    mod2.ratio = 0.55
                    mod2.delimit = {"UV"}
                    bpy.context.view_layer.objects.active = ds
                    bpy.ops.object.modifier_apply(modifier=mod2.name)

        dup_arch.data.validate(verbose=False)
        for ds in dup_sigs:
            ds.data.validate(verbose=False)

        parts = [dup_arch, *dup_sigs]
        tris = 0
        for d in parts:
            bm = bmesh.new()
            bm.from_mesh(d.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris += len(bm.faces)
            bm.free()

        bpy.ops.object.select_all(action="DESELECT")
        for d in parts:
            d.select_set(True)
        lm_carrier.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]

        glb_path = os.path.join(part_dir, f"{part_id}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=90,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {part_id}-{lod_name}.glb | tris={tris} | {size_kb} KB")

        for d in parts:
            mt = d.data
            bpy.data.objects.remove(d, do_unlink=True)
            bpy.data.meshes.remove(mt, do_unlink=True)

    with open(os.path.join(part_dir, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info


def _write_plenary_spec() -> None:
    """Write exact glTF seat table, camera, and warm broadcast lighting spec for people (g20) & nature (feat/g20-scene)."""
    # Enriched per-seat coordinates for people agent (g20.log): exact chair cushion, table rim, nameplate, mic & hands.
    rx, ry = 12.0, 5.8
    angles = _seat_angles(rx, ry, 39, SEAT_START_ANGLE)
    seats = []
    for k, a in enumerate(angles):
        ca, sa = math.cos(a), math.sin(a)
        nx, ny = ca / rx, sa / ry
        nl = math.hypot(nx, ny)
        nx /= nl
        ny /= nl
        # Tangent vector pointing to leader's RIGHT (local +X in Blender -> (-ny, +nx) in Blender XY.)
        tx, ty = ny, -nx
        ox, oy = rx * ca, ry * sa
        # Convert Blender (x, y, z) -> glTF (x, z, -y)
        def b2g(bx: float, by: float, bz: float) -> list[float]:
            p = hall_point((bx, by, bz))
            return [round(p.x, 4), round(p.z - (TABLE_DROP if bz > 0.62 else 0.0), 4), round(-p.y, 4)]

        cx_b, cy_b = ox + nx * 0.54, oy + ny * 0.54
        ax_b, ay_b = ox + nx * 2.15, oy + ny * 2.15
        # Seat props origin is 0.54m inward from outer rim; nameplate sits +0.24m further inward (+0.78m from outer rim)
        sp_x, sp_y = ox - nx * 0.54, oy - ny * 0.54
        plate_x, plate_y = sp_x - nx * 0.24, sp_y - ny * 0.24
        mic_bx, mic_by = sp_x - nx * 0.10 - tx * 0.20, sp_y - ny * 0.10 - ty * 0.20
        folder_x, folder_y = sp_x + nx * 0.20 + tx * 0.04, sp_y + ny * 0.20 + ty * 0.04
        inner_x, inner_y = ox - nx * 1.40, oy - ny * 1.40
        plate_idx = SEAT_PLATE_INDICES[k % len(SEAT_PLATE_INDICES)]
        yaw_gltf = math.atan2(-nx, ny)
        seats.append({
            "seatIndex": k,
            "country": COUNTRIES[plate_idx],
            "rim_gltf": b2g(ox, oy, 0.75),
            "table_inner_rim_gltf": b2g(inner_x, inner_y, 0.75),
            "chair_gltf": b2g(cx_b, cy_b, 0.0),
            "chair_seat_top_gltf": b2g(cx_b - nx * 0.03, cy_b - ny * 0.03, 0.50),
            "chair_backrest_gltf": b2g(cx_b + nx * 0.21, cy_b + ny * 0.21, 0.82),
            "aide_chair_gltf": b2g(ax_b, ay_b, 0.0),
            "nameplate_center_gltf": b2g(plate_x, plate_y, 0.835),
            "nameplate_size_m": [0.336, 0.085, 0.043],
            "mic_base_gltf": b2g(mic_bx, mic_by, 0.76),
            "folder_center_gltf": b2g(folder_x, folder_y, 0.766),
            "hand_rest_left_gltf": b2g(ox - nx * 0.22 - tx * 0.16, oy - ny * 0.22 - ty * 0.16, 0.755),
            "hand_rest_right_gltf": b2g(ox - nx * 0.22 + tx * 0.16, oy - ny * 0.22 + ty * 0.16, 0.755),
            "facing_inward_gltf": [round(-nx, 4), 0.0, round(ny, 4)],
            "facing_yaw_rad_gltf": round(yaw_gltf, 5),
        })

    spec = {
        "specVersion": "g20-plenary-hall.v3",
        "partDir": PART_DIR,
        "coordFrame": "glTF Y-up meters; origin [0,0,0] = center of 39-seat oval on navy ballroom carpet; -Z = North stage wall (G20 MIAMI 2026); +X = East (right G20 column + KR/MX/NL flags).",
        "builderWorld": {
            "landmark": "Legends Ballroom",
            "origin_units": [-156.6333, 0.335, 102.0583],
            "scale_units_per_m": 0.4166666667,
            "camera_wh_eye_pos_units": [-156.7792, 0.8142, 103.5375],
            "camera_wh_eye_target_units": [-156.225, 0.910, 99.6417],
        },
        "roomBoundsGltf": {"x": [-11.1, 11.1], "y": [0.0, 3.57], "z": [-7.32, 6.9]},
        "tableOval": {"rx": 7.2, "rz": 3.48, "width": 0.84, "topY": 0.725, "seatCount": 39},
        "cameraPhotoEye": {
            "pos_gltf": [0.2461, 1.1416, 1.6605],
            "target_gltf": [0.4867, 0.9689, -4.3322],
            "lens_mm_ff": 52.0,
            "vFov_deg": 22.04,
            "aspect": "16:9",
        },
        "lighting": {
            "mood": "Brighter warm 3400K broadcast ballroom (well-lit delegate faces + warm grey pleated curtains + full-color flags)",
            "keyColorHex": "#ffe8dc",
            "fillColorHex": "#ffeadf",
            "ambientColorHex": "#efe0dc",
            "toneMapping": "AgXToneMapping",
            "exposure": 1.12,
        },
        "seats": seats,
    }
    with open(os.path.join(PART_DIR, "plenary-spec.json"), "w") as f:
        json.dump(spec, f, indent=2)
    print("WROTE", os.path.join(PART_DIR, "plenary-spec.json"))


def _setup_plenary_gi_bake_lights() -> None:
    """Use the EXACT SAME calibrated physical summit broadcast light rig from build_plenary_hall.py
    so the baked 2048px Cycles GI lightmap matches Cycles Ground Truth 1:1 (ground truth render method)!
    """
    from build_plenary_hall import _setup_warm_ballroom_lighting
    scene = bpy.context.scene
    for obj in [o for o in list(scene.objects) if o.type == "LIGHT"]:
        bpy.data.objects.remove(obj, do_unlink=True)
    _setup_warm_ballroom_lighting(scene)
    # Smooth warm ceiling & doorway fill near West VIP doorway (Stop 8) and South entrance so walls/ceiling bake blotch-free.
    for name, loc, sx, sy, energy in [
        ("Plenary_WestDoor_Fill", (-16.2, 0.0, 4.1), 3.0, 3.0, 260.0),
        ("Plenary_Ceil_Fill_W", (-9.0, 0.0, 4.6), 5.0, 5.0, 180.0),
        ("Plenary_Ceil_Fill_E", (9.0, 0.0, 4.6), 5.0, 5.0, 180.0),
    ]:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = (1.0, 0.95, 0.89)
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        scene.collection.objects.link(lo)
    lights_to_real_size(scene)


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=BLEND_IN)
    _convert_materials_for_gltf()

    col = bpy.data.collections["Venue_PlenaryHall"]

    # Four light tiles for the hall: room, stage wall, tables with curtains, and signs with flags and lamps. The chairs and table
    # settings only throw their shade here. They are a file of their own with their own light, so that they can be
    # replaced without a new bake of the hall
    def pick(*names: str) -> list[bpy.types.Object]:
        return [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0 and o.name.startswith(names)]

    _drop_unseen_sides(bpy.data.objects["Plenary_Ballroom_Shell"])
    shell_merged = _join_objects(pick("Plenary_Ballroom_Shell", "Plenary_Press_Riser"), "Plenary_Room_Shell")
    stage_merged = _join_objects(pick("Plenary_Stage_Wall", "Stage_G20_Column"), "Plenary_Stage_Wall_Columns")
    furn_merged = _join_objects(pick("Plenary_Main_Oval", "Plenary_Inner_", "Curtain_"), "Plenary_Architecture_Furniture")
    signs_merged = _join_objects(pick("Stage_Text_", "Stage_Star_", "Stage_Sign_", "Stage_Column_Sign_", "Flag_", "Plenary_Ballroom_Fixtures"), "Plenary_Signage")
    keep_fine_positions()

    # 2048px 2048-spp OIDN (albedo+normal) 8px-padded Cycles GI lightmap (no ceiling or doorway clouds.)
    _setup_plenary_gi_bake_lights()
    depths = _hang_flat(furn_merged)
    lm_carrier = bake_venue_gi_lightmap(
        [shell_merged, stage_merged, furn_merged, signs_merged],
        os.path.join(TEX_CACHE, "plenary_lm_gi.png"),
        bpy.context.scene.collection,
        res=2048,
        samples=1024,
        margin=8,
        img_name="PlenaryLmGi",
        noise=0.004,
    )
    for v, y in depths:
        furn_merged.data.vertices[v].co.y = y

    _light_edges_like_faces(signs_merged)
    info = _export_lods(furn_merged, [shell_merged, stage_merged, signs_merged], lm_carrier, ratios=(1.0, 0.45, 0.18))
    bpy.data.materials.remove(lm_carrier.data.materials[0])
    bpy.data.objects.remove(lm_carrier, do_unlink=True)

    chairs_merged = _join_objects(pick("Chair_", "AideDesk_"), "Plenary_Chairs")
    settings_merged = _join_objects(pick("SeatProps_"), "Plenary_Settings")
    seat_carrier = bake_venue_gi_lightmap(
        [chairs_merged, settings_merged],
        os.path.join(TEX_CACHE, "plenary_seats_lm_gi.png"),
        bpy.context.scene.collection,
        res=2048,
        samples=768,
        margin=8,
        img_name="PlenarySeatsLmGi",
    )
    _export_lods(chairs_merged, [settings_merged], seat_carrier, ratios=(1.0, 0.45, 0.18), part_id=SEATS_PART_ID)
    _write_plenary_spec()
    print("PLENARY_EXPORT_DONE", json.dumps(info["lods"]))

    # Mechanical & visual verification: re-import venue-plenary-hall-near.glb into a clean scene & render summit eye view.
    if os.environ.get("VERIFY_GLB", "0") == "1":
        from build_plenary_hall import _configure_cycles, _create_camera, _setup_warm_ballroom_lighting
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(PART_DIR, f"{PART_ID}-near.glb"))
        sc = bpy.context.scene
        _setup_warm_ballroom_lighting(sc)
        _configure_cycles(sc, samples=48)
        sc.camera = _create_camera(sc, "Cam_GLB_Verify", (-0.35, -3.55, 1.15), (0.98, 5.80, 1.38), 66.0)
        verify_out = os.path.join(PART_DIR, "glb-verify-eye.png")
        sc.render.filepath = verify_out
        bpy.ops.render.render(write_still=True)
        print("VERIFIED_GLB_RENDER", verify_out)


if __name__ == "__main__":
    main()
