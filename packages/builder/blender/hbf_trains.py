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
    if role == "glass":
        bsdf.inputs["Base Color"].default_value = (0.04, 0.07, 0.09, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.05
        bsdf.inputs["Metallic"].default_value = 0.25
        bsdf.inputs["Alpha"].default_value = 0.72
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    elif role == "head":
        bsdf.inputs["Base Color"].default_value = (1.0, 0.97, 0.88, 1.0)
        bsdf.inputs["Emission Color"].default_value = (1.0, 0.96, 0.85, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 6.0
    elif role.startswith("#") and len(role) >= 7:
        rgb = _hex_to_linear(role)
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        is_led = part_tag.endswith("|11") or part_tag.endswith("|12")
        if is_led:
            bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 3.5
            bsdf.inputs["Roughness"].default_value = 0.2
        else:
            is_dark = sum(rgb) < 0.12
            bsdf.inputs["Roughness"].default_value = 0.24 if not is_dark else 0.35
            bsdf.inputs["Metallic"].default_value = 0.16 if not is_dark else 0.10
            if not is_dark:
                # Subtle sky/station ambient bounce so S-Bahn yellow/red & ICE white/red liveries stay vivid in shade!
                bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 0.42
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
    """Imports finished train GLB cars ('cab' or 'middle') at exact world metre positions & yaws."""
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
            if base_name in ("cab", "middle", "up"):
                templates[base_name] = o

    created: list[bpy.types.Object] = []
    for idx, (kind, pos, yaw_rad) in enumerate(placements):
        src = templates.get(kind)
        if src is None:
            continue
        dup = src.copy()
        dup.data = src.data.copy()
        dup.name = f"{glb_name.replace('.glb', '')}_{kind}_{idx}"
        dup.parent = None
        dup.rotation_mode = "XYZ"
        dup.scale = (TRAIN_SCALE, TRAIN_SCALE, TRAIN_SCALE)
        dup.location = pos
        dup.rotation_euler = Euler((0.0, 0.0, yaw_rad), "XYZ")
        col.objects.link(dup)
        created.append(dup)
        if kind == "middle" and "up" in templates:
            panto = templates["up"].copy()
            panto.data = templates["up"].data.copy()
            panto.name = f"{glb_name.replace('.glb', '')}_panto_{idx}"
            panto.parent = None
            panto.rotation_mode = "XYZ"
            panto.scale = (TRAIN_SCALE, TRAIN_SCALE, TRAIN_SCALE)
            panto.location = pos
            panto.rotation_euler = Euler((0.0, 0.0, yaw_rad), "XYZ")
            col.objects.link(panto)
            created.append(panto)

    # Remove raw imported template empties/meshes
    for o in imported:
        bpy.data.objects.remove(o, do_unlink=True)
    return created
