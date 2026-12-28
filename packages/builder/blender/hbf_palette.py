"""Joins the plainly painted meshes of a group into one mesh with a small swatch picture and its glowing parts into another."""
import bpy
import numpy as np

from hbf_glow import GlowAtlas, glow_of
from hbf_graphics import save_and_load_image

COLUMNS, ROWS, CELL = 16, 8, 8


def _swatches(out_dir: str, paints: list[tuple[float, ...]]) -> tuple[bpy.types.Image, bpy.types.Image]:
    base, surface = (np.ones((ROWS * CELL, COLUMNS * CELL, 4), dtype=np.float32) for _ in range(2))
    for index, (r, g, b, rough, metal) in enumerate(paints):
        y, x = index // COLUMNS * CELL, index % COLUMNS * CELL
        linear = np.clip(np.array((r, g, b)), 0.0, 1.0)
        base[y:y + CELL, x:x + CELL, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)
        surface[y:y + CELL, x:x + CELL, :3] = (1.0, rough, metal)
    return save_and_load_image("PaintD", base, out_dir, "sRGB"), save_and_load_image("PaintR", surface, out_dir, "Non-Color")


def _paint_material(name: str, base: bpy.types.Image, surface: bpy.types.Image) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    colour, shade, mix = (nt.nodes.new(f"ShaderNode{kind}") for kind in ("TexImage", "VertexColor", "Mix"))
    colour.image, shade.layer_name = base, "Color"
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    nt.links.new(colour.outputs["Color"], mix.inputs["A"])
    nt.links.new(shade.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    rough, split = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeSeparateColor")
    rough.image = surface
    nt.links.new(rough.outputs["Color"], split.inputs["Color"])
    nt.links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])
    return mat


def _join(objects: list[bpy.types.Object]) -> None:
    if len(objects) < 2:
        return
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()


def _repaint(obj: bpy.types.Object, swatch: dict[tuple[float, ...], int], paint: bpy.types.Material) -> None:
    """Points every plainly painted face at its swatch and drops the materials that are no longer used."""
    mesh = obj.data
    old = list(mesh.materials)
    keep = [m for m in old if "paint" not in m]
    slots = {m.name: i for i, m in enumerate(keep)}
    uv = (mesh.uv_layers[0] if mesh.uv_layers else mesh.uv_layers.new(name="UVMap")).data
    if "Color" not in mesh.color_attributes:
        shade = mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        shade.data.foreach_set("color", np.ones(len(shade.data) * 4, dtype=np.float32))
    used = [old[p.material_index] for p in mesh.polygons]
    mesh.materials.clear()
    for m in keep:
        mesh.materials.append(m)
    if len(keep) < len(old):
        mesh.materials.append(paint)
    for poly, m in zip(mesh.polygons, used):
        if "paint" not in m:
            poly.material_index = slots[m.name]
            continue
        poly.material_index = len(keep)
        cell = swatch[tuple(m["paint"])]
        at = ((cell % COLUMNS + 0.5) / COLUMNS, (cell // COLUMNS + 0.5) / ROWS)
        for loop in poly.loop_indices:
            uv[loop].uv = at


def join_paints(cols: dict[str, bpy.types.Collection], out_dir: str) -> None:
    meshes = [o for col in cols.values() for o in col.objects if o.type == "MESH" and o.data.materials]
    paints = sorted({tuple(m["paint"]) for o in meshes for m in o.data.materials if m and "paint" in m})
    if len(paints) > COLUMNS * ROWS:
        raise RuntimeError(f"{len(paints)} paints do not fit the swatch picture")
    swatch = {p: i for i, p in enumerate(paints)}
    images = _swatches(out_dir, paints)
    kinds = {kind: _paint_material(name, *images) for kind, name in (("lit", "HbfPaintLit"), ("plain", "HbfPaint"), ("train", "TrainPart_paint"))}
    glowing = {o.data.materials[0].name: o.data.materials[0] for o in meshes if len(o.data.materials) == 1 and glow_of(o.data.materials[0]) is not None}
    atlas = GlowAtlas(list(glowing.values()), out_dir)
    for col in cols.values():
        joined: dict[str, list[bpy.types.Object]] = {}
        for o in [o for o in col.objects if o.type == "MESH" and o.data.materials]:
            names = [m.name for m in o.data.materials]
            painted = any("paint" in m for m in o.data.materials)
            kind = "train" if any(n.startswith("TrainPart") for n in names) else "lit" if len(o.data.uv_layers) > 1 else "plain"
            if painted:
                _repaint(o, swatch, kinds[kind])
            if len(names) == 1 and names[0] in glowing:
                atlas.repaint(o)
                joined.setdefault("glow", []).append(o)
            elif painted and len(names) == 1 or kind == "train":
                joined.setdefault(kind, []).append(o)
            elif len(names) == 1:
                joined.setdefault(names[0], []).append(o)
        for objects in joined.values():
            _join(objects)
