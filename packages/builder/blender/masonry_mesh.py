"""The mesh of a stone building: faces with their own normals and one of a few finishes, all in one drawable mesh.

Frame: `u` along the building, `v` to its left, `h` above the ground, all in metres. A `Side` is a wall to build on, with
its own place `s` along it, height `h` and distance `o` out of it, whether the wall is flat or round.
"""
import math
from contextlib import contextmanager
import numpy as np

# The finishes by the number the shader knows them by (landmark-stone-shader.ts).
FINISH = {name: i for i, name in enumerate((
    "stone", "column", "plaster", "statue", "copper", "gold", "roof", "glass", "dark", "step", "bronze", "door", "rib", "relief", "verdigris", "marble", "grille", "mask", "tablet", "veined",
    "flute", "frieze", "granite", "coping", "sash"))}


class Masonry:
    """Triangles with a normal, a finish and a seed at each corner."""

    def __init__(self) -> None:
        self.points, self.normals, self.finish, self.seed, self.triangles = [], [], [], [], []
        self.count, self.next_seed = 0, 0
        self.casts = []
        self.turn, self.move = np.eye(3), np.zeros(3)

    @contextmanager
    def at(self, u: float, v: float, h: float, turn: float = 0.0, scale=(1.0, 1.0, 1.0)):
        """Builds in a frame of its own: at a place, turned to the left by `turn` radians."""
        kept = self.turn, self.move
        c, s = math.cos(turn), math.sin(turn)
        self.move = self.turn @ np.array((u, v, h), float) + self.move
        self.turn = self.turn @ np.array(((c, -s, 0), (s, c, 0), (0, 0, 1)), float) @ np.diag(np.array(scale, float))
        try:
            yield self
        finally:
            self.turn, self.move = kept

    def fresh(self) -> None:
        """Gives what follows another tone of its stone."""
        self.next_seed = (self.next_seed * 73 + 41) % 251

    def add(self, points, triangles, normals, finish: str) -> None:
        p = np.asarray(points, float).reshape(-1, 3)
        n = np.asarray(normals, float).reshape(-1, 3) @ np.linalg.inv(self.turn)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        self.points.append(p @ self.turn.T + self.move)
        self.normals.append(n)
        self.finish.append(np.full(len(p), FINISH[finish], np.uint8))
        self.seed.append(np.full(len(p), self.next_seed, np.uint8))
        self.triangles.append(np.asarray(triangles, int).reshape(-1, 3) + self.count)
        self.count += len(p)

    def face(self, points, finish: str = "stone") -> None:
        """A flat convex face, its corners to the left seen from outside."""
        p = np.asarray(points, float)
        q = np.roll(p, -1, axis=0)
        n = np.cross(p, q).sum(axis=0)
        if np.linalg.norm(n) < 1e-9:
            return
        self.add(p, [(0, i, i + 1) for i in range(1, len(p) - 1)], np.tile(n, (len(p), 1)), finish)

    def box(self, u0, u1, v0, v1, h0, h1, finish="stone", top=None, bottom=False) -> None:
        a, b, c, d = (u0, v0), (u1, v0), (u1, v1), (u0, v1)
        for p, q in ((a, b), (b, c), (c, d), (d, a)):
            self.face([(*p, h0), (*q, h0), (*q, h1), (*p, h1)], finish)
        self.face([(*p, h1) for p in (a, b, c, d)], top or finish)
        if bottom:
            self.face([(*p, h0) for p in (d, c, b, a)], finish)

    def lathe(self, profile, sides: int, finish="stone", start=0.0, sweep=math.tau, crease=0.75) -> None:
        """A turned body: (radius, height) from the bottom up. Bends flatter than `crease` radians run smooth."""
        profile = [np.array(p, float) for p in profile]
        bends = []
        for a, b in zip(profile, profile[1:]):
            d = b - a
            bends.append(np.array((d[1], -d[0])) / max(np.linalg.norm(d), 1e-9))
        smooth = [i > 0 and i < len(bends) and float(bends[i - 1] @ bends[i]) > math.cos(crease) for i in range(len(profile))]
        angles = start + np.linspace(0.0, sweep, sides + 1)
        ring = np.column_stack((np.cos(angles), np.sin(angles)))
        for i, (a, b) in enumerate(zip(profile, profile[1:])):
            if np.linalg.norm(b - a) < 1e-6:
                continue
            na = bends[i - 1] + bends[i] if smooth[i] else bends[i]
            nb = bends[i] + bends[i + 1] if smooth[i + 1] else bends[i]
            low = np.column_stack((ring * a[0], np.full(sides + 1, a[1])))
            high = np.column_stack((ring * b[0], np.full(sides + 1, b[1])))
            normals = np.vstack([np.column_stack((ring * n[0], np.full(sides + 1, n[1]))) for n in (na, nb)])
            k, w = np.arange(sides), sides + 1
            tris = []
            if a[0] > 1e-6:
                tris.append(np.column_stack((k, k + 1, k + 1 + w)))
            if b[0] > 1e-6:
                tris.append(np.column_stack((k, k + 1 + w, k + w)))
            self.add(np.vstack((low, high)), np.vstack(tris), normals, finish)

    def disc(self, radius: float, h: float, sides: int, finish="stone") -> None:
        self.face([(radius * math.cos(k * math.tau / sides), radius * math.sin(k * math.tau / sides), h) for k in range(sides)], finish)

    def moulding(self, profile, path, finish="stone", closed=False, finishes=None) -> None:
        """Runs a profile of (out, height) points, from the bottom up, along level (u, v) corners with mitred joints. Out is
        to the right of the way."""
        path = [np.array(p, float) for p in path]
        n = len(path)
        ways = [path[(i + 1) % n] - path[i] for i in range(n if closed else n - 1)]
        rights = [np.array((w[1], -w[0])) / np.linalg.norm(w) for w in ways]
        mitres = []
        for i in range(n):
            a = rights[i - 1] if closed or i > 0 else rights[0]
            b = rights[i % len(rights)] if closed or i < n - 1 else rights[-1]
            mitres.append((a + b) / max(1.0 + float(a @ b), 0.2))
        for i in range(len(ways)):
            j = (i + 1) % n
            for k, ((o0, h0), (o1, h1)) in enumerate(zip(profile, profile[1:])):
                self.face([(*(path[i] + mitres[i] * o0), h0), (*(path[j] + mitres[j] * o0), h0),
                           (*(path[j] + mitres[j] * o1), h1), (*(path[i] + mitres[i] * o1), h1)], finishes.get((i, k), finish) if finishes else finish)

    def arrays(self):
        return (np.vstack(self.points), np.vstack(self.normals), np.concatenate(self.finish), np.concatenate(self.seed),
                np.vstack(self.triangles))


class Side:
    """A wall to build on: a flat one from (u, v) `a` to `b`, outside to the right of the way, or a round one."""

    def __init__(self, mesh: Masonry, a, b) -> None:
        self.mesh, self.a = mesh, np.array(a, float)
        way = np.array(b, float) - self.a
        self.length = float(np.linalg.norm(way))
        self.way = way / self.length
        self.out = np.array((self.way[1], -self.way[0]))
        self.step = math.inf

    def point(self, s: float, h: float, o: float = 0.0):
        return (*(self.a + self.way * s + self.out * o), h)

    def cuts(self, s0: float, s1: float) -> list[float]:
        return list(np.linspace(s0, s1, max(1, math.ceil((s1 - s0) / self.step - 1e-6)) + 1))

    def patch(self, s0, s1, h0, h1, o=0.0, finish="stone", o1=None) -> None:
        o1 = o if o1 is None else o1
        for a, b in zip(self.cuts(s0, s1), self.cuts(s0, s1)[1:]):
            self.mesh.face([self.point(a, h0, o), self.point(b, h0, o), self.point(b, h1, o1), self.point(a, h1, o1)], finish)

    def box(self, s0, s1, h0, h1, o0, o1, finish="stone") -> None:
        """A block standing out of the wall from `o0` to `o1`."""
        p, face = self.point, self.mesh.face
        self.patch(s0, s1, h0, h1, o1, finish)
        for a, b in zip(self.cuts(s0, s1), self.cuts(s0, s1)[1:]):
            face([p(a, h1, o1), p(b, h1, o1), p(b, h1, o0), p(a, h1, o0)], finish)
            face([p(a, h0, o0), p(b, h0, o0), p(b, h0, o1), p(a, h0, o1)], finish)
        face([p(s0, h0, o0), p(s0, h0, o1), p(s0, h1, o1), p(s0, h1, o0)], finish)
        face([p(s1, h0, o1), p(s1, h0, o0), p(s1, h1, o0), p(s1, h1, o1)], finish)

    def prism(self, outline, o0, o1, finish="stone") -> None:
        """A block with an upright (s, h) outline, its corners to the left seen from outside."""
        p = self.point
        self.mesh.face([p(s, h, o1) for s, h in outline], finish)
        for (s0, h0), (s1, h1) in zip(outline, outline[1:] + outline[:1]):
            self.mesh.face([p(s0, h0, o0), p(s1, h1, o0), p(s1, h1, o1), p(s0, h0, o1)], finish)

    def wall(self, s0, s1, h0, h1, openings=(), finish="stone", cell=2.4) -> None:
        """A wall with openings: (s, h, width, height, depth, back finish, round head)."""
        mesh, p = self.mesh, self.point
        ss, hs = {s0, s1}, {h0, h1}
        for s, h, w, t, *_ in openings:
            ss |= {s - w / 2, s + w / 2}
            hs |= {h, h + t}
        grid = lambda cuts: [x for a, b in zip(sorted(cuts), sorted(cuts)[1:]) for x in np.linspace(a, b, max(1, round((b - a) / cell)) + 1)[:-1]] + [max(cuts)]
        ss, hs = grid(ss), grid(hs)
        for a, b in zip(ss, ss[1:]):
            for c, d in zip(hs, hs[1:]):
                if b - a < 1e-6 or d - c < 1e-6:
                    continue
                m, k = (a + b) / 2, (c + d) / 2
                if not any(abs(m - s) < w / 2 and h < k < h + t for s, h, w, t, *_ in openings):
                    self.patch(a, b, c, d, 0.0, finish)
        for s, h, w, t, depth, back, arched in openings:
            a, b = s - w / 2, s + w / 2
            spring = h + t - w / 2 if arched else h + t
            mesh.face([p(a, h, 0), p(a, h, -depth), p(a, spring, -depth), p(a, spring, 0)], finish)
            mesh.face([p(b, h, 0), p(b, h, -depth), p(b, spring, -depth), p(b, spring, 0)][::-1], finish)
            mesh.face([p(a, h, -depth), p(a, h, 0), p(b, h, 0), p(b, h, -depth)], finish)
            if not arched:
                mesh.face([p(a, h + t, 0), p(a, h + t, -depth), p(b, h + t, -depth), p(b, h + t, 0)], finish)
                if back == "sash":
                    self.sash(a, b, h, h + t, -depth)
                    continue
                self.patch(a, b, h, h + t, -depth, back)
                if back == "glass":
                    self.bars(a, b, h, h + t, 0.05 - depth)
                continue
            turn = [math.pi - k * math.pi / 8 for k in range(9)]
            arc = [(s + w / 2 * math.cos(q), spring + w / 2 * math.sin(q)) for q in turn]
            for (s2, h2), (s3, h3) in zip(arc, arc[1:]):
                mesh.face([p(s2, h2, 0), p(s2, h2, -depth), p(s3, h3, -depth), p(s3, h3, 0)], finish)
                edge = a if (s2 + s3) / 2 < s else b
                mesh.face([p(s2, h2), p(s3, h3), p(edge, h + t)], finish)
            mesh.face([p(a, h, -depth), p(b, h, -depth)] + [p(q, k, -depth) for q, k in reversed(arc)], back)

    def ring(self, s, h, outer, inner, thick, finish="stone", sides: int = 12) -> None:
        """An upright ring, seen from both sides: a wheel's rim, the scroll of a capital."""
        turns = [k * math.tau / sides for k in range(sides)]
        at = lambda r, o: [self.point(s + r * math.cos(t), h + r * math.sin(t), o) for t in turns]
        a, b, c, d = at(outer, thick), at(inner, thick), at(outer, -thick), at(inner, -thick)
        for k in range(sides):
            j = (k + 1) % sides
            self.mesh.face([a[k], a[j], b[j], b[k]], finish)
            self.mesh.face([c[j], c[k], d[k], d[j]], finish)
            self.mesh.face([c[k], c[j], a[j], a[k]], finish)
            if inner > 0:
                self.mesh.face([b[k], b[j], d[j], d[k]], finish)

    def sash(self, a, b, low, high, depth) -> None:
        """A recessed pane with a 7 cm bevel. Store the grid and corner in the seed byte."""
        across = min(8, max(2, 2 * round((b - a) / .76)))
        up = min(15, max(5, round((high - low) / .45)))
        code = (across // 2 - 1) * 16 + up
        outer = [(a, low), (b, low), (b, high), (a, high)]
        inner = [(a + .065, low + .065), (b - .065, low + .065), (b - .065, high - .065), (a + .065, high - .065)]
        rim = [self.point(x, y, depth + .07) for x, y in outer]
        glass = [self.point(x, y, depth) for x, y in inner]
        for j in range(4):
            self.mesh.face([rim[j - 1], rim[j], glass[j], glass[j - 1]], "bronze")
        self.mesh.face(glass, "sash")
        self.mesh.seed[-1][:] = code * 4 + np.array([0, 1, 3, 2])

    def bars(self, s0, s1, h0, h1, o, pane=0.52, wide=0.045) -> None:
        """The bars of a window, one face each."""
        across, up = max(2, round((s1 - s0) / pane)), max(2, round((h1 - h0) / pane))
        for k in range(across + 1):
            s = min(max(s0 + (s1 - s0) * k / across, s0 + wide), s1 - wide)
            self.patch(s - wide, s + wide, h0, h1, o, "bronze")
        for k in range(up + 1):
            h = min(max(h0 + (h1 - h0) * k / up, h0 + wide), h1 - wide)
            self.patch(s0, s1, h - wide, h + wide, o, "bronze")


class Round(Side):
    """The outside of a round wall: `s` runs to the left around it from the angle `start`."""

    def __init__(self, mesh: Masonry, radius: float, start: float = 0.0, step: float = 1.0) -> None:
        self.mesh, self.radius, self.start, self.step = mesh, radius, start, step
        self.length = math.tau * radius

    def point(self, s: float, h: float, o: float = 0.0):
        q, r = self.start + s / self.radius, self.radius + o
        return (r * math.cos(q), r * math.sin(q), h)
