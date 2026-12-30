"""Clipped hedges, topiary cones and flower beds of the oval house garden.

Outlines are plan points in metres, measured on the garden photo laid flat with the solved camera. Every surface
carries leaf or blossom cards from garden-plants.png (see gen_garden_textures.py) over a closed leaf tile, with the
sun and contact shade stored per vertex.
"""
from __future__ import annotations

import math
import random

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

TAU = math.tau
SHADE = 0.40
Plan = list[tuple[float, float]]


def mirrored(half: Plan) -> Plan:
    """Full outline from its right half, which starts on the axis x = 0."""
    return [(-x, y) for x, y in reversed(half) if x > 1e-6] + list(half)


def smooth_path(pts: Plan, closed: bool, step: float) -> Plan:
    """Catmull-Rom curve through the measured points, resampled at an even step."""
    n = len(pts)
    dense: Plan = []
    for i in range(n if closed else n - 1):
        p = [pts[(i + k) % n] if closed else pts[min(n - 1, max(0, i + k))] for k in (-1, 0, 1, 2)]
        for j in range(12):
            t = j / 12.0
            dense.append(tuple(
                0.5 * (2 * p[1][a] + (p[2][a] - p[0][a]) * t + (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * t * t
                       + (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * t ** 3) for a in (0, 1)))
    dense.append(dense[0] if closed else pts[-1])
    out, carry = [dense[0]], 0.0
    for a, b in zip(dense, dense[1:]):
        seg = math.dist(a, b)
        while seg > 1e-9 and carry + seg >= step:
            f = (step - carry) / seg
            a = (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)
            out.append(a)
            seg, carry = math.dist(a, b), 0.0
        carry += seg
    if closed and math.dist(out[-1], out[0]) < step * 0.5:
        out.pop()
    return out


def path_normals(path: Plan, closed: bool) -> list[tuple[float, float]]:
    """Unit normals on the right hand side of the walk direction."""
    n = len(path)
    out = []
    for i in range(n):
        a = path[(i - 1) % n] if closed else path[max(0, i - 1)]
        b = path[(i + 1) % n] if closed else path[min(n - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        d = math.hypot(dx, dy) or 1.0
        out.append((dy / d, -dx / d))
    return out


class PlantMesh:
    """Collects quads with uv, normal and shade; slot 0 is the card atlas, slots 1 and 2 the closed tiles."""

    def __init__(self, sun_to: Vector, seed: int = 42) -> None:
        self.verts: list[Vector] = []
        self.normals: list[Vector] = []
        self.shade: list[float] = []
        self.uvs: list[tuple[float, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.slots: list[int] = []
        self.cards: list[tuple[Vector, Vector, Vector, float, float, int, float]] = []
        self.sun_to = sun_to.normalized()
        self.rng = random.Random(seed)

    def quad(self, pts: list[Vector], nrm: list[Vector], uv: list[tuple[float, float]], shade: list[float], slot: int) -> None:
        # Whole turns drop out of the uv: the compressed file keeps small values sharp and blurs large ones
        du, dv = math.floor(min(u for u, _ in uv)), math.floor(min(v for _, v in uv))
        uv = [(u - du, v - dv) for u, v in uv]
        base = len(self.verts)
        if (pts[1] - pts[0]).cross(pts[2] - pts[0]).dot(nrm[0] + nrm[2]) < 0:
            pts, nrm, uv, shade = pts[::-1], nrm[::-1], uv[::-1], shade[::-1]
        self.verts += pts
        self.normals += [v.normalized() for v in nrm]
        self.uvs += uv
        self.shade += shade
        self.faces.append(tuple(range(base, base + 4)))
        self.slots.append(slot)

    def card(self, foot: Vector, axis: Vector, face: Vector, w: float, h: float, cell: int, ao: float) -> None:
        self.cards.append((foot, axis.normalized(), face.normalized(), w, h, cell, ao))

    def jitter(self, amount: float) -> Vector:
        r = self.rng
        return Vector((r.uniform(-amount, amount), r.uniform(-amount, amount), r.uniform(-amount, amount)))

    def spray(self, pos: Vector, nrm: Vector, ao: float) -> None:
        """One clipped shoot that lies up the surface and leans out of it."""
        r = self.rng
        up = Vector((0, 0, 1))
        if nrm.z > 0.75:
            a = r.random() * TAU
            lay = Vector((math.cos(a), math.sin(a), 0.0))
            axis = lay * 0.80 + nrm * r.uniform(0.35, 1.0)
        else:
            side = up.cross(nrm).normalized()
            axis = nrm.cross(side) * 0.85 + side * r.uniform(-0.75, 0.75) + nrm * r.uniform(0.20, 0.75)
        s = r.uniform(0.070, 0.104)
        self.card(pos - nrm * 0.012 - axis.normalized() * s * 0.22, axis, nrm + self.jitter(0.25), s, s, 8 + r.randrange(8), ao * r.uniform(0.95, 2.05))

    def hedge(self, pts: Plan, closed: bool, thick: float, h: float, z0: float = 0.0, density: float = 300.0) -> None:
        path = smooth_path(pts, closed, 0.16)
        nrm2 = path_normals(path, closed)
        r, n = self.rng, len(path)
        half = thick * 0.5
        wob = [(r.uniform(-0.018, 0.018), r.uniform(-0.018, 0.018), r.uniform(-0.016, 0.016)) for _ in range(n)]
        # Ring of the cross section: foot, belly and shoulder on both sides
        ring = ((half, 0.0), (half, h * 0.5), (half - 0.02, h - 0.03), (half - 0.07, h), (-half + 0.07, h), (-half + 0.02, h - 0.03), (-half, h * 0.5), (-half, 0.0))
        ao = (0.34, 0.72, 0.95, 1.0, 1.0, 0.95, 0.72, 0.34)
        up = Vector((0, 0, 1))

        def at(i: int, k: int) -> Vector:
            (x, y), (nx, ny), (wa, wb, wz) = path[i], nrm2[i], wob[i]
            o, z = ring[k]
            o += wa if o > 0 else -wb
            return Vector((x + nx * o, y + ny * o, z0 + z + (wz if z > h * 0.8 else 0.0)))

        def out(i: int, k: int) -> Vector:
            v = Vector((nrm2[i][0], nrm2[i][1], 0.0)) * (1.0 if k < 4 else -1.0)
            return v if k in (0, 1, 6, 7) else (v * 0.7 + up) if k in (2, 5) else up.copy()

        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            u0, u1 = i * 0.16 / 0.62, (i + 1) * 0.16 / 0.62
            v = 0.0
            for k in range(7):
                dv = math.dist(ring[k], ring[k + 1]) / 0.62
                self.quad([at(i, k), at(j, k), at(j, k + 1), at(i, k + 1)], [out(i, k), out(j, k), out(j, k + 1), out(i, k + 1)],
                          [(u0, v), (u1, v), (u1, v + dv), (u0, v + dv)], [ao[k] * 0.62, ao[k] * 0.62, ao[k + 1] * 0.62, ao[k + 1] * 0.62], 1)
                v += dv
                area = 0.16 * dv * 0.62
                want = area * density
                for _ in range(int(want) + (r.random() < want % 1.0)):
                    s, t = r.random(), r.random()
                    pos = at(i, k).lerp(at(j, k), s).lerp(at(i, k + 1).lerp(at(j, k + 1), s), t)
                    self.spray(pos, out(i, k).lerp(out(i, k + 1), t).normalized(), ao[k] + (ao[k + 1] - ao[k]) * t)
        if not closed:
            for i, sign in ((0, -1.0), (n - 1, 1.0)):
                nx, ny = nrm2[i]
                face = Vector((-ny * sign, nx * sign, 0.0))
                a, b = at(i, 0), at(i, 7)
                c, d = at(i, 4), at(i, 3)
                self.quad([a, b, c, d], [face] * 4, [(0, 0), (thick / 0.62, 0), (thick / 0.62, h / 0.62), (0, h / 0.62)], [0.22, 0.22, 0.6, 0.6], 1)
                for _ in range(int(thick * h * density)):
                    s, t = r.random(), r.random()
                    self.spray(a.lerp(b, s).lerp(d.lerp(c, s), t), face, 0.4 + 0.6 * t)

    def cone(self, x: float, y: float, h: float, rad: float, density: float = 300.0) -> None:
        """Clipped cone with a full belly and a round head, from the outline of the photo."""
        prof = ((0.0, 0.80), (0.10, 0.96), (0.30, 1.0), (0.50, 0.95), (0.68, 0.84), (0.82, 0.67), (0.92, 0.47), (0.98, 0.24), (1.0, 0.02))
        r, sides = self.rng, 28
        rows = [[Vector((x + rad * q * math.cos(k * TAU / sides), y + rad * q * math.sin(k * TAU / sides), h * f)) for k in range(sides)] for f, q in prof]

        def out(row: int, k: int) -> Vector:
            lo, hi = prof[max(0, row - 1)], prof[min(len(prof) - 1, row + 1)]
            rise = (hi[0] - lo[0]) * h
            fall = (lo[1] - hi[1]) * rad
            a = k * TAU / sides
            return Vector((math.cos(a) * rise, math.sin(a) * rise, fall)).normalized()

        v = 0.0
        for q in range(len(prof) - 1):
            dv = math.dist((prof[q][0] * h, prof[q][1] * rad), (prof[q + 1][0] * h, prof[q + 1][1] * rad))
            aq = [0.40 + 0.60 * min(1.0, prof[q + e][0] / 0.35) for e in (0, 1)]
            for k in range(sides):
                j = (k + 1) % sides
                p = [rows[q][k], rows[q][j], rows[q + 1][j], rows[q + 1][k]]
                m = [out(q, k), out(q, j), out(q + 1, j), out(q + 1, k)]
                u = [(k + e) * TAU * rad / sides / 0.62 for e in (0, 1)]
                self.quad(p, m, [(u[0], v), (u[1], v), (u[1], v + dv / 0.62), (u[0], v + dv / 0.62)], [aq[0] * 0.62, aq[0] * 0.62, aq[1] * 0.62, aq[1] * 0.62], 1)
                want = dv * TAU * rad * (prof[q][1] + prof[q + 1][1]) * 0.5 / sides * density
                for _ in range(int(want) + (r.random() < want % 1.0)):
                    s, t = r.random(), r.random()
                    self.spray(p[0].lerp(p[1], s).lerp(p[3].lerp(p[2], s), t), m[0].lerp(m[2], 0.5), aq[0] + (aq[1] - aq[0]) * t)
            v += dv / 0.62

    def bed(self, inner: Plan, outer: Plan, belts: tuple[float, float], blossoms: float, leaves: float, keep_out: list[tuple[float, float, float]]) -> None:
        """Mounded bedding between two outlines with equal point counts: white along the rim, then a red belt, then pink; belts gives both distances from the rim in metres."""
        r, rows = self.rng, 7

        def ground(i: int, s: float, f: float) -> Vector:
            j = min(len(inner) - 1, i + 1)
            a = Vector((*inner[i], 0)).lerp(Vector((*inner[j], 0)), s)
            b = Vector((*outer[i], 0)).lerp(Vector((*outer[j], 0)), s)
            p = a.lerp(b, f)
            p.z = 0.02 + 0.15 * min(1.0, 5.0 * f, 5.0 * (1.0 - f))
            return p

        up = Vector((0, 0, 1))
        for i in range(len(inner) - 1):
            for q in range(rows):
                p = [ground(i, 0, q / rows), ground(i, 1, q / rows), ground(i, 1, (q + 1) / rows), ground(i, 0, (q + 1) / rows)]
                self.quad(p, [up] * 4, [(v.x / 0.9, v.y / 0.9) for v in p], [0.75] * 4, 2)
                area = ((p[1] - p[0]).cross(p[3] - p[0]).length + (p[1] - p[2]).cross(p[3] - p[2]).length) * 0.5
                for rate, is_bloom in ((leaves, False), (blossoms, True)):
                    want = area * rate
                    for _ in range(int(want) + (r.random() < want % 1.0)):
                        f = (q + r.random()) / rows
                        pos = ground(i, r.random(), f)
                        if any(math.hypot(pos.x - x, pos.y - y) < rad for x, y, rad in keep_out):
                            continue
                        lift = r.random()
                        pos.z += 0.03 + 0.10 * lift
                        away = (1.0 - f) * math.dist(inner[i], outer[i]) + r.uniform(-0.18, 0.18)
                        rim = away < belts[0]
                        a = r.random() * TAU
                        lay = Vector((math.cos(a), math.sin(a), 0.0))
                        if is_bloom:
                            if rim and r.random() < 0.62:
                                continue
                            red = r.random() < (0.38 if away < belts[1] else 0.05)
                            cell = 3 if rim else 2 if red else (1 if r.random() < 0.14 else 0)
                            face = up + Vector((r.uniform(-0.55, 0.55), r.uniform(-0.85, 0.35), 0.0))
                            s = r.uniform(0.056, 0.086)
                            pos.z += 0.035
                            self.card(pos, lay, face, s, s, cell, r.uniform(0.85, 1.05) if rim else r.uniform(0.34, 1.0) * (0.75 if red else 1.0))
                        else:
                            s = r.uniform(0.070, 0.115)
                            tone = (0.36 + 0.80 * lift) * (1.9 if rim else 1.0)
                            self.card(pos, lay + up * r.uniform(-0.1, 0.9), up + lay * -0.4 + self.jitter(0.3), s * 0.72, s, 4 + r.randrange(4), tone)

    def build(self, name: str, materials: list[bpy.types.Material]) -> bpy.types.Object:
        """Test every vertex and card against the closed bodies for sun, then write one mesh."""
        body = BVHTree.FromPolygons([tuple(v) for v in self.verts], self.faces)

        def sun(p: Vector, n: Vector) -> float:
            hit = body.ray_cast(p + n * 0.09 + Vector((0, 0, 0.02)), self.sun_to, 9.0)[0]
            return SHADE if hit is not None else 1.0

        for i, (p, n) in enumerate(zip(self.verts, self.normals)):
            self.shade[i] *= sun(p, n)
        for foot, axis, face, w, h, cell, ao in self.cards:
            side = axis.cross(face).normalized()
            nrm = side.cross(axis).normalized()
            if nrm.dot(face) < 0:
                nrm = -nrm
            lit = ao * sun(foot, face)
            hw = side * (w * 0.5)
            pts = [foot - hw, foot + hw, foot + hw + axis * h, foot - hw + axis * h]
            u0, v0, e = (cell % 4) * 0.25, 1.0 - (cell // 4 + 1) * 0.25, 0.004
            uv = [(u0 + e, v0 + e), (u0 + 0.25 - e, v0 + e), (u0 + 0.25 - e, v0 + 0.25 - e), (u0 + e, v0 + 0.25 - e)]
            soft = (face * 0.75 + nrm * 0.25).normalized()
            low = lit * (0.62 if cell >= 4 else 1.0)
            self.quad(pts, [soft] * 4, uv, [low, low, lit, lit], 0)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        for m in materials:
            mesh.materials.append(m)
        mesh.polygons.foreach_set("material_index", self.slots)
        mesh.polygons.foreach_set("use_smooth", [True] * len(self.faces))
        layer = mesh.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", [c for uv in self.uvs for c in uv])
        col = mesh.color_attributes.new(name="Shade", type="BYTE_COLOR", domain="POINT")
        col.data.foreach_set("color", [c for s in self.shade for c in (min(1.0, s * 0.5), min(1.0, s * 0.5), min(1.0, s * 0.5), 1.0)])
        mesh.color_attributes.active_color = col
        mesh.update()
        mesh.normals_split_custom_set_from_vertices([tuple(v) for v in self.normals])
        print(f"PLANTS {name}: {len(self.cards)} cards, {len(self.faces) * 2} tris")
        return bpy.data.objects.new(name, mesh)
