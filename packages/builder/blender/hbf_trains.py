"""Imports our finished authored train GLBs (sbahn-br481-near.glb, db-ice-3neo-near.glb) at true 1:1 metre scale."""
import math
import os
import bpy
from mathutils import Euler, Vector

VEHICLES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/worlds/shared/three/vehicles")
TRAIN_SCALE = 20.0  # Vehicle GLBs store coordinates at 1/20 metre scale.


def _hex_to_linear(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    to_lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (to_lin(r), to_lin(g), to_lin(b))


def _material_for_part(part_tag: str, cache: dict[str, bpy.types.Material]) -> bpy.types.Material:
    if part_tag in cache:
        return cache[part_tag]
    role = part_tag.split("|")[0]
    mat = bpy.data.materials.new("TrainPart_" + part_tag.replace("#", "x").replace("|", "_"))
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    if role in ("glass", "cabglass"):
        # Dark glossy tinted train windows (opaque black band, never hollow pale sky see-through!)
        bsdf.inputs["Base Color"].default_value = (0.016, 0.022, 0.026, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.05
        bsdf.inputs["Metallic"].default_value = 0.12
    elif role in ("head", "railhead"):
        bsdf.inputs["Base Color"].default_value = (1.0, 0.97, 0.88, 1.0)
        bsdf.inputs["Emission Color"].default_value = (1.0, 0.96, 0.85, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 3.2
    elif role.startswith("#") and len(role) >= 7:
        rgb = _hex_to_linear(role)
        # Boost S-Bahn BR 481 ochre-yellow and Berlin crimson-red so upper yellow + lower red match Friedrichstrasse & video!
        r_lin, g_lin, b_lin = rgb
        if role.lower() in ("#b59145", "#d1a342", "#d4a442", "#ebaf43", "#efc56f"):
            rgb = (min(1.0, r_lin * 1.45), min(1.0, g_lin * 1.32), b_lin * 0.72)
        elif role.lower() in ("#5e151a", "#5f181f", "#62181f", "#4a1217", "#732026", "#52151b"):
            rgb = (min(1.0, r_lin * 2.40), g_lin * 1.05, b_lin * 1.15)
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        is_led = part_tag.endswith("|11") or part_tag.endswith("|12")
        if is_led:
            bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 0.95
            bsdf.inputs["Roughness"].default_value = 0.2
        else:
            is_dark = sum(rgb) < 0.09
            is_red = role.lower() == "#e2001a" or (rgb[0] > 0.20 and rgb[1] < 0.06)
            bsdf.inputs["Roughness"].default_value = 0.18 if not is_dark else 0.10
            bsdf.inputs["Metallic"].default_value = 0.10 if not is_dark else 0.14
            if is_red:
                bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 0.28
            elif not is_dark:
                # Gentle bounce so white ICE & yellow S-Bahn stay dimensional with real shading (never flat neon!)
                bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 0.16
    else:
        bsdf.inputs["Base Color"].default_value = (0.18, 0.20, 0.22, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.45
    cache[part_tag] = mat
    return mat


def _apply_part_materials(obj: bpy.types.Object, cache: dict[str, bpy.types.Material]) -> None:
    mesh = obj.data
    parts = list(mesh.get("parts", []))
    part_attr = mesh.attributes.get("_PART")
    if not parts or part_attr is None:
        return
    mesh.materials.clear()
    for tag in parts:
        mesh.materials.append(_material_for_part(str(tag), cache))
    n_verts = len(mesh.vertices)
    v_part = [0] * n_verts
    if part_attr.domain == "POINT":
        for i in range(n_verts):
            v_part[i] = int(round(part_attr.data[i].value))
        for poly in mesh.polygons:
            idx = v_part[poly.vertices[0]]
            poly.material_index = max(0, min(len(parts) - 1, idx))
    elif part_attr.domain == "CORNER":
        for poly in mesh.polygons:
            idx = int(round(part_attr.data[poly.loop_start].value))
            poly.material_index = max(0, min(len(parts) - 1, idx))


def import_train_consist(
    glb_name: str,
    col: bpy.types.Collection,
    placements: list[tuple[str, Vector, float]],
) -> list[bpy.types.Object]:
    """Imports finished train GLB cars ('cab' or 'middle' plus doors & pantograph) at true 1:1 metre scale."""
    path = os.path.join(VEHICLES_DIR, glb_name)
    if not os.path.isfile(path):
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    imported = [o for o in bpy.data.objects if o not in before]
    templates: dict[str, bpy.types.Object] = {}
    cache: dict[str, bpy.types.Material] = {}
    for o in imported:
        if o.type == "MESH":
            _apply_part_materials(o, cache)
            base_name = o.name.split(".")[0]
            if base_name in ("cab", "middle", "door", "up", "wheel0"):
                templates[base_name] = o

    created: list[bpy.types.Object] = []
    for idx, (kind, pos, yaw_rad) in enumerate(placements):
        src = templates.get(kind)
        if src is None:
            continue
        extras = [kind]
        if kind == "middle" and "up" in templates:
            extras.append("up")
        for sub in extras:
            t_obj = templates[sub]
            dup = t_obj.copy()
            dup.data = t_obj.data.copy()
            dup.name = f"{glb_name.replace('.glb', '')}_{sub}_{idx}"
            dup.parent = None
            dup.rotation_mode = "XYZ"
            dup.scale = (TRAIN_SCALE, TRAIN_SCALE, TRAIN_SCALE)
            dup.location = pos
            dup.rotation_euler = Euler((0.0, 0.0, yaw_rad), "XYZ")
            col.objects.link(dup)
            created.append(dup)
        # Solid dark-tinted interior core for S-Bahn BR 481 (closes door cutouts cleanly; ICE 3neo already has a closed sloped nose)
        if "sbahn" in glb_name:
            bb = [Vector(c) * TRAIN_SCALE for c in src.bound_box]
            mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
            mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
            sz = mx - mn
            core_bm = bpy.data.meshes.new(f"{glb_name.replace('.glb', '')}_core_{idx}")
            import bmesh as _bm
            bm = _bm.new()
            _bm.ops.create_cube(bm, size=1.0)
            for v in bm.verts:
                v.co.x = (mn.x + mx.x) * 0.5 + v.co.x * sz.x * 0.86
                v.co.y = (mn.y + mx.y) * 0.5 + v.co.y * sz.y * 0.86
                v.co.z = (mn.z + mx.z) * 0.5 + v.co.z * sz.z * 0.72 + 0.15
            bm.to_mesh(core_bm)
            bm.free()
            core_bm.materials.append(_material_for_part("glass|0", cache))
            core_obj = bpy.data.objects.new(core_bm.name, core_bm)
            core_obj.location = pos
            core_obj.rotation_euler = Euler((0.0, 0.0, yaw_rad), "XYZ")
            col.objects.link(core_obj)
            created.append(core_obj)

    # Remove raw imported template empties/meshes
    for o in imported:
        bpy.data.objects.remove(o, do_unlink=True)
    return created
