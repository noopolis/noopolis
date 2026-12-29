"""Facade, recessed glazing, molded cornice, and 3D terracotta roof generators."""

from __future__ import annotations
import bmesh
import bpy
import math
from classical_parts import _link, add_balustrade_run
from mathutils import Matrix, Vector
from facade_windows import add_molded_cornice, add_recessed_window_bay, build_extruded_shell, ensure_ccw


def build_terracotta_hip_roof(
    col: bpy.types.Collection,
    name: str,
    center: tuple[float, float],
    width: float,
    depth: float,
    yaw: float,
    z_eave: float,
    rise: float,
    mat_tile: bpy.types.Material,
    mat_ridge: bpy.types.Material,
    mat_trim: bpy.types.Material,
    *,
    overhang: float = 0.85,
) -> bpy.types.Object:
    """Build a realistic Spanish terracotta barrel-tile hipped roof with UV-aligned tiles, 3D hip ridges, eaves & gutter."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    hw = width * 0.5 + overhang
    hd = depth * 0.5 + overhang
    # Ridge runs along longer local axis
    if hw >= hd:
        rx = max(0.3, hw - hd * 0.88)
        ry = 0.0
    else:
        rx = 0.0
        ry = max(0.3, hd - hw * 0.88)

    p0 = bm.verts.new((-hw, -hd, 0.0))
    p1 = bm.verts.new((hw, -hd, 0.0))
    p2 = bm.verts.new((hw, hd, 0.0))
    p3 = bm.verts.new((-hw, hd, 0.0))

    if rx > 0.0:
        r0 = bm.verts.new((-rx, 0.0, rise))
        r1 = bm.verts.new((rx, 0.0, rise))
        slopes = [
            ((p0, p1, r1, r0), (1, 0, 0)),   # south slope
            ((p2, p3, r0, r1), (-1, 0, 0)),  # north slope
            ((p1, p2, r1), (0, 1, 0)),       # east hip
            ((p3, p0, r0), (0, -1, 0)),      # west hip
        ]
        ridge_segs = [(r0.co.copy(), r1.co.copy()), (p0.co.copy(), r0.co.copy()), (p1.co.copy(), r1.co.copy()),
                      (p2.co.copy(), r1.co.copy()), (p3.co.copy(), r0.co.copy())]
    else:
        r0 = bm.verts.new((0.0, -ry, rise))
        r1 = bm.verts.new((0.0, ry, rise))
        slopes = [
            ((p1, p2, r1, r0), (0, 1, 0)),
            ((p3, p0, r0, r1), (0, -1, 0)),
            ((p0, p1, r0), (1, 0, 0)),
            ((p2, p3, r1), (-1, 0, 0)),
        ]
        ridge_segs = [(r0.co.copy(), r1.co.copy()), (p0.co.copy(), r0.co.copy()), (p1.co.copy(), r0.co.copy()),
                      (p2.co.copy(), r1.co.copy()), (p3.co.copy(), r1.co.copy())]

    # Planar slope-aligned UVs so barrel tile courses always run cleanly down each slope.
    tile_scale = 0.42
    for verts, u_axis in slopes:
        f = bm.faces.new(verts)
        f.material_index = 0
        ua = Vector(u_axis)
        nrm = f.normal.normalized()
        va = nrm.cross(ua).normalized()
        o = verts[0].co
        for loop in f.loops:
            rel = loop.vert.co - o
            loop[uv_layer].uv = (rel.dot(ua) * tile_scale, rel.dot(va) * tile_scale)

    # Thick cream soffit fascia & gutter lip around all four overhanging eaves
    eave_h = 0.22
    for a, b in [(p0.co, p1.co), (p1.co, p2.co), (p2.co, p3.co), (p3.co, p0.co)]:
        vec = b - a
        elen = vec.length
        mid = (a + b) * 0.5
        eang = math.atan2(vec.y, vec.x)
        m = Matrix.Translation((mid.x, mid.y, -eave_h * 0.5)) @ Matrix.Rotation(eang, 4, "Z") @ Matrix.Diagonal((elen + 0.14, 0.26, eave_h, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        for v in ret["verts"]:
            for ff in v.link_faces:
                ff.material_index = 2
    # Underside eave soffit slab so looking up from ground shows solid cream overhang
    s0 = bm.verts.new((-hw, -hd, -eave_h))
    s1 = bm.verts.new((hw, -hd, -eave_h))
    s2 = bm.verts.new((hw, hd, -eave_h))
    s3 = bm.verts.new((-hw, hd, -eave_h))
    sf = bm.faces.new((s3, s2, s1, s0))
    sf.material_index = 2

    # 3D corrugated Spanish barrel-tile ribs running down each roof slope (real geometry, never flat.)
    def add_barrel_ribs(a0: Vector, a1: Vector, b0: Vector, b1: Vector) -> None:
        # Interpolate across base edge a0->a1 and top edge b0->b1 every 0.42 m
        base_len = (a1 - a0).length
        n_ribs = max(2, int(base_len / 0.44))
        for k in range(n_ribs + 1):
            t = (k + 0.5) / (n_ribs + 1)
            pa = a0.lerp(a1, t)
            pb = b0.lerp(b1, t)
            vec = pb - pa
            rlen = vec.length
            if rlen < 0.35:
                continue
            mid = (pa + pb) * 0.5 + Vector((0, 0, 0.05))
            quat = Vector((0, 0, 1)).rotation_difference(vec.normalized())
            m = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
            ret = bmesh.ops.create_cone(
                bm, cap_ends=False, cap_tris=False, segments=5,
                radius1=0.095, radius2=0.085, depth=rlen, matrix=m,
            )
            for v in ret["verts"]:
                for ff in v.link_faces:
                    ff.material_index = 1
                    ff.smooth = True

    if rx > 0.0:
        add_barrel_ribs(p0.co, p1.co, r0.co, r1.co)
        add_barrel_ribs(p2.co, p3.co, r1.co, r0.co)
        add_barrel_ribs(p1.co, p2.co, r1.co, r1.co)
        add_barrel_ribs(p3.co, p0.co, r0.co, r0.co)
    else:
        add_barrel_ribs(p1.co, p2.co, r0.co, r1.co)
        add_barrel_ribs(p3.co, p0.co, r1.co, r0.co)
        add_barrel_ribs(p0.co, p1.co, r0.co, r0.co)
        add_barrel_ribs(p2.co, p3.co, r1.co, r1.co)

    # 3D rounded terracotta ridge & hip cap tiles along every ridge and hip seam.
    for a, b in ridge_segs:
        vec = b - a
        rlen = vec.length
        if rlen < 0.2:
            continue
        mid = (a + b) * 0.5 + Vector((0, 0, 0.08))
        # Build cylinder along segment a -> b
        quat = Vector((0, 0, 1)).rotation_difference(vec.normalized())
        m = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
        ret = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=8,
            radius1=0.14, radius2=0.14, depth=rlen + 0.12, matrix=m,
        )
        for v in ret["verts"]:
            for ff in v.link_faces:
                ff.material_index = 1
                ff.smooth = True

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mat_tile, mat_ridge, mat_trim]:
        mesh.materials.append(_m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (center[0], center[1], z_eave)
    obj.rotation_euler = (0, 0, yaw)
    return _link(obj, col)


def add_facade_openings_and_balconies(
    col: bpy.types.Collection,
    name: str,
    pts_ccw: list[tuple[float, float]],
    z_floor1: float,
    z_floor2: float,
    z_parapet: float,
    mats: dict[str, bpy.types.Material],
    baluster_mesh: bpy.types.Mesh,
    pilaster_mesh: bpy.types.Mesh,
    *,
    min_edge: float = 4.2,
    skip_porte_edge: bool = False,
) -> None:
    """Populate facade edges with recessed French doors, classical pilasters, dentil cornices & balustraded balconies."""
    bm = bmesh.new()
    n = len(pts_ccw)
    for idx in range(n):
        p0 = Vector((pts_ccw[idx][0], pts_ccw[idx][1], 0.0))
        p1 = Vector((pts_ccw[(idx + 1) % n][0], pts_ccw[(idx + 1) % n][1], 0.0))
        vec = p1 - p0
        length = vec.length
        if length < 1.9:
            continue
        u = vec / length
        out = Vector((u.y, -u.x, 0.0))
        mid = (p0 + p1) * 0.5

        # Skip porte-cochere attachment edge if handled by dedicated lobby entrance
        is_lobby = skip_porte_edge and (-41.0 < mid.x < -27.0 and -18.0 < mid.y < 3.0 and length > 18.0)

        # Classical dentil cornice at eave + intermediate belt course + upper roof balustrade
        add_molded_cornice(col, p0, p1, z_parapet, mats["trim"], depth=0.62, height=0.68, dentils=(length > 3.2), name=f"{name}_Cornice_{idx}")
        add_molded_cornice(col, p0, p1, z_floor2 + 0.15, mats["trim"], depth=0.42, height=0.38, dentils=False, name=f"{name}_Belt_{idx}")
        if not is_lobby:
            add_balustrade_run(col, p0 + out * 0.18, p1 + out * 0.18, z_parapet, 1.05, baluster_mesh, mats["trim"], newel_every=4.5, prefix=f"{name}_RoofBal_{idx}")

        # Bay rhythm matching real Trump National Doral (~4.3m bay spacing; curved bays >=2.1m get 1 centered bay)
        bays = max(1, round(length / 4.35))
        step = length / bays
        if length >= 3.0 or idx % 2 == 0:
            for i in range(bays + 1):
                # Stand columns 1.15m forward of the facade wall to create the deep shaded Mediterranean veranda.
                px = p0 + u * (i * step) + out * (0.24 if is_lobby else 1.12)
                po = bpy.data.objects.new(f"{name}_Pil_{idx}_{i}", pilaster_mesh)
                po.location = (px.x, px.y, z_floor1)
                po.rotation_euler = (0, 0, math.atan2(out.y, out.x))
                _link(po, col)

        # Deep shaded veranda floor slab & soffit overhang along the colonnade
        if not is_lobby and length >= 3.2:
            v_mid = mid + out * 0.62
            v_ang = math.atan2(u.y, u.x)
            for vz, vh in [(z_floor2 + 0.08, 0.24), (z_parapet - 0.22, 0.44)]:
                mv = Matrix.Translation((v_mid.x, v_mid.y, vz)) @ Matrix.Rotation(v_ang, 4, "Z") @ Matrix.Diagonal((length + 0.45, 1.38, vh, 1.0))
                ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mv)
                for v in ret["verts"]:
                    for ff in v.link_faces:
                        ff.material_index = 0

        if length < min_edge and length < 2.2:
            continue
        for i in range(bays):
            bp = p0 + u * ((i + 0.5) * step)
            bw = min(step * 0.68, 2.95)
            # Ground-storey colonnade French doors recessed inside the shaded colonnade
            add_recessed_window_bay(
                bm, bp, u, out, z_floor1 + 0.18, bw, 3.85,
                is_door=True, lit_interior=(i + idx) % 2 == 0,
            )
            # Upper-storey recessed terrace doors + deep shaded balustraded loggia
            add_recessed_window_bay(
                bm, bp, u, out, z_floor2 + 0.22, bw * 0.94, 3.65,
                is_door=True, lit_interior=(i + idx) % 3 == 0,
            )
            if not is_lobby and step > 2.4:
                b0 = p0 + u * (i * step + 0.34) + out * 1.12
                b1 = p0 + u * ((i + 1) * step - 0.34) + out * 1.12
                add_balustrade_run(col, b0, b1, z_floor2 + 0.18, 0.94, baluster_mesh, mats["trim"], newel_every=4.2, prefix=f"{name}_Balc_{idx}_{i}")

    mesh = bpy.data.meshes.new(f"{name}_Openings")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [
        mats["trim"], mats["window_frame"], mats["glass"],
        mats["interior_wall"], mats["curtain"], mats["brass"], mats["chandelier_glow"],
    ]:
        mesh.materials.append(_m)
    _link(bpy.data.objects.new(f"{name}_Openings", mesh), col)
