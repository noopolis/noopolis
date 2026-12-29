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

import json
import math
import os
import sys
import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import PBR_ROOT
from build_plenary_hall import SEAT_PLATE_INDICES, SEAT_START_ANGLE, _seat_angles
from glb_precision import keep_fine_positions
from plenary_real_size import HALL_SCALE, TABLE_DROP, hall_point, lights_to_real_size
from venue_lightmap import bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
BLEND_IN = os.path.join(SOURCE_DIR, "doral-plenary-hall.blend")
TEX_CACHE = os.path.join(SOURCE_DIR, "baked-tex-plenary")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-plenary-hall"
SEATS_PART_ID = "venue-plenary-seats"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)

COUNTRIES = [
    "UNITED STATES", "CHINA", "UNITED KINGDOM", "TURKIYE",
    "AFRICAN UNION", "ARGENTINA", "AUSTRALIA", "BRAZIL",
    "CANADA", "EUROPEAN UNION", "FRANCE", "GERMANY",
    "INDIA", "INDONESIA", "ITALY", "JAPAN",
    "MEXICO", "RUSSIA", "SAUDI ARABIA", "SOUTH KOREA",
    "ARMENIA", "AZERBAIJAN", "EGYPT", "FINLAND",
    "IRELAND", "KAZAKHSTAN", "KENYA", "NETHERLANDS",
    "NIGERIA", "NORWAY", "POLAND", "QATAR",
    "SINGAPORE", "SPAIN", "SWITZERLAND", "UAE",
    "UZBEKISTAN", "VIETNAM", "UNITED NATIONS", "WORLD BANK",
]

# Scanned PBR materials calibrated for Cycles GI lightmap multiplication (cream chairs, warm taupe curtain.)
# Note: Plenary_Walnut & Plenary_Walnut_Apron use crisp authored walnut-grain.png directly (preserved below!).
GLTF_SCANNED_SPECS: dict[str, dict] = {
    "Plenary_Walnut_Dark": {"folder": "wood_table_worn", "size": 256, "tint": (0.14, 0.068, 0.038), "mix": 0.72, "rough": 0.42, "nor": 0.28, "coat": 0.0},
    "Plenary_Cream_Leather": {"folder": "leather_white", "size": 512, "tint": (0.845, 0.655, 0.66), "mix": 0.76, "rough": 0.46, "nor": 0.26, "coat": 0.0},
    "Plenary_Ivory_Wall": {"folder": "white_plaster_02", "size": 512, "tint": (0.79, 0.675, 0.70), "mix": 0.88, "rough": 0.86, "nor": 0.10, "coat": 0.0},
    "Plenary_Ceiling_White": {"folder": "white_plaster_02", "size": 512, "tint": (0.86, 0.84, 0.80), "mix": 0.88, "rough": 0.86, "nor": 0.10, "coat": 0.0},
    "Plenary_Taupe_Curtain": {"folder": "white_plaster_02", "picture": "curtain-pleat.png", "nor_folder": "fabric_pattern_07", "size": 512, "rough": 0.86, "nor": 0.65, "coat": 0.0},
    "Plenary_Base_Oak": {"folder": "wood_table_worn", "size": 256, "tint": (0.62, 0.52, 0.44), "mix": 0.78, "rough": 0.70, "nor": 0.12, "coat": 0.0},
    "Plenary_Folder_Leather": {"folder": "leather_white", "size": 256, "tint": (0.06, 0.05, 0.045), "mix": 0.88, "rough": 0.44, "nor": 0.25, "coat": 0.0},
}

# Authored image-texture materials whose TEX_IMAGE -> Base Color link MUST be preserved verbatim
PRESERVE_IMAGE_MAT_PREFIXES = (
    "Plenary_Stage_Backdrop", "Plenary_Column_G20", "Plenary_Nameplates_Atlas",
    "Plenary_Flag_", "Plenary_Walnut", "Plenary_Walnut_Apron",
    "Plenary_Navy_Carpet", "Plenary_Summit_Screen",
)


def _prepare_tinted_image(src_path: str, dst_path: str, size: int, tint: tuple[float, float, float], mix: float, is_color: bool) -> str:
    if is_color:
        dst_path = dst_path.replace(".png", "_" + "_".join(f"{c:g}" for c in (*tint, mix)) + ".png")
    if os.path.exists(dst_path) and os.path.getsize(dst_path) > 512:
        return dst_path
    img = bpy.data.images.load(src_path, check_existing=False)
    img.scale(size, size)
    if is_color:
        px = list(img.pixels[:])
        tr, tg, tb = tint
        imix = 1.0 - mix
        for i in range(0, len(px), 4):
            px[i] = min(1.0, px[i] * imix + tr * mix)
            px[i + 1] = min(1.0, px[i + 1] * imix + tg * mix)
            px[i + 2] = min(1.0, px[i + 2] * imix + tb * mix)
        img.pixels.foreach_set(px)
    img.filepath_raw = dst_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return dst_path


def _pleat_picture(path: str) -> str:
    """One curtain pleat from side to side: bright where it bulges into the room, dark in the valley, with woven threads."""
    size = 512
    side = (np.arange(size) + 0.5) / size
    bulge = 0.5 - 0.5 * np.sin(side * 2 * math.pi)
    rng = np.random.default_rng(6)
    threads = 1.0 + 0.035 * rng.standard_normal((1, size)) + 0.030 * rng.standard_normal((size, 1)) + 0.025 * rng.standard_normal((size, size))
    cloth = (0.70 + 0.52 * bulge ** 1.2)[None, :] * threads
    px = np.ones((size, size, 4), np.float32)
    px[:, :, :3] = np.clip(cloth[:, :, None] * np.array([0.462, 0.372, 0.335]), 0, 1)
    img = bpy.data.images.new("Curtain_Pleat", size, size)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    bpy.data.images.remove(img)
    return path


def _hang_flat(obj: bpy.types.Object) -> list[tuple[int, float]]:
    """Pull the pleats flat for the light bake, a pleat is only a few texels wide, and give back their true depths."""
    mesh = obj.data
    cloth = {i for i, m in enumerate(mesh.materials) if m.name == "Plenary_Taupe_Curtain"}
    depths = [(v, mesh.vertices[v].co.y) for v in sorted({v for p in mesh.polygons if p.material_index in cloth for v in p.vertices})]
    for v, _ in depths:
        mesh.vertices[v].co.y = 9.35 * HALL_SCALE
    return depths


def _convert_materials_for_gltf() -> None:
    os.makedirs(TEX_CACHE, exist_ok=True)
    for mname, spec in GLTF_SCANNED_SPECS.items():
        mat = bpy.data.materials.get(mname)
        if mat is None:
            continue
        folder = os.path.join(PBR_ROOT, spec["folder"])
        nor_folder = os.path.join(PBR_ROOT, spec.get("nor_folder", spec["folder"]))
        sz = spec["size"]
        diff_src = os.path.join(folder, "diff.jpg")
        nor_src = os.path.join(nor_folder, "nor_gl.jpg")
        rough_src = os.path.join(nor_folder, "rough.jpg")

        diff_out = _pleat_picture(os.path.join(TEX_CACHE, spec["picture"])) if "picture" in spec else _prepare_tinted_image(diff_src, os.path.join(TEX_CACHE, f"{mname}_diff.png"), sz, spec["tint"], spec["mix"], True)
        nor_out = _prepare_tinted_image(nor_src, os.path.join(TEX_CACHE, f"{mname}_nor.png"), sz, (1, 1, 1), 0.0, False) if os.path.exists(nor_src) else None
        rough_out = _prepare_tinted_image(rough_src, os.path.join(TEX_CACHE, f"{mname}_rough.png"), sz, (1, 1, 1), 0.0, False) if os.path.exists(rough_src) else None

        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = spec["rough"]
        if "Coat Weight" in bsdf.inputs and spec["coat"] > 0.0:
            bsdf.inputs["Coat Weight"].default_value = spec["coat"]
            bsdf.inputs["Coat Roughness"].default_value = 0.22
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        n_diff = nt.nodes.new("ShaderNodeTexImage")
        n_diff.image = bpy.data.images.load(diff_out, check_existing=True)
        n_diff.image.colorspace_settings.name = "sRGB"
        nt.links.new(n_diff.outputs["Color"], bsdf.inputs["Base Color"])

        if rough_out:
            n_r = nt.nodes.new("ShaderNodeTexImage")
            n_r.image = bpy.data.images.load(rough_out, check_existing=True)
            n_r.image.colorspace_settings.name = "Non-Color"
            nt.links.new(n_r.outputs["Color"], bsdf.inputs["Roughness"])

        if nor_out:
            n_n = nt.nodes.new("ShaderNodeTexImage")
            n_n.image = bpy.data.images.load(nor_out, check_existing=True)
            n_n.image.colorspace_settings.name = "Non-Color"
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = spec["nor"]
            nt.links.new(n_n.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Clean glTF glossy cobalt glass & clear glass (no heavy WebGL transmission pass needed.)
    cobalt = bpy.data.materials.get("Plenary_Cobalt_Bottle")
    if cobalt:
        nt = cobalt.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = (0.03, 0.14, 0.72, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.18
        bsdf.inputs["Roughness"].default_value = 0.06
        bsdf.inputs["Alpha"].default_value = 0.86
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        if hasattr(cobalt, "blend_method"):
            cobalt.blend_method = "BLEND"

    cglass = bpy.data.materials.get("Plenary_Clear_Glass")
    if cglass:
        nt = cglass.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = (0.86, 0.92, 0.96, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.05
        bsdf.inputs["Alpha"].default_value = 0.35
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        if hasattr(cglass, "blend_method"):
            cglass.blend_method = "BLEND"

    # Keep cloth/metal/emissive materials clean for glTF; NEVER unlink authored image textures.
    for mat in bpy.data.materials:
        if mat.name in GLTF_SCANNED_SPECS or mat.name in ("Plenary_Cobalt_Bottle", "Plenary_Clear_Glass"):
            continue
        if mat.name.startswith(PRESERVE_IMAGE_MAT_PREFIXES):
            continue
        if not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        for inp_name in ("Base Color", "Roughness", "Normal"):
            inp = bsdf.inputs.get(inp_name)
            if inp and inp.is_linked:
                for lk in list(inp.links):
                    mat.node_tree.links.remove(lk)


def _apply_world_box_uv_if_needed(obj: bpy.types.Object, tex_density: float = 0.55) -> None:
    """Apply world-scale box UVs ONLY to faces that lack authored signage/flag/nameplate UVs."""
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh) or len(mesh.polygons) == 0:
        return
    # Skip objects whose UVs are authored (stage wall, columns, flags, walnut tables, curtains, ballroom shell/fixtures)
    if any(k in obj.name for k in ("Stage_Wall", "G20_Column", "Flag_", "Oval_Table", "Peninsula_Tables", "Curtain_", "Ballroom_Shell", "Ballroom_Fixtures", "Stage_Sign_")):
        return
    # On SeatProps, preserve mat_idx == 0 (Plenary_Nameplates_Atlas) UVs verbatim.
    is_seat_props = obj.name.startswith("SeatProps_")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    mw = obj.matrix_world
    for f in bm.faces:
        if is_seat_props and f.material_index == 0:
            continue
        n = (mw.to_3x3() @ f.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            wp = mw @ loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (wp.x * tex_density, wp.y * tex_density)
            elif ax >= ay:
                loop[uv_layer].uv = (wp.y * tex_density, wp.z * tex_density)
            else:
                loop[uv_layer].uv = (wp.x * tex_density, wp.z * tex_density)
    bm.to_mesh(mesh)
    bm.free()


def _drop_unseen_sides(room: bpy.types.Object) -> None:
    """Outer and buried sides of the room boxes take half of the light picture and nobody can see them."""
    bm = bmesh.new()
    bm.from_mesh(room.data)
    bm.normal_update()
    tree = BVHTree.FromBMesh(bm)

    def seen(f: bmesh.types.BMFace) -> bool:
        a = f.verts[0].co
        for b, c in zip(f.verts[1:], f.verts[2:]):
            for i in range(12):
                for j in range(12 - i):
                    p = a + (b.co - a) * ((i + 0.31) / 12) + (c.co - a) * ((j + 0.37) / 12)
                    normal = tree.ray_cast(p + f.normal * 0.001, f.normal)[1]
                    if normal is not None and normal.dot(f.normal) < 0:
                        return True
        return False

    unseen = [f for f in bm.faces if not seen(f)]
    print("UNSEEN_SIDES", len(unseen), "of", len(bm.faces), round(sum(f.calc_area() for f in unseen)), "of", round(sum(f.calc_area() for f in bm.faces)), "m2")
    bmesh.ops.delete(bm, geom=unseen, context="FACES")
    bm.to_mesh(room.data)
    bm.free()


def _join_objects(objs: list[bpy.types.Object], out_name: str) -> bpy.types.Object:
    singles = []
    for o in objs:
        o.data = o.data.copy()
        _apply_world_box_uv_if_needed(o)
        singles.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in singles:
        o.select_set(True)
    bpy.context.view_layer.objects.active = singles[0]
    bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    merged.name = out_name
    merged.data.name = out_name + "_Mesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return merged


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
