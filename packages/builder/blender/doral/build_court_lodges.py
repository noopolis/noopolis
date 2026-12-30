"""Hotel lodges beside the oval house court (blender -b --factory-startup --python build_court_lodges.py).

Two storeys of open loggias with white balustrades and sliding doors, a tile skirt above them and a set-back top
floor under a low tile roof. Outlines come from the city map, in metres from the origin of the court (x right, y away).
"""
from __future__ import annotations

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from build_welcome_front import PARTS_ROOT, SUN_TO, TEX_CACHE, _prepare_tinted_scan, _setup_welcome_lighting
from classical_parts import _box_bm, _lathe_bm
from glb_precision import keep_fine_positions
from materials import PBR_ROOT
from venue_lightmap import bake_venue_gi_lightmap

PART_ID = "venue-court-lodges"
LODGES = {
    "Lodge3": [(-4.8, -16.56), (-4.08, -43.2), (-57.6, -44.4), (-58.08, -17.76)],
    "Lodge2": [(-7.44, -52.08), (12.0, -71.52), (-25.44, -108.96), (-45.12, -89.52)],
}
# Scanned surface, picture size, tint, tint share, roughness, normal strength, metres of one repeat
SCANNED = {
    "Lodge_Stucco": ("white_plaster_02", 512, (0.88, 0.79, 0.64), 0.84, 0.90, 0.40, 2.4),
    "Lodge_Trim": ("white_plaster_02", 256, (0.94, 0.90, 0.82), 0.88, 0.72, 0.20, 1.6),
    "Lodge_Tile": ("clay_roof_tiles_02", 1024, (0.66, 0.27, 0.15), 0.40, 0.82, 1.0, 2.2),
    "Lodge_Floor": ("pavement_02", 256, (0.66, 0.58, 0.47), 0.60, 0.80, 0.30, 1.8),
    "Lodge_Curtain": ("white_plaster_02", 256, (0.82, 0.77, 0.67), 0.90, 0.92, 0.35, 0.9),
}
# Colour, roughness, metalness, glow
PLAIN = {
    "Lodge_Frame": ((0.90, 0.88, 0.83), 0.45, 0.0, 0.0),
    "Lodge_Glass": ((0.030, 0.042, 0.048), 0.05, 0.0, 0.0),
    "Lodge_Room": ((0.36, 0.30, 0.23), 0.90, 0.0, 0.0),
    "Lodge_Wicker": ((0.085, 0.060, 0.042), 0.75, 0.0, 0.0),
    "Lodge_Cushion": ((0.42, 0.37, 0.30), 0.88, 0.0, 0.0),
    "Lodge_Lamp": ((1.0, 0.80, 0.50), 0.60, 0.0, 5.0),
}
NAMES = [*SCANNED, *PLAIN]
STUCCO, TRIM, TILE, FLOOR, CURTAIN, FRAME, GLASS, ROOM, WICKER, CUSHION, LAMP = range(len(NAMES))
RECESS, STOREY, EAVE, TOP_WALL, TOP_EAVE = 1.75, 3.10, 6.05, 7.05, 8.65


def _materials() -> list[bpy.types.Material]:
    os.makedirs(TEX_CACHE, exist_ok=True)
    out = []
    for name in NAMES:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        if name in SCANNED:
            folder, size, tint, mix, rough, bump, _ = SCANNED[name]
            stamp = "_".join(f"{c:g}" for c in (*tint, mix))
            for kind, src, is_color in (("diff", "diff.jpg", True), ("nor", "nor_gl.jpg", False)):
                path = os.path.join(TEX_CACHE, f"{name}_{kind}_{stamp}.png")
                _prepare_tinted_scan(os.path.join(PBR_ROOT, folder, src), path, size, tint if is_color else (1, 1, 1), mix if is_color else 0.0, is_color)
                tex = nt.nodes.new("ShaderNodeTexImage")
                tex.image = bpy.data.images.load(path, check_existing=True)
                if is_color:
                    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
                else:
                    tex.image.colorspace_settings.name = "Non-Color"
                    bend = nt.nodes.new("ShaderNodeNormalMap")
                    bend.inputs["Strength"].default_value = bump
                    nt.links.new(tex.outputs["Color"], bend.inputs["Color"])
                    nt.links.new(bend.outputs["Normal"], bsdf.inputs["Normal"])
            bsdf.inputs["Roughness"].default_value = rough
        else:
            color, rough, metal, glow = PLAIN[name]
            bsdf.inputs["Base Color"].default_value = (*color, 1.0)
            bsdf.inputs["Roughness"].default_value = rough
            bsdf.inputs["Metallic"].default_value = metal
            if glow:
                bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
                bsdf.inputs["Emission Strength"].default_value = glow
        bsdf.inputs["Alpha"].default_value = 0.42 if name == "Lodge_Glass" else 1.0
        out.append(mat)
    return out


class Side:
    """One side of a lodge: a runs along it from its left end seen from outside, d goes into the building."""

    def __init__(self, bm: bmesh.types.BMesh, start: Vector, end: Vector) -> None:
        self.bm = bm
        self.length = (end - start).length
        along = (end - start) / self.length
        self.frame = Matrix.Translation((start.x, start.y, 0.0)) @ Matrix((
            (along.x, -along.y, 0, 0), (along.y, along.x, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))

    def add(self, part: bmesh.types.BMesh) -> None:
        """Move a part from the side frame into the lodge."""
        part.transform(self.frame)
        mesh = bpy.data.meshes.new("part")
        part.to_mesh(mesh)
        part.free()
        self.bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)

    def bays(self, solid: float, width: float) -> tuple[int, float]:
        count = max(1, round((self.length - 2 * solid) / width))
        return count, (self.length - 2 * solid) / count


def _box(bm: bmesh.types.BMesh, a: tuple[float, float], d: tuple[float, float], z: tuple[float, float], mat: int, bevel: float = 0.0) -> None:
    _box_bm(bm, a[1] - a[0], d[1] - d[0], z[1] - z[0], ((a[0] + a[1]) / 2, (d[0] + d[1]) / 2, (z[0] + z[1]) / 2), mat, bevel)


def _curtain(bm: bmesh.types.BMesh, a0: float, a1: float, d: float, z0: float, z1: float) -> None:
    steps = max(6, int((a1 - a0) / 0.045))
    rows = [[bm.verts.new((a0 + (a1 - a0) * i / steps, d + 0.035 * math.sin(i * 1.55), z)) for i in range(steps + 1)] for z in (z0, z1)]
    for i in range(steps):
        f = bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
        f.material_index, f.smooth = CURTAIN, True


def _room(bm: bmesh.types.BMesh, rng: random.Random, a0: float, a1: float, z: float, high: float, panes: int, deep: float = 1.5) -> None:
    """A window or sliding door: white frame, glass, curtains drawn by chance and a shallow room behind."""
    d = RECESS
    tall, wide = (z, z + high + 0.09), (a0, a1)
    for a, h in (((a0 - 0.09, a0), tall), ((a1, a1 + 0.09), tall), (wide, (z + high, z + high + 0.09)), (wide, (z, z + 0.05))):
        _box(bm, a, (d - 0.05, d + 0.12), h, FRAME)
    pane = (a1 - a0) / panes
    for k in range(1, panes):
        _box(bm, (a0 + k * pane - 0.035, a0 + k * pane + 0.035), (d - 0.02, d + 0.08), (z + 0.05, z + high), FRAME)
    glass = [bm.verts.new(p) for p in ((a0, d + 0.04, z + 0.05), (a1, d + 0.04, z + 0.05), (a1, d + 0.04, z + high), (a0, d + 0.04, z + high))]
    bm.faces.new(glass).material_index = GLASS
    # The room is open to the glass: back, two sides, ceiling and floor
    b = d + deep
    corner = [(a0, d + 0.12), (a0, b), (a1, b), (a1, d + 0.12)]
    for (x0, y0), (x1, y1) in zip(corner, corner[1:]):
        bm.faces.new([bm.verts.new(p) for p in ((x0, y0, z), (x1, y1, z), (x1, y1, z + high), (x0, y0, z + high))]).material_index = ROOM
    for h, order in ((z + 0.01, 1), (z + high, -1)):
        bm.faces.new([bm.verts.new((x, y, h)) for x, y in corner][::-order]).material_index = ROOM
    left, right = rng.choice(((0.16, 0.16), (0.30, 0.12), (0.12, 0.42), (0.48, 0.50), (0.22, 0.26)))
    wide = a1 - a0
    _curtain(bm, a0 + 0.02, a0 + wide * left, d + 0.22, z + 0.03, z + high - 0.02)
    _curtain(bm, a1 - wide * right, a1 - 0.02, d + 0.22, z + 0.03, z + high - 0.02)
    if deep > 1.0 and rng.random() < 0.35:
        x = a0 + wide * 0.62
        shade = bmesh.new()
        _lathe_bm(shade, [(0.10, z), (0.03, z + 0.05), (0.02, z + 1.25)], sides=8, mat_idx=WICKER)
        _lathe_bm(shade, [(0.19, z + 1.25), (0.13, z + 1.55)], sides=12, mat_idx=LAMP)
        bmesh.ops.translate(shade, verts=shade.verts, vec=(x, d + deep - 0.45, 0))
        mesh = bpy.data.meshes.new("shade")
        shade.to_mesh(mesh)
        shade.free()
        bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)


def _balustrade(bm: bmesh.types.BMesh, a0: float, a1: float, d: float, z: float) -> None:
    _box(bm, (a0, a1), (d - 0.11, d + 0.11), (z, z + 0.13), TRIM)
    _box(bm, (a0, a1), (d - 0.13, d + 0.13), (z + 0.86, z + 0.98), TRIM, 0.02)
    count = max(2, round((a1 - a0) / 0.235))
    turned = [(0.062, 0.13), (0.040, 0.22), (0.072, 0.42), (0.036, 0.68), (0.060, 0.86)]
    for k in range(count):
        x = a0 + (a1 - a0) * (k + 0.5) / count
        rings = [[bm.verts.new((x + r * math.cos(t * math.pi / 3), d + r * math.sin(t * math.pi / 3), z + h)) for t in range(6)] for r, h in turned]
        for low, up in zip(rings, rings[1:]):
            for t in range(6):
                f = bm.faces.new((low[t], low[(t + 1) % 6], up[(t + 1) % 6], up[t]))
                f.material_index, f.smooth = TRIM, True


def _chair(bm: bmesh.types.BMesh, a: float, d: float) -> None:
    _box(bm, (a - 0.31, a + 0.31), (d - 0.30, d + 0.30), (0.20, 0.36), WICKER)
    _box(bm, (a - 0.31, a + 0.31), (d + 0.24, d + 0.33), (0.36, 0.95), WICKER)
    _box(bm, (a - 0.33, a - 0.25), (d - 0.30, d + 0.28), (0.15, 0.62), WICKER)
    _box(bm, (a + 0.25, a + 0.33), (d - 0.30, d + 0.28), (0.15, 0.62), WICKER)
    _box(bm, (a - 0.24, a + 0.24), (d - 0.27, d + 0.23), (0.36, 0.47), CUSHION, 0.02)


def _loggias(side: Side, rng: random.Random, columns: bool) -> None:
    """Fill one side: plain ends, then bays with a slab, a wall behind, doors, a balustrade and piers or columns."""
    solid = 1.9 if columns else 3.6
    count, step = side.bays(solid, 4.6 if columns else 4.4)
    bm = bmesh.new()
    # The long sides own the corner blocks, each with a window on both floors
    windows = bmesh.new()
    for a0, a1 in () if columns else ((0.0, solid), (side.length - solid, side.length)):
        w0, w1 = a0 + 1.05, a1 - 1.05
        # All pieces share their corners, else light dots show along the joints
        z = (0.0, 0.95, 2.36, STOREY + 0.95, STOREY + 2.36, EAVE)
        for a, k in [(a, k) for k in range(5) for a in ((a0, w0), (w0, w1), (w1, a1)) if k % 2 == 0 or a != (w0, w1)]:
            _box(bm, a, (0.0, RECESS + 0.3), z[k:k + 2], STUCCO)
        for z in (0.95, STOREY + 0.95):
            _room(windows, rng, w0 + 0.09, w1 - 0.09, z, 1.32, 2, deep=0.9)
    bmesh.ops.translate(windows, verts=windows.verts, vec=(0.0, 0.10 - RECESS, 0.0))
    side.add(windows)
    inner = (solid, side.length - solid)
    _box(bm, inner, (0.0, RECESS), (0.0, 0.15), FLOOR)
    _box(bm, inner, (0.05, RECESS), (STOREY - 0.28, STOREY), TRIM)
    _box(bm, inner, (0.05, RECESS), (EAVE - 0.24, EAVE), TRIM)
    for i in range(count + 1):
        a = solid + i * step
        if columns:
            _box(bm, (a - 0.29, a + 0.29), (-0.29, 0.29), (0.0, 0.42), TRIM, 0.02)
            shaft = bmesh.new()
            _lathe_bm(shaft, [(0.25, 0.42), (0.25, 0.50), (0.21, 0.56), (0.20, 5.25), (0.23, 5.30), (0.21, 5.34), (0.24, 5.52), (0.22, 5.56), (0.31, 5.76)], sides=16, mat_idx=TRIM)
            for ring, (r, z) in enumerate(((0.26, 5.36), (0.29, 5.55))):
                for k in range(8):
                    t = (k + ring * 0.5) * math.pi / 4
                    leaf = [shaft.verts.new((r * math.cos(t + s) * w, r * math.sin(t + s) * w, z + h)) for s, w, h in ((-0.28, 0.9, 0.0), (0.28, 0.9, 0.0), (0.16, 1.12, 0.17), (0.0, 1.25, 0.20), (-0.16, 1.12, 0.17))]
                    shaft.faces.new(leaf).material_index = TRIM
            bmesh.ops.translate(shaft, verts=shaft.verts, vec=(a, 0.0, 0.0))
            mesh = bpy.data.meshes.new("shaft")
            shaft.to_mesh(mesh)
            shaft.free()
            bm.from_mesh(mesh)
            bpy.data.meshes.remove(mesh)
            _box(bm, (a - 0.33, a + 0.33), (-0.33, 0.33), (5.76, 5.86), TRIM)
        else:
            _box(bm, (a - 0.21, a + 0.21), (-0.10, 0.34), (0.0, EAVE - 0.24), TRIM, 0.015)
        if 0 < i < count:
            _box(bm, (a - 0.10, a + 0.10), (0.30, RECESS), (0.15, EAVE - 0.24), STUCCO)
    for i in range(count):
        a0, a1 = solid + i * step + 0.10, solid + (i + 1) * step - 0.10
        flip = i % 2 == 1
        door = 2.75
        x0 = a1 - 0.35 - door if flip else a0 + 0.35
        for z, high in ((0.15, 2.36), (STOREY, 2.36)):
            top = STOREY - 0.28 if z < 1 else EAVE - 0.24
            for w0, w1, h0 in ((a0, x0 - 0.09, z), (x0 + door + 0.09, a1, z), (x0 - 0.09, x0 + door + 0.09, z + high + 0.09)):
                _box(bm, (w0, w1), (RECESS, RECESS + 0.12), (h0, top), STUCCO)
            _room(bm, rng, x0, x0 + door, z, high, 3)
            lamp = a0 + 0.62 if flip else a1 - 0.62
            _box(bm, (lamp - 0.07, lamp + 0.07), (RECESS - 0.12, RECESS), (z + 1.72, z + 2.02), LAMP if rng.random() < 0.3 else WICKER)
        reach = 0.29 if columns else 0.21
        _balustrade(bm, a0 - 0.10 + reach, a1 + 0.10 - reach, 0.10, STOREY)
        for c in (-0.62, 0.55):
            _chair(bm, (a0 + a1) / 2 + c, 1.02)
    side.add(bm)
    # Small windows of the set-back top floor
    bm, set_back = bmesh.new(), 3.1
    for i in range(count):
        a = solid + (i + 0.5) * step
        if set_back + 1.2 < a < side.length - set_back - 1.2 and not columns:
            _room(bm, rng, a - 0.8, a + 0.8, 7.50, 0.92, 2, deep=0.5)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0.0, set_back - RECESS - 0.06, 0.0))
    side.add(bm)


def _roof_face(bm: bmesh.types.BMesh, points: list[Vector], mat: int = TILE) -> None:
    bm.faces.new([bm.verts.new(p) for p in points]).material_index = mat


def _roofs(bm: bmesh.types.BMesh, ring: list[Vector]) -> None:
    """Tile skirt over the loggias, top-floor walls and a low hipped roof with white eaves, ridge caps and gutters."""
    mid = sum(ring, Vector()) / 4

    def inset(by: float, z: float) -> list[Vector]:
        out = []
        for i, p in enumerate(ring):
            u, v = (ring[(i + 1) % 4] - p).normalized(), (ring[i - 1] - p).normalized()
            out.append(Vector((*(p + (u + v) * by).to_2d(), z)))
        return out

    eave, edge, wall, foot = inset(-0.85, EAVE + 0.06), inset(-0.85, EAVE - 0.14), inset(0.0, EAVE - 0.14), inset(3.1, 7.12)
    top0, top1 = inset(3.1, TOP_WALL - 0.1), inset(3.1, TOP_EAVE)
    high, high_edge = inset(2.45, TOP_EAVE + 0.02), inset(2.45, TOP_EAVE - 0.18)
    long_first = (ring[1] - ring[0]).length > (ring[2] - ring[1]).length
    ends = ((ring[3] + ring[0]) / 2, (ring[1] + ring[2]) / 2) if long_first else ((ring[0] + ring[1]) / 2, (ring[2] + ring[3]) / 2)
    ridge = [Vector((*(e + (mid - e).normalized() * 9.5).to_2d(), 10.45)) for e in ends]
    caps = []
    for i in range(4):
        j = (i + 1) % 4
        _roof_face(bm, [eave[i], eave[j], foot[j], foot[i]])
        _roof_face(bm, [edge[i], edge[j], eave[j], eave[i]], TRIM)
        _roof_face(bm, [wall[i], wall[j], edge[j], edge[i]], TRIM)
        _roof_face(bm, [top0[i], top0[j], top1[j], top1[i]], STUCCO)
        _roof_face(bm, [high_edge[i], high_edge[j], high[j], high[i]], TRIM)
        _roof_face(bm, [top1[i], top1[j], high_edge[j], high_edge[i]], TRIM)
        gable = (i % 2 == 1) == long_first
        near = ridge[0] if i in ((3, 0) if long_first else (0, 1)) else ridge[1]
        far = ridge[1] if near is ridge[0] else ridge[0]
        if gable:
            end = min(ridge, key=lambda r: (r.to_2d() - ((high[i] + high[j]) / 2).to_2d()).length)
            _roof_face(bm, [high[i], high[j], end])
        else:
            first = min(ridge, key=lambda r: (r.to_2d() - high[i].to_2d()).length)
            _roof_face(bm, [high[i], high[j], far if first is near else near, first])
        caps += [(eave[i], foot[i], 0.13), (high[i], min(ridge, key=lambda r: (r.to_2d() - high[i].to_2d()).length), 0.13)]
    caps.append((ridge[0], ridge[1], 0.15))
    for a, b, r in caps:
        run = b - a
        turn = Vector((0, 0, 1)).rotation_difference(run.normalized()).to_matrix().to_4x4()
        made = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r, radius2=r, depth=run.length, matrix=Matrix.Translation((a + b) / 2 + Vector((0, 0, 0.03))) @ turn)
        for f in {f for v in made["verts"] for f in v.link_faces}:
            f.material_index, f.smooth = TILE, True


def _surface_uv(bm: bmesh.types.BMesh) -> None:
    """Lay the scans at true size: along the wall and up it, or along the eave and up the slope on tiles."""
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    size = {i: SCANNED[n][6] for i, n in enumerate(NAMES) if n in SCANNED}
    for f in bm.faces:
        n = f.normal
        across = Vector((-n.y, n.x, 0.0)).normalized() if abs(n.z) < 0.98 else Vector((1.0, 0.0, 0.0))
        up = n.cross(across)
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.dot(across) / size.get(f.material_index, 1.0), lp.vert.co.dot(up) / size.get(f.material_index, 1.0))


def build_lodge(name: str, outline: list[tuple[float, float]], mats: list[bpy.types.Material], seed: int) -> bpy.types.Object:
    ring = [Vector((x, y, 0.0)) for x, y in outline]
    if sum(a.x * b.y - b.x * a.y for a, b in zip(ring, ring[1:] + ring[:1])) < 0:
        ring.reverse()
    middle = sum(ring, Vector()) / 4
    ring = [p - middle for p in ring]
    bm = bmesh.new()
    rng = random.Random(seed)
    for a, b in zip(ring, ring[1:] + ring[:1]):
        _loggias(Side(bm, a, b), rng, columns=(b - a).length < 40)
    _roofs(bm, ring)
    bm.normal_update()
    _surface_uv(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for mat in mats:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = middle
    bpy.context.scene.collection.objects.link(obj)
    return obj


def main(part: str = PART_ID, outlines: dict[str, list[tuple[float, float]]] = LODGES, picture: str = "court_lodges_lm_gi", ratios: tuple[float, float] = (1.0, 0.4), build=build_lodge) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    mats = _materials()
    lodges = [build(name, outline, mats, seed) for seed, (name, outline) in enumerate(outlines.items(), 3)]
    # Lawn that throws its light on the walls
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, -40, -0.02))
    lawn = bpy.context.active_object
    grass = bpy.data.materials.new("Lodge_Lawn_Bounce")
    grass.use_nodes = True
    grass.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.11, 0.14, 0.06, 1.0)
    lawn.data.materials.append(grass)

    _setup_welcome_lighting(scene)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.72
    for o in scene.objects:
        if o.type == "LIGHT" and o.data.type == "SUN":
            o.data.energy, o.data.color = 3.75, (1.0, 0.98, 0.93)
            o.rotation_euler = (-SUN_TO).to_track_quat("-Z", "Y").to_euler()
    glass = bpy.data.materials["Lodge_Glass"].node_tree.nodes["Principled BSDF"].inputs["Alpha"]
    seen, glass.default_value = glass.default_value, 0.25
    carrier = bake_venue_gi_lightmap(lodges, os.path.join(TEX_CACHE, f"{picture}.png"), scene.collection, res=2048, samples=768, margin=8, img_name="CourtLodgesLmGi")
    glass.default_value = seen

    folder = os.path.join(PARTS_ROOT, part)
    os.makedirs(folder, exist_ok=True)
    keep_fine_positions()
    lods = {}
    for lod, ratio in zip(("near", "mid"), ratios):
        pieces = []
        for lodge in lodges:
            piece = lodge.copy()
            piece.data = lodge.data.copy()
            scene.collection.objects.link(piece)
            if ratio < 1:
                mod = piece.modifiers.new("Decimate", "DECIMATE")
                mod.ratio, mod.delimit = ratio, {"UV", "MATERIAL"}
            pieces.append(piece)
        bpy.ops.object.select_all(action="DESELECT")
        for o in [*pieces, carrier]:
            o.select_set(True)
        path = os.path.join(folder, f"{part}-{lod}.glb")
        bpy.ops.export_scene.gltf(
            filepath=path, use_selection=True, export_format="GLB", export_apply=True, export_yup=True,
            export_image_format="WEBP", export_image_quality=78, export_texcoords=True, export_normals=True,
            export_meshopt_compression_enable=True,
        )
        graph = bpy.context.evaluated_depsgraph_get()
        tris = sum(len(f.vertices) - 2 for p in pieces for f in p.evaluated_get(graph).data.polygons)
        lods[lod] = {"tris": tris, "size_kb": round(os.path.getsize(path) / 1024, 1)}
        for piece in pieces:
            bpy.data.objects.remove(piece, do_unlink=True)
    with open(os.path.join(folder, "sheet.json"), "w", encoding="utf8") as f:
        json.dump({"part": part, "lods": lods}, f, indent=2)
    print("LODGES_DONE", json.dumps(lods))


if __name__ == "__main__":
    main()
