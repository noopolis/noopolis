"""Shared pieces of the arrival houses: picture lines turned into places, roofs, columns, windows, lanterns, surfaces."""
from __future__ import annotations

import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from build_court_lodges import Side, _box
from build_welcome_front import TEX_CACHE, _prepare_tinted_scan
from classical_parts import _lathe_bm
from materials import PBR_ROOT

EYE, YAW, FOCAL, MIDDLE, HORIZON = Vector((56.017, -0.906, 1.8)), 1.3981, 1068.8, 750.0, 278.1
GROUND = 0.25
# Walls and posts go down to the lower ground behind the drive
FOOT = GROUND - 0.30
SCANS = os.path.join(os.environ.get("DORAL_PARTS", ""), "scanned-textures")
# Scanned surface, picture size, tint, tint share (below zero: more contrast around that colour), roughness, normal strength, metres of one repeat
SCANNED = {
    "House_Stucco": ("white_plaster_02", 256, (0.86, 0.74, 0.55), 0.88, 0.90, 0.30, 2.4),
    "House_Stucco_Wing": ("white_plaster_02", 256, (0.86, 0.74, 0.55), 0.88, 0.90, 0.30, 2.4),
    "House_Stucco_Gable": ("white_plaster_02", 256, (0.86, 0.74, 0.55), 0.88, 0.90, 0.30, 2.4),
    "House_Stucco_Shop": ("white_plaster_02", 256, (0.86, 0.74, 0.55), 0.88, 0.90, 0.30, 2.4),
    "House_Tile": ("clay_roof_tiles_02", 1024, (0.60, 0.27, 0.17), 0.20, 0.85, 1.0, 7.0),
    "House_Coral": (os.path.join(SCANS, "coral_stone_wall"), 1024, (0.60, 0.56, 0.51), 0.0, 0.95, 1.0, 3.4),
    "House_Shrub": (os.path.join(SCANS, "leafy_grass"), 256, (0.07, 0.10, 0.035), 0.55, 0.95, 1.0, 1.1),
    "House_Floor": ("pavement_02", 256, (0.30, 0.25, 0.21), 0.60, 0.85, 0.6, 2.4),
}
# Pale stones with dark joints, and tiles without the lilac of their old grey ones: depth, share of own colours
OWN_LIGHT = {"House_Coral": (5.0, 0.5), "House_Tile": (1.3, 0.3)}
# Colour, roughness, glow
PLAIN = {
    "House_Trim": ((0.82, 0.75, 0.62), 0.75, 0.0),
    "House_Soffit": ((0.10, 0.072, 0.048), 0.92, 0.0),
    "House_Eave": ((0.46, 0.39, 0.32), 0.80, 0.0),
    "House_Dark": ((0.022, 0.020, 0.017), 0.70, 0.0),
    "House_Pane": ((0.030, 0.038, 0.040), 0.25, 0.0),
    "House_Frame": ((0.86, 0.83, 0.75), 0.60, 0.0),
    "House_Wood": ((0.10, 0.030, 0.014), 0.55, 0.0),
    "House_Iron": ((0.018, 0.015, 0.012), 0.50, 0.0),
    "House_Curtain": ((0.62, 0.52, 0.34), 0.90, 0.0),
    "House_Point": ((1.0, 0.62, 0.24), 0.60, 3.0),
    "House_Post": ((0.82, 0.75, 0.62), 0.75, 0.0),
}
NAMES = [*SCANNED, *PLAIN]
# Wall lamps that light the wall behind them: place and power, for the light bake
LAMPS: list[tuple[tuple[float, float, float], float]] = []
STUCCO, STUCCO_WING, STUCCO_GABLE, STUCCO_SHOP, TILE, CORAL, SHRUB, FLOOR, TRIM, SOFFIT, EAVE, DARK, PANE, FRAME, WOOD, IRON, CURTAIN, POINT, POST = range(len(NAMES))


def at(u: float, far: float) -> Vector:
    side = (u - MIDDLE) / FOCAL * far
    return Vector((EYE.x - math.sin(YAW) * far + math.cos(YAW) * side, EYE.y + math.cos(YAW) * far + math.sin(YAW) * side, 0.0))


def up(v: float, far: float) -> float:
    return EYE.z + (HORIZON - v) / FOCAL * far


class House(Side):
    """A front line from left to right as seen from the drive; d goes into the building."""

    def __init__(self, bm: bmesh.types.BMesh, start: Vector, end: Vector) -> None:
        super().__init__(bm, start, end)
        self.start, self.along = start, (end - start).normalized()
        self.part = bmesh.new()

    def a(self, u: float, d: float = 0.0) -> float:
        """Place along the front that shows in picture column u, d metres behind the front line."""
        o = self.start + Vector((-self.along.y, self.along.x, 0.0)) * d - EYE
        ray = at(u, 1.0) - Vector((EYE.x, EYE.y, 0.0))
        return (ray.x * o.y - ray.y * o.x) / (self.along.x * ray.y - self.along.y * ray.x)

    def high(self, u: float, v: float, d: float = 0.0) -> float:
        """Height of picture point u, v on the wall d metres behind the front line."""
        spot = self.start + self.along * self.a(u, d) + Vector((-self.along.y, self.along.x, 0.0)) * d - EYE
        return up(v, spot.y * math.cos(YAW) - spot.x * math.sin(YAW))

    def box(self, a: tuple[float, float], d: tuple[float, float], z: tuple[float, float], mat: int, bevel: float = 0.0) -> None:
        _box(self.part, a, d, z, mat, bevel)

    def face(self, points: list[tuple[float, float, float]], mat: int) -> None:
        self.part.faces.new([self.part.verts.new(p) for p in points]).material_index = mat

    def turned(self, a: float, d: float, profile: list[tuple[float, float]], mat: int, sides: int = 16) -> None:
        shape = bmesh.new()
        _lathe_bm(shape, profile, sides=sides, mat_idx=mat)
        bmesh.ops.translate(shape, verts=shape.verts, vec=(a, d, 0.0))
        mesh = bpy.data.meshes.new("turned")
        shape.to_mesh(mesh)
        shape.free()
        self.part.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)

    def column(self, a: float, d: float, top: float, r: float = 0.36, flare: float = 1.16, mat: int = TRIM) -> None:
        self.box((a - r * 1.45, a + r * 1.45), (d - r * 1.45, d + r * 1.45), (FOOT, GROUND + 0.35), mat, 0.03)
        self.turned(a, d, [(r * 1.25, GROUND + 0.35), (r * 1.25, GROUND + 0.48), (r, GROUND + 0.60), (r * 0.90, top - r * 3.4), (r * 1.05, top - r * 3.2),
                           (r * 0.93, top - r * 3.0), (r * (0.6 + flare * 0.35), top - r * 1.8), (r * flare, top - r * 0.6)], mat)
        w = r * (flare + 0.12)
        self.box((a - w, a + w), (d - w, d + w), (top - r * 0.6, top), mat, 0.02)

    def lantern(self, a: float, d: float, z: float, size: float = 1.0, power: float = 0.0) -> None:
        """Iron wall lantern with one small bulb; with power it also lights the wall."""
        if power:
            LAMPS.append((tuple(self.frame @ Vector((a, d - 0.45, z - 0.35))), power))
        self.box((a - 0.10 * size, a + 0.10 * size), (d - 0.26 * size, d - 0.06 * size), (z - 0.02, z + 0.30 * size), IRON)
        self.box((a - 0.02, a + 0.02), (d - 0.18 * size, d), (z + 0.30 * size, z + 0.52 * size), IRON)
        self.box((a - 0.06 * size, a + 0.06 * size), (d - 0.29 * size, d - 0.27 * size), (z + 0.04, z + 0.17 * size), POINT)

    def roof(self, a: tuple[float, float], d: tuple[float, float], ridge_a: tuple[float, float], ridge_d: float, eave: float, ridge: float, band: float = 0.45, trim: int = TRIM) -> None:
        """Low tiled hip roof with a white band under the eave, a dark soffit and round tile ends."""
        (a0, a1), (d0, d1), (r0, r1) = a, d, ridge_a
        for quad in ([(a0, d0, eave), (a1, d0, eave), (r1, ridge_d, ridge), (r0, ridge_d, ridge)], [(a1, d1, eave), (a0, d1, eave), (r0, ridge_d, ridge), (r1, ridge_d, ridge)],
                     [(a0, d1, eave), (a0, d0, eave), (r0, ridge_d, ridge)], [(a1, d0, eave), (a1, d1, eave), (r1, ridge_d, ridge)]):
            self.face(quad, TILE)
        self.box((a0 + 0.10, a1 - 0.10), (d0 + 0.10, d1 - 0.10), (eave - band * 0.45, eave - 0.01), trim)
        self.box((a0 + 0.28, a1 - 0.28), (d0 + 0.28, d1 - 0.28), (eave - band, eave - band * 0.45), trim)
        self.box((a0 + 0.40, a1 - 0.40), (d0 + 0.40, d1 - 0.40), (eave - band - 0.05, eave - band), SOFFIT)
        self.tile_ends((a0, d0), (a1, d0), eave)
        self.tile_ends((a0, d1), (a0, d0), eave)
        for p, q in (((a0, d0, eave), (r0, ridge_d, ridge)), ((a1, d0, eave), (r1, ridge_d, ridge)), ((r0, ridge_d, ridge), (r1, ridge_d, ridge))):
            self.cap(Vector(p), Vector(q))

    def tile_ends(self, p: tuple[float, float], q: tuple[float, float], z: float) -> None:
        run = Vector((q[0] - p[0], q[1] - p[1], 0.0))
        count = max(2, round(run.length / 0.34))
        out = Vector((run.y, -run.x, 0.0)).normalized()
        step = run / count
        for k in range(count):
            c = Vector((p[0], p[1], z)) + step * (k + 0.5)
            ring = [c + step * 0.42 * math.cos(t * math.pi / 3) + Vector((0, 0, 0.09 * math.sin(t * math.pi / 3) - 0.02)) for t in range(4)]
            front, back = ([self.part.verts.new(v + out * o) for v in ring] for o in (0.05, -0.30))
            for i in range(3):
                f = self.part.faces.new((front[i], back[i], back[i + 1], front[i + 1]))
                f.material_index, f.smooth = TILE, True
            self.part.faces.new(front[::-1]).material_index = TILE

    def cap(self, p: Vector, q: Vector, r: float = 0.13) -> None:
        run = (q - p).normalized()
        side = run.cross(Vector((0, 0, 1))).normalized() * r
        rise = Vector((0, 0, r))
        ends = [[self.part.verts.new(e + s) for s in (side, side * 0.7 + rise * 0.8, rise, rise * 0.8 - side * 0.7, -side)] for e in (p, q)]
        for i in range(4):
            f = self.part.faces.new((ends[0][i], ends[1][i], ends[1][i + 1], ends[0][i + 1]))
            f.material_index, f.smooth = TILE, True

    def window(self, a: tuple[float, float], d: float, z: tuple[float, float], panes: int, rows: int = 1, frame: int = FRAME, pane: int = PANE, bar: float = 0.05, sash: bool = False) -> None:
        self.box(a, (d - 0.03, d + 0.02), z, pane)
        if sash:
            for k in range(panes):
                self.window((a[0] + (a[1] - a[0]) * k / panes + bar * 1.5, a[0] + (a[1] - a[0]) * (k + 1) / panes - bar * 1.5), d - 0.005, (z[0] + bar, z[1] - bar), 1, rows, IRON, pane, 0.035)
        for k in range(panes + 1):
            x = a[0] + (a[1] - a[0]) * k / panes
            self.box((x - bar, x + bar), (d - 0.10, d - 0.02), z, frame)
        for k in range(rows + 1):
            h = z[0] + (z[1] - z[0]) * k / rows
            self.box((a[0] - bar, a[1] + bar), (d - 0.09, d - 0.025), (h - bar * 0.8, h + bar * 0.8), frame)

    def rubble(self, line: list[tuple[float, float]], z: tuple[float, float], stone: float = 0.50) -> None:
        """Rough stone facing: each stone stands a little in front of the next, edges run crooked."""
        (a0, d0), (a1, d1) = line
        dice, run = random.Random(11), Vector((a1 - a0, d1 - d0, 0.0))
        out = Vector((run.y, -run.x, 0.0)).normalized()
        nx, nz = round(run.length / stone), round((z[1] - z[0]) / (stone * 0.8))
        rows = []
        for j in range(nz + 1):
            row = []
            for i in range(nx + 1):
                edge_a, edge_z = i in (0, nx), j in (0, nz)
                s = (i + (0.0 if edge_a else dice.uniform(-0.28, 0.28) + (j % 2) * 0.3)) / nx
                t = (j + (0.0 if edge_z else dice.uniform(-0.25, 0.25))) / nz
                spot = Vector((a0, d0, z[0] + (z[1] - z[0]) * t)) + run * s + out * (0.0 if edge_a else dice.uniform(-0.15, 0.17))
                row.append(self.part.verts.new(spot))
            rows.append(row)
        for j in range(nz):
            for i in range(nx):
                self.part.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i])).material_index = CORAL

    def shrubs(self, a: tuple[float, float], d: tuple[float, float], top: float) -> None:
        """Clipped hedge: a full core with small leaves standing off its front, ends and top."""
        self.box(a, d, (FOOT, top - 0.06), SHRUB, 0.10)
        dice, long, deep = random.Random(round(a[0] * 100)), a[1] - a[0], d[1] - d[0]
        faces = (((a[0], d[0]), (long, 0.0), (0.0, -1.0)), ((a[0], d[1]), (0.0, -deep), (-1.0, 0.0)), ((a[1], d[0]), (0.0, deep), (1.0, 0.0)), ((a[0], d[0]), (long, 0.0), None))
        for (a0, d0), (run_a, run_d), out in faces:
            area = math.hypot(run_a, run_d) * (top - GROUND if out else deep)
            for _ in range(round(area * 28)):
                k = dice.random()
                spot = Vector((a0 + run_a * k, d0 + run_d * k, dice.uniform(GROUND, top))) + Vector((*(out or (0.0, 0.0)), 0.0)) * 0.02
                if not out:
                    spot += Vector((0.0, dice.random() * deep, 0.0))
                    spot.z = top - 0.05
                side = Vector((dice.uniform(-1, 1), dice.uniform(-1, 1), dice.uniform(-1, 1))).normalized() * 0.07
                lift = (Vector((*(out or (0.0, 0.0)), 0.0 if out else 1.0)) + Vector((dice.uniform(-0.8, 0.8), dice.uniform(-0.8, 0.8), dice.uniform(-0.3, 0.8)))).normalized() * 0.14
                self.part.faces.new([self.part.verts.new(spot + v) for v in (-side, side, lift + side * 0.5, lift - side * 0.5)]).material_index = SHRUB

    def done(self) -> None:
        self.add(self.part)


def _one_colour(path: str, depth: float, own: float) -> None:
    """Keeps the light and dark of a scan, stronger by depth, and only a share of the colours that differ from its mean."""
    image = bpy.data.images.load(path, check_existing=False)
    pixels = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(pixels)
    colour = pixels.reshape(-1, 4)[:, :3]
    mean, light = colour.mean(0), (colour @ np.array((0.2126, 0.7152, 0.0722), np.float32))[:, None] + 1e-4
    share = light / light.mean()
    colour[:] = np.clip(mean * share**depth * (1.0 - own + own * colour / share / mean), 0.0, 1.0)
    image.pixels.foreach_set(pixels)
    image.save()
    bpy.data.images.remove(image)


def materials() -> list[bpy.types.Material]:
    out = []
    for name in NAMES:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        if name in SCANNED:
            folder, size, tint, mix, rough, bump, _ = SCANNED[name]
            source = os.path.join(PBR_ROOT, folder)
            files = sorted(os.listdir(source))
            for kind, is_color in (("diff", True), ("nor", False)):
                path = os.path.join(TEX_CACHE, f"{name.removesuffix('_Wing').removesuffix('_Gable').removesuffix('_Shop')}_{kind}_{'_'.join(f'{c:g}' for c in (*tint, mix))}.png")
                scan = next(f for f in files if kind in f.lower() and f.lower().endswith((".jpg", ".png")))
                _prepare_tinted_scan(os.path.join(source, scan), path, size, tint if is_color else (1, 1, 1), mix if is_color else 0.0, is_color)
                if name in OWN_LIGHT and is_color:
                    _one_colour(path, *OWN_LIGHT[name])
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
            color, rough, glow = PLAIN[name]
            bsdf.inputs["Base Color"].default_value = (*color, 1.0)
            bsdf.inputs["Roughness"].default_value = rough
            if glow:
                bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
                bsdf.inputs["Emission Strength"].default_value = glow
        out.append(mat)
    return out


def surface_uv(bm: bmesh.types.BMesh) -> None:
    uv = bm.loops.layers.uv.new("UVMap")
    size = {i: SCANNED[n][6] for i, n in enumerate(NAMES) if n in SCANNED}
    for f in bm.faces:
        if f.material_index not in size:
            continue
        n = f.normal
        across = Vector((-n.y, n.x, 0.0)).normalized() if abs(n.z) < 0.995 else Vector((1.0, 0.0, 0.0))
        rise = n.cross(across)
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.dot(across) / size[f.material_index], lp.vert.co.dot(rise) / size[f.material_index])


def face_outward(bm: bmesh.types.BMesh) -> None:
    """Single sheets (gables, roofs, stone facing, leaves) turn their front to the side that sees more open sky."""
    bm.faces.ensure_lookup_table()
    tree, seen = BVHTree.FromBMesh(bm), set()
    dice = random.Random(5)
    rays = [Vector((dice.gauss(0, 1), dice.gauss(0, 1), dice.gauss(0.4, 1))).normalized() for _ in range(24)]
    for first in bm.faces:
        if first in seen:
            continue
        island, queue = [], [first]
        seen.add(first)
        while queue:
            f = queue.pop()
            island.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g)
                        queue.append(g)
        if all(e.is_manifold for f in island for e in f.edges):
            continue
        votes = {}
        for f in island:
            spot, n = f.calc_center_median(), f.normal
            free = [sum(1 for v in rays if v.dot(n) * side > 0.05 and not tree.ray_cast(spot + n * side * 0.02, v, 60.0)[0]) for side in (1, -1)]
            votes[f] = free[0] - free[1]
        # The crooked stones of one wall decide together
        stones = sum(v for f, v in votes.items() if f.material_index == CORAL)
        for f, vote in votes.items():
            if (stones if f.material_index == CORAL else vote) < 0:
                f.normal_flip()
