"""Reusable classical architectural mesh generators for Trump National Doral."""

from __future__ import annotations
import bmesh
import bpy
import math
from mathutils import Matrix, Vector
from classical_columns import (
    TAU, _box_bm, _lathe_bm, _link, _smooth_mesh,
    add_balustrade_run, create_baluster_mesh, create_corinthian_column_mesh,
)


def create_hanging_lantern_mesh(
    name: str,
    mat_bronze: bpy.types.Material,
    mat_glass: bpy.types.Material,
    mat_glow: bpy.types.Material,
) -> bpy.types.Mesh:
    """Ornate cast-bronze hanging carriage lantern matching the photo."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    # Top ceiling canopy + hanging stem (origin at ceiling mount z=0, hangs down to z=-1.35)
    _lathe_bm(bm, [(0.18, 0.0), (0.14, -0.05), (0.04, -0.09), (0.02, -0.45)], sides=12, mat_idx=0)
    # Ornate tiered crown dome
    _lathe_bm(bm, [(0.05, -0.45), (0.16, -0.54), (0.30, -0.66), (0.34, -0.72)], sides=6, mat_idx=0)
    # 6 bronze corner ribs around hexagonal glass lantern body
    for i in range(6):
        a = i * TAU / 6.0
        r = 0.27
        _box_bm(bm, 0.032, 0.032, 0.52, (r * math.cos(a), r * math.sin(a), -0.96), mat_idx=0)
    # Hexagonal warm bevel glass panels + 3-candle warm brass candelabra cluster inside lantern
    _lathe_bm(bm, [(0.24, -0.72), (0.20, -1.20)], sides=6, mat_idx=1)
    for k in range(3):
        a = k * TAU / 3.0
        cx_c, cy_c = 0.055 * math.cos(a), 0.055 * math.sin(a)
        _lathe_bm(bm, [(0.016, -1.10), (0.015, -0.92)], sides=8, mat_idx=0)
        for v in bm.verts[-16:]:
            v.co.x += cx_c
            v.co.y += cy_c
        _lathe_bm(bm, [(0.008, -0.92), (0.022, -0.87), (0.012, -0.82), (0.002, -0.79)], sides=8, mat_idx=2, cap_top=True, cap_bottom=True)
        for v in bm.verts[-32:]:
            v.co.x += cx_c
            v.co.y += cy_c
    # Bottom sculpted bronze finial
    _lathe_bm(bm, [(0.22, -1.20), (0.12, -1.28), (0.04, -1.36), (0.005, -1.42)], sides=8, mat_idx=0)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mat_bronze, mat_glass, mat_glow]:
        mesh.materials.append(_m)
    mesh.update()
    return mesh


def create_parapet_statue_mesh(name: str, mat_trim: bpy.types.Material) -> bpy.types.Mesh:
    """Classical draped white marble human figure for the Crystal Ballroom roof parapet (the photo, NOT a spike!)."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    # Molded square plinth + classical pedestal
    _box_bm(bm, 0.68, 0.68, 0.32, (0, 0, 0.16), mat_idx=0, bevel=0.025)
    # Draped lower classical robe (wider flowing skirt with soft contrapposto folds, never tapered like an obelisk.)
    robe = [
        (0.30, 0.32), (0.31, 0.68), (0.28, 1.02), (0.24, 1.24),
        (0.29, 1.48), (0.26, 1.64), (0.14, 1.72),
    ]
    _lathe_bm(bm, robe, sides=16, mat_idx=0, cap_top=True)
    # Sculpted shoulders, chest & contrapposto draped mantle (gives true classical human silhouette from afar.)
    for pos, scl in [
        ((0.0, 0.0, 1.54), (0.24, 0.34, 0.20)),      # Broad classical shoulders + draped cloak
        ((0.0, 0.0, 1.88), (0.14, 0.14, 0.17)),      # Rounded classical head (never pointed.)
        ((0.08, -0.24, 1.38), (0.10, 0.12, 0.34)),   # Left arm holding drapery fold
        ((0.12, 0.24, 1.52), (0.10, 0.12, 0.32)),    # Right bent contrapposto arm
        ((0.02, -0.08, 0.85), (0.15, 0.16, 0.44)),   # Draped left knee forward
    ]:
        mat = Matrix.Translation(pos) @ Matrix.Diagonal((*scl, 1.0))
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=mat)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 0
                f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_trim)
    mesh.update()
    return mesh


def create_urn_planter_mesh(
    name: str,
    mat_trim: bpy.types.Material,
    mat_foliage: bpy.types.Material,
    mat_flower: bpy.types.Material,
) -> bpy.types.Mesh:
    """Classical fluted limestone garden urn planter with delicate feathered parlor-palm fronds."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    _box_bm(bm, 0.56, 0.56, 0.16, (0, 0, 0.08), mat_idx=0, bevel=0.015)
    urn = [
        (0.24, 0.16), (0.13, 0.30), (0.16, 0.42), (0.31, 0.62),
        (0.38, 0.84), (0.34, 0.94), (0.43, 1.02), (0.35, 1.04), (0.29, 0.84),
    ]
    _lathe_bm(bm, urn, sides=20, mat_idx=0)
    # 12 arching slender stems carrying dozens of narrow feathered leaflets (real indoor/patio Kentia palm look.)
    for s_idx in range(12):
        a = s_idx * TAU / 12.0 + math.sin(s_idx * 3.1) * 0.18
        ca, sa = math.cos(a), math.sin(a)
        tx, ty = -sa, ca
        stem_len = 0.85 + (s_idx % 3) * 0.22
        pitch = 0.65 + (s_idx % 4) * 0.18
        for k in range(6):
            t = 0.22 + (k / 5.0) * 0.78
            r_stem = 0.05 + t * stem_len * math.cos(pitch * (1.0 - 0.5 * t))
            z_stem = 0.96 + t * stem_len * math.sin(pitch) - 0.22 * (t ** 2) * stem_len
            p_base = Vector((ca * r_stem, sa * r_stem, z_stem))
            # Pair of slender pointed palm leaflets fanning out left & right from the rachis
            l_len = 0.24 * math.sin(math.pi * (0.2 + 0.78 * t))
            for side in (-1.0, 1.0):
                ldir = Vector((ca * 0.45 + tx * side * 0.88, sa * 0.45 + ty * side * 0.88, 0.15 - 0.35 * t)).normalized()
                lside = Vector((-ldir.y, ldir.x, 0.0)).normalized() * 0.022
                p_mid = p_base + ldir * (l_len * 0.55) + Vector((0, 0, 0.015))
                p_tip = p_base + ldir * l_len - Vector((0, 0, 0.03))
                v0 = bm.verts.new(p_base)
                v1 = bm.verts.new(p_mid - lside)
                v2 = bm.verts.new(p_tip)
                v3 = bm.verts.new(p_mid + lside)
                f = bm.faces.new((v0, v1, v2, v3))
                f.material_index = 1
                f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mat_trim, mat_foliage, mat_flower]:
        mesh.materials.append(_m)
    mesh.update()
    return mesh


def create_wrought_iron_railing_mesh(
    name: str,
    length: float,
    height: float,
    mat_iron: bpy.types.Material,
    mat_brass: bpy.types.Material,
) -> bpy.types.Mesh:
    """Open wrought-iron scrollwork porch railing with brass finials matching the photo."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    # Top contoured handrail + bottom channel bar + end newel posts with brass ball finials
    _box_bm(bm, 0.065, length, 0.045, (0, 0, height - 0.02), mat_idx=0, bevel=0.008)
    _box_bm(bm, 0.045, length, 0.035, (0, 0, 0.12), mat_idx=0)
    for sy in (-length * 0.5, length * 0.5):
        _box_bm(bm, 0.09, 0.09, height + 0.04, (0, sy, height * 0.5), mat_idx=0, bevel=0.01)
        _lathe_bm(bm, [(0.02, height + 0.04), (0.055, height + 0.10), (0.01, height + 0.16)], sides=10, mat_idx=1)
        for v in bm.verts[-30:]:
            v.co.y += sy
    # Vertical iron pickets + decorative center ring medallions every 0.16 m
    n_bars = max(4, int(length / 0.16))
    for i in range(1, n_bars):
        ly = -length * 0.5 + i * (length / n_bars)
        _box_bm(bm, 0.022, 0.022, height - 0.14, (0, ly, 0.12 + (height - 0.14) * 0.5), mat_idx=0)
        if i % 3 == 0:
            # Decorative scrolled ring ornament near top frieze
            _box_bm(bm, 0.02, 0.13, 0.13, (0, ly, height - 0.16), mat_idx=1)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_iron)
    mesh.materials.append(mat_brass)
    mesh.update()
    return mesh


def add_pleated_flag(
    col: bpy.types.Collection,
    pos: Vector,
    yaw: float,
    stripe_mats: list[bpy.types.Material],
    mat_brass: bpy.types.Material,
    name: str,
    pole_h: float = 3.8,
) -> None:
    """Create a realistic rippling cloth flag hanging in soft folds from a brass pole with gold finial."""
    bm = bmesh.new()
    # Brass pole + gold finial sphere
    _lathe_bm(bm, [(0.032, 0.0), (0.024, pole_h), (0.055, pole_h + 0.08), (0.01, pole_h + 0.18)], sides=10, mat_idx=0)
    # 3-band folded cloth flag (10x6 grid with gentle sinusoidal breeze & drape folds)
    nx, nz = 10, 6
    fw, fh = 1.25, 0.84
    z_top = pole_h - 0.12
    grid = []
    for iz in range(nz + 1):
        v = iz / nz
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            x = 0.04 + u * fw
            # Natural hanging droop + cloth fold waves
            z = z_top - v * fh - 0.18 * (u ** 1.4) * (0.4 + 0.6 * v)
            y = 0.09 * math.sin(u * 4.5 + v * 1.4) * u + 0.035 * math.cos(u * 9.0 - v * 2.2) * u
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for iz in range(nz):
        band = min(len(stripe_mats) - 1, int((iz / nz) * len(stripe_mats)))
        for ix in range(nx):
            f = bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
            f.material_index = 1 + band
            f.smooth = True

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_brass)
    for m in stripe_mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pos
    obj.rotation_euler = (0, 0, yaw)
    _link(obj, col)
