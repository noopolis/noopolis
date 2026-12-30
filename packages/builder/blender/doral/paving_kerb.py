import argparse
import glob
import json
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from doral_common import (
    add_camera,
    export_glb,
    make_pbr_material,
    mesh_tri_count,
    reset_scene,
    save_side_by_side,
    setup_cycles,
    setup_miami_sky,
    write_sheet,
)


from paving_materials import make_court_paver_material, make_compact_pbr, make_cast_iron_material


def _court_z(r: float, inner_r: float = 6.15, outer_r: float = 15.2) -> float:
    tr = max(0.0, min(1.0, (r - inner_r) / (outer_r - inner_r)))
    return 0.028 * math.sin(tr * math.pi)


def build_bevelled_ring_kerb(
    name: str,
    inner_r: float,
    outer_r: float,
    height: float,
    segments: int,
    mat: bpy.types.Material,
    z_base: float = 0.0,
    open_arcs: tuple[tuple[float, float], ...] = (),
) -> bpy.types.Object:
    """Bevelled bullnose limestone kerb ring with optional clean driveway apron openings (radians)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    profile = [
        (inner_r, z_base),
        (inner_r, z_base + height),
        (outer_r - 0.06, z_base + height),
        (outer_r - 0.016, z_base + height - 0.018),
        (outer_r, z_base + height - 0.062),
        (outer_r, z_base),
    ]
    def in_gap(ang: float) -> bool:
        a = ang % (2.0 * math.pi)
        for lo, hi in open_arcs:
            if lo <= a <= hi:
                return True
        return False

    rings = []
    for i in range(segments):
        a = (2.0 * math.pi * i) / segments
        ca, sa = math.cos(a), math.sin(a)
        dz = 0.0025 * math.sin(i * 2.7)
        rings.append((a, [bm.verts.new((r * ca, r * sa, z + (dz if z > z_base + 0.01 else 0.0))) for r, z in profile]))
    np_p = len(profile)
    for i in range(segments):
        a0, r0 = rings[i]
        a1, r1 = rings[(i + 1) % segments]
        mid_a = a0 + math.pi / segments
        if in_gap(mid_a):
            continue
        u0, u1 = i * 0.45, (i + 1) * 0.45
        for k in range(np_p - 1):
            f = bm.faces.new((r0[k], r1[k], r1[k + 1], r0[k + 1]))
            f.smooth = (k >= 2)
            for lp, uv in zip(f.loops, ((u0, k / float(np_p)), (u1, k / float(np_p)), (u1, (k + 1) / float(np_p)), (u0, (k + 1) / float(np_p)))):
                lp[uv_layer].uv = uv
        # Cap solid stone end faces wherever an arc meets an opening gap.
        prev_mid = (a0 - math.pi / segments) % (2.0 * math.pi)
        next_mid = (a1 + math.pi / segments) % (2.0 * math.pi)
        if open_arcs and in_gap(prev_mid):
            f_cap = bm.faces.new(r0[::-1])
            for lp in f_cap.loops:
                lp[uv_layer].uv = (lp.vert.co.z * 2.0, 0.2)
        if open_arcs and in_gap(next_mid):
            f_cap = bm.faces.new(r1)
            for lp in f_cap.loops:
                lp[uv_layer].uv = (lp.vert.co.z * 2.0, 0.2)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_trench_drain(name: str, length: float, width: float, mat_iron: bpy.types.Material, loc=(0.0, 0.0, 0.0), yaw: float = 0.0) -> bpy.types.Object:
    """Flush cast-iron stormwater trench drain with crisp frame rails and slotted grate bars."""
    bm = bmesh.new()
    # Dark recessed channel underneath.
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, 0.0, -0.012)) @ Matrix.Diagonal((length, width * 0.96, 0.024, 1.0)))
    # Slotted cast-iron bars sitting flush above paving.
    bar_count = int(length / 0.06)
    for i in range(bar_count):
        x = -length * 0.485 + (length * 0.97) * (i / max(1, bar_count - 1))
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((x, 0.0, 0.008)) @ Matrix.Diagonal((0.022, width * 0.86, 0.016, 1.0)))
    for sy in (-1.0, 1.0):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, sy * width * 0.47, 0.009)) @ Matrix.Diagonal((length, 0.028, 0.018, 1.0)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = (0.0, 0.0, yaw)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_iron)
    return obj


def build_paving_disc(
    name: str, inner_r: float, outer_r: float, radial_segs: int, ring_segs: int, mat: bpy.types.Material, micro_height: bool = True
) -> bpy.types.Object:
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    for j in range(ring_segs + 1):
        tr = j / ring_segs
        r = inner_r + (outer_r - inner_r) * tr
        crown = _court_z(r, inner_r, outer_r)
        ring = []
        for i in range(radial_segs):
            a = (2.0 * math.pi * i) / radial_segs
            x, y = r * math.cos(a), r * math.sin(a)
            dz = (0.003 * math.sin(x * 3.1) * math.cos(y * 2.9)) if micro_height else 0.0
            ring.append(bm.verts.new((x, y, crown + dz)))
        rings.append(ring)
    for j in range(ring_segs):
        for i in range(radial_segs):
            inext = (i + 1) % radial_segs
            f = bm.faces.new((rings[j][i], rings[j][inext], rings[j + 1][inext], rings[j + 1][i]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x / 30.0 + 0.5, lp.vert.co.y / 30.0 + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_travertine_apron(name: str, width: float, depth: float, mat: bpy.types.Material, loc=(-20.5, -2.5, 0.025), yaw: float = 0.0) -> bpy.types.Object:
    """Warm large-format tumbled stone/travertine arrival apron beneath the West Porte-Cochere (matches entrance-spec.json!)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    nx, ny = 14, 18
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x = -width * 0.5 + width * (i / nx)
            y = -depth * 0.5 + depth * (j / ny)
            dz = 0.002 * math.sin(i * 1.9 + j * 2.3)
            row.append(bm.verts.new((x, y, dz)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x / 1.8, lp.vert.co.y / 1.8)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = (0.0, 0.0, yaw)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj
