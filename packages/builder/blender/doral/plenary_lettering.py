"""Plenary lettering for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
import os
from classical_parts import TAU, _link
from mathutils import Vector
from plenary_materials import FONT_SANS


def _build_3d_faceted_star(
    col: bpy.types.Collection,
    name: str,
    pos: Vector,
    yaw: float,
    radius: float,
    mat: bpy.types.Material,
    shade_mat: bpy.types.Material,
    rim_mat: bpy.types.Material,
) -> None:
    """A raised silver star with softly creased arms and a white rim. The light from below throws its shade upward on the wall."""
    bm = bmesh.new()
    ring = []
    for i in range(10):
        a = math.pi / 2.0 + i * TAU / 10.0
        r = radius if i % 2 == 0 else radius * 0.42
        ring.append(bm.verts.new((r * math.cos(a), 0.0, r * math.sin(a))))
    ring_back = [bm.verts.new((v.co.x, 0.028, v.co.z)) for v in ring]
    inner = [bm.verts.new((v.co.x * 0.86, -0.002, v.co.z * 0.86)) for v in ring]
    v_apex = bm.verts.new((0.0, -0.013, 0.0))
    for i in range(10):
        j = (i + 1) % 10
        bm.faces.new((v_apex, inner[j], inner[i]))
        bm.faces.new((inner[i], inner[j], ring[j], ring[i])).material_index = 2
        bm.faces.new((ring[i], ring[j], ring_back[j], ring_back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shade = bm.faces.new([bm.verts.new((v.co.x, 0.026, v.co.z + 0.055)) for v in ring])
    if shade.normal.dot(Vector((0.0, -1.0, 0.0))) < 0:
        shade.normal_flip()
    shade.material_index = 1
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    mesh.materials.append(shade_mat)
    mesh.materials.append(rim_mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pos
    obj.rotation_euler = (0.0, 0.0, yaw)
    _link(obj, col)


def _add_3d_text(
    col: bpy.types.Collection,
    name: str,
    body: str,
    pos: Vector,
    size: float,
    extrude: float,
    mat: bpy.types.Material,
    *,
    side_mat: bpy.types.Material | None = None,
    space_char: float = 1.28,
    font_path: str = FONT_SANS,
    width: float | None = None,
) -> None:
    """Create real beveled 3D extruded typography mounted upright facing -Y with contrasting shaded sides for crisp glTF relief."""
    bpy.ops.object.text_add(location=pos, rotation=(math.pi / 2.0, 0.0, 0.0))
    obj = bpy.context.active_object
    obj.name = name
    obj.data.body = body
    obj.data.size = size
    obj.data.extrude = extrude
    obj.data.bevel_depth = 0.005
    obj.data.bevel_resolution = 2
    obj.data.align_x = "CENTER"
    obj.data.align_y = "CENTER"
    obj.data.space_character = space_char
    if os.path.exists(font_path):
        obj.data.font = bpy.data.fonts.load(font_path, check_existing=True)
    if width is not None:
        # Two trial widths give the tracking that spans the measured width
        spans = []
        for tracking in (1.0, 1.5):
            obj.data.space_character = tracking
            bpy.context.view_layer.update()
            spans.append(obj.dimensions.x)
        obj.data.space_character = 1.0 + 0.5 * (width - spans[0]) / (spans[1] - spans[0])
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.data.materials.append(mat)
    if side_mat is not None:
        obj.data.materials.append(side_mat)
        # Assign shaded side material to all extruded side/bevel faces (normal not pointing straight -Y toward camera.)
        for poly in obj.data.polygons:
            wn = (obj.matrix_world.to_3x3() @ poly.normal).normalized()
            poly.material_index = 0 if wn.y < -0.75 else 1
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def _strut_bm(bm: bmesh.types.BMesh, a: tuple[float, float, float], b: tuple[float, float, float], rad: float) -> None:
    """Thin three-sided bar between two points of a truss."""
    va, vb = Vector(a), Vector(b)
    side = (vb - va).cross(Vector((0.31, 0.52, 0.79))).normalized()
    up = (vb - va).cross(side).normalized()
    off = [(side * math.cos(k * TAU / 3) + up * math.sin(k * TAU / 3)) * rad for k in range(3)]
    ra, rb = [bm.verts.new(va + o) for o in off], [bm.verts.new(vb + o) for o in off]
    for k in range(3):
        bm.faces.new((ra[k], ra[(k + 1) % 3], rb[(k + 1) % 3], rb[k])).material_index = 0
