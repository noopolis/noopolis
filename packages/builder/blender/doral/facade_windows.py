from __future__ import annotations

import math
import bmesh
import bpy
from mathutils import Matrix, Vector

from classical_parts import _box_bm, _link, add_balustrade_run


def ensure_ccw(pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
    area = 0.0
    n = len(pts)
    for i in range(n):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % n]
        area += x0 * y1 - x1 * y0
    return list(reversed(pts)) if area < 0.0 else list(pts)


def build_extruded_shell(
    col: bpy.types.Collection,
    name: str,
    pts_ccw: list[tuple[float, float]],
    z0: float,
    z1: float,
    mat_wall: bpy.types.Material,
    mat_roof: bpy.types.Material,
) -> bpy.types.Object:
    """Extrude an exact OSM polygon footprint with outward-facing normals and a flat cap."""
    bm = bmesh.new()
    n = len(pts_ccw)
    bot = [bm.verts.new((x, y, z0)) for x, y in pts_ccw]
    top = [bm.verts.new((x, y, z1)) for x, y in pts_ccw]
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((bot[i], bot[j], top[j], top[i]))
        f.material_index = 0
    cap = bm.faces.new(top)
    cap.material_index = 1
    bmesh.ops.triangulate(bm, faces=[cap])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mat_wall, mat_roof]:
        mesh.materials.append(_m)
    obj = bpy.data.objects.new(name, mesh)
    return _link(obj, col)


def add_molded_cornice(
    col: bpy.types.Collection,
    p0: Vector,
    p1: Vector,
    z_top: float,
    mat_trim: bpy.types.Material,
    *,
    depth: float = 0.55,
    height: float = 0.62,
    dentils: bool = True,
    name: str = "Cornice",
) -> None:
    """Classical stepped entablature cornice with architrave, dentil row, and overhanging cyma."""
    vec = p1 - p0
    length = vec.length
    if length < 0.5:
        return
    ang = math.atan2(vec.y, vec.x)
    mid = (p0 + p1) * 0.5
    # Outward normal for CCW polygon edge p0 -> p1 is (vec.y, -vec.x) normalized
    out = Vector((vec.y, -vec.x, 0.0)).normalized()

    bm = bmesh.new()
    # Lower architrave molding
    _box_bm(bm, length + 0.12, depth * 0.45, height * 0.24, (0, -depth * 0.22, -height * 0.88), bevel=0.014)
    # Recessed frieze band
    _box_bm(bm, length + 0.06, depth * 0.34, height * 0.32, (0, -depth * 0.17, -height * 0.60), bevel=0.01)
    # Upper overhanging corona + cyma recta lip
    _box_bm(bm, length + 0.28, depth * 0.82, height * 0.20, (0, -depth * 0.41, -height * 0.34), bevel=0.016)
    _box_bm(bm, length + 0.40, depth * 1.05, height * 0.24, (0, -depth * 0.52, -height * 0.12), bevel=0.022)

    if dentils and length > 1.2:
        step = 0.26
        count = int((length - 0.3) / step)
        start = -0.5 * (count - 1) * step
        for i in range(count):
            _box_bm(bm, 0.13, depth * 0.58, 0.14, (start + i * step, -depth * 0.29, -height * 0.48))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_trim)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (mid.x, mid.y, z_top)
    obj.rotation_euler = (0, 0, ang)
    _link(obj, col)


def add_recessed_window_bay(
    bm: bmesh.types.BMesh,
    center_xy: Vector,
    u_dir: Vector,
    out_dir: Vector,
    z0: float,
    width: float,
    height: float,
    *,
    is_door: bool = True,
    lit_interior: bool = False,
) -> None:
    """Add a 3D recessed French window/door with sill, header, white wood mullions, glass, curtains & lit room.

    Material indices expected on target mesh:
      0=trim, 1=window_frame, 2=glass, 3=interior_wall, 4=curtain, 5=brass, 6=chandelier_glow
    """
    ang = math.atan2(u_dir.y, u_dir.x)
    base = Matrix.Translation((center_xy.x, center_xy.y, z0)) @ Matrix.Rotation(ang, 4, "Z")

    def place_box(lx: float, ly: float, lz: float, sx: float, sy: float, sz: float, mat_idx: int, bevel: float = 0.0) -> None:
        m = base @ Matrix.Translation((lx, ly, lz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = mat_idx
        if bevel > 0.0:
            edges = list({e for v in ret["verts"] for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)

    # Local +Y is inward (into building), -Y is outward (towards camera).
    # Build EVERYTHING cleanly in front of y=0 so the solid stucco wall behind NEVER occludes our dark glass.
    #   y=-0.03: deep dark interior room wall (blocks stucco completely.)
    #   y=-0.09: draped curtains + warm interior chandelier glow
    #   y=-0.16: crisp Fresnel reflective glass pane
    #   y=-0.21: painted ivory French door/window wood muntins & brass handles
    #   y=-0.34: projecting carved limestone jambs, sill & lintel creating real shadow reveal.
    jamb_w = 0.22
    place_box(-width * 0.5 - jamb_w * 0.5, -0.22, height * 0.5, jamb_w, 0.44, height + 0.16, 0, bevel=0.014)
    place_box(width * 0.5 + jamb_w * 0.5, -0.22, height * 0.5, jamb_w, 0.44, height + 0.16, 0, bevel=0.014)
    place_box(0.0, -0.26, height + 0.14, width + jamb_w * 2.4, 0.52, 0.24, 0, bevel=0.018)
    if not is_door:
        place_box(0.0, -0.24, -0.07, width + jamb_w * 2.2, 0.48, 0.14, 0, bevel=0.016)

    # Deep dark interior backing in front of y=0 + warm draped curtains + chandelier glow
    place_box(0.0, -0.03, height * 0.5, width - 0.02, 0.04, height - 0.02, 3)
    cw = width * 0.21
    place_box(-width * 0.35, -0.08, height * 0.5, cw, 0.05, height - 0.06, 4)
    place_box(width * 0.35, -0.08, height * 0.5, cw, 0.05, height - 0.06, 4)
    if lit_interior:
        place_box(0.0, -0.07, height * 0.78, width * 0.34, 0.04, 0.26, 6)

    # Crisp reflective glass pane in front of the dark interior & drapes
    place_box(0.0, -0.15, height * 0.5, width - 0.06, 0.02, height - 0.06, 2)

    # Painted ivory/white wood French door/window perimeter frame + muntin grid
    fw = 0.075
    place_box(0.0, -0.20, height - fw * 0.5, width, 0.09, fw, 1)
    place_box(0.0, -0.20, fw * 0.5, width, 0.09, fw, 1)
    place_box(-width * 0.5 + fw * 0.5, -0.20, height * 0.5, fw, 0.09, height, 1)
    place_box(width * 0.5 - fw * 0.5, -0.20, height * 0.5, fw, 0.09, height, 1)
    n_cols = 3 if width > 2.4 else 2
    for c in range(1, n_cols):
        lx = -width * 0.5 + width * (c / n_cols)
        place_box(lx, -0.20, height * 0.5, 0.055, 0.08, height - fw, 1)
    place_box(0.0, -0.20, height * 0.74, width - fw, 0.08, 0.065, 1)
    place_box(0.0, -0.20, height * 0.42, width - fw, 0.06, 0.04, 1)
    if is_door:
        place_box(0.0, -0.19, 0.24, width - fw * 2, 0.07, 0.46, 1)
        place_box(-0.08, -0.25, 1.05, 0.03, 0.05, 0.22, 5)
        place_box(0.08, -0.25, 1.05, 0.03, 0.05, 0.22, 5)
