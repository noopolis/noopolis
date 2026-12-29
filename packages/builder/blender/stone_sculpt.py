"""Shared helpers of the carved stones for near eyes: solids as distance fields, thinning, one map of the fine cuts, the
light that reaches each corner, and the file they are packed into (see build_colosseum_stones.py)."""
import gzip
import json
import math
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def grid(lo, hi, voxel):
    """The axes of a block of cells, as sparse grids, and its first corner."""
    axes = [np.arange(a - 2 * voxel, b + 3 * voxel, voxel, dtype=np.float32) for a, b in zip(lo, hi)]
    return np.meshgrid(*axes, indexing="ij", sparse=True), np.array([a[0] for a in axes])


def skin(field, origin, voxel):
    """The zero surface of a distance field, as points and quads that face outwards."""
    import openvdb
    volume = openvdb.FloatGrid(4 * voxel)
    volume.copyFromArray(np.ascontiguousarray(np.clip(field, -4 * voxel, 4 * voxel).astype(np.float32)))
    points, quads = volume.convertToQuads(0.0)
    points = points.astype(np.float64) * voxel + origin
    a, b, c, d = (points[quads[:, k]] for k in range(4))
    size = np.einsum("ij,ij->i", a, np.cross(b, c)).sum() + np.einsum("ij,ij->i", a, np.cross(c, d)).sum()
    return points, quads if size > 0 else quads[:, ::-1]


def solid(name, points, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in points], [], [tuple(int(i) for i in f) for f in faces])
    me.validate()
    me.update()
    me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def only(*objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


def twin(o, name):
    copy = o.copy()
    copy.data = o.data.copy()
    copy.name = copy.data.name = name
    bpy.context.scene.collection.objects.link(copy)
    return copy


def largest_piece(o, keep):
    """Drops crumbs: loose pieces with fewer than `keep` points."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    seen, drop = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        stack, piece = [v], [v]
        seen.add(v)
        while stack:
            for e in stack.pop().link_edges:
                for w in e.verts:
                    if w not in seen:
                        seen.add(w)
                        stack.append(w)
                        piece.append(w)
        if len(piece) < keep:
            drop += piece
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()


def weigh(o, weight, group="care"):
    """Where the weight is high, thinning keeps more triangles."""
    g, steps = o.vertex_groups.new(name=group), np.round(np.clip(weight, 0, 1) * 20).astype(int)
    for k in np.unique(steps):
        g.add(np.nonzero(steps == k)[0].tolist(), k / 20, "REPLACE")


def modify(o, kind, **settings):
    m = o.modifiers.new("step", kind)
    for key, value in settings.items():
        setattr(m, key, value)
    only(o)
    bpy.ops.object.modifier_apply(modifier="step")


def thin(high, triangles, name, calm=0, care=0.0):
    """A copy with about so many triangles. `calm` smooths what the map of fine cuts carries."""
    o = twin(high, name)
    if calm:
        modify(o, "SMOOTH", factor=.5, iterations=calm, vertex_group="loose" if "loose" in o.vertex_groups else "")
    o.data.calc_loop_triangles()
    ratio = triangles / len(o.data.loop_triangles)
    if ratio < 1:
        held = dict(vertex_group="care", vertex_group_factor=care, invert_vertex_group=True) if care and "care" in o.vertex_groups else {}
        modify(o, "DECIMATE", ratio=ratio, use_collapse_triangulate=True, **held)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()
    return o


def half(o):
    """Keeps what lies to the right of the middle; its mirrored twin closes it."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
    for v in bm.verts:
        if abs(v.co.x) < 1e-5:
            v.co.x = 0
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    o.data.shade_smooth()
    return o


def unwrap(pieces, dense, margin=.004):
    """One map for all pieces, with an equal number of texels to a metre times `dense` of the piece."""
    for o in pieces:
        only(o)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(64), island_margin=.002, area_weight=.2)
        bpy.ops.object.mode_set(mode="OBJECT")
        me = o.data
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        me.calc_loop_triangles()
        loops = np.array([t.loops for t in me.loop_triangles])
        a, b, c = (uv[loops[:, k]] for k in range(3))
        size = .5 * np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]).sum()
        uv *= math.sqrt(sum(t.area for t in me.loop_triangles) / max(size, 1e-9)) * dense.get(o.name, 1)
        me.uv_layers.active.data.foreach_set("uv", uv.reshape(-1))
    only(*pieces)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_cuts(pairs, size, reach, out):
    """The slopes of the high models as the low ones show them, in a picture: across in red, up in green."""
    image = bpy.data.images.new("cuts", size, size, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    s = bpy.context.scene
    s.render.engine, s.cycles.device, s.cycles.samples = "CYCLES", "CPU", 4
    bake = s.render.bake
    bake.use_selected_to_active, bake.cage_extrusion, bake.max_ray_distance, bake.margin = True, reach, reach * 3, 6
    material = bpy.data.materials.new("cuts")
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    material.node_tree.nodes.active = node
    plain = bpy.data.materials.new("plain")
    for o in s.objects:
        o.hide_render = True
    for i, (low, high) in enumerate(pairs):
        for o, m in ((low, material), (high, plain)):
            o.data.materials.clear()
            o.data.materials.append(m)
            o.hide_render = False
        only(high, low)
        bpy.ops.object.bake(type="NORMAL", use_clear=i == 0, margin=6)
        low.hide_render = high.hide_render = True
    px = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    v = px[:, :3] * 2 - 1
    # Rays that found nothing, or a far too steep slope, become calm stone.
    lost = (np.linalg.norm(v, axis=1) < .6) | (v[:, 2] < .02)
    v[lost] = (0, 0, 1)
    v[:, 2] = np.maximum(v[:, 2], .25)
    v /= np.linalg.norm(v, axis=1)[:, None]
    px[:, :3] = v * .5 + .5
    image.pixels.foreach_set(px.ravel())
    image.filepath_raw, image.file_format = str(out), "PNG"
    image.save()


def turned(points, turn, mirror):
    """Points turned round the upright axis, mirrored across the middle first."""
    c, s = math.cos(turn), math.sin(turn)
    x = -points[:, 0] if mirror else points[:, 0]
    return np.stack([x * c - points[:, 1] * s, x * s + points[:, 1] * c, points[:, 2]], 1)


def arrays(o):
    me = o.data
    me.calc_loop_triangles()
    points = np.array([v.co[:] for v in me.vertices])
    triangles = np.array([t.vertices[:] for t in me.loop_triangles]).reshape(-1, 3)
    return points, triangles


def whole(units):
    """All copies of the units (object, turns, mirrored) as one list of points and triangles."""
    points, triangles, count = [], [], 0
    for o, turns, both in units:
        p, t = arrays(o)
        for mirror in ((False, True) if both else (False,)):
            for turn in turns:
                points.append(turned(p, turn, mirror))
                triangles.append((t[:, ::-1] if mirror else t) + count)
                count += len(p)
    return np.concatenate(points), np.concatenate(triangles)


def open_sky(points, normals, tree, rays=64, reach=.35, floor=None):
    """How much of the light round it reaches each point: 1 free, 0 shut in. Close walls count most."""
    out, golden = np.zeros(len(points)), math.pi * (3 - math.sqrt(5))
    for i, (p, n) in enumerate(zip(points, normals)):
        t = np.cross(n, np.eye(3)[np.argmin(np.abs(n))])
        t /= np.linalg.norm(t) or 1
        b, start, total = np.cross(n, t), p + n * .003, 0.0
        for k in range(rays):
            u, a = (k + .5) / rays, k * golden + i * .7
            d = math.sqrt(u) * (math.cos(a) * t + math.sin(a) * b) + math.sqrt(1 - u) * n
            far = tree.ray_cast(start, d, reach)[3]
            if floor is not None and d[2] < 0:
                down = (floor - start[2]) / d[2]
                far = down if down >= 0 and (far is None or down < far) and down < reach else far
            total += 1 if far is None else (far / reach) ** .7
        out[i] = total / rays
    return out


def corners(o, with_map):
    """Corners of a mesh with normal and place on the map: one for each different trio, and the triangles over them."""
    me = o.data
    me.calc_loop_triangles()
    loops = np.array([t.loops for t in me.loop_triangles]).reshape(-1)
    vertex = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", vertex)
    normal = np.array([n.vector[:] for n in me.corner_normals])
    place = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", place)
    uv = np.zeros((len(me.loops), 2))
    if with_map:
        flat = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get("uv", flat)
        uv = flat.reshape(-1, 2)
    key = np.concatenate([vertex[loops, None], np.round(normal[loops] * 24), np.round(uv[loops] * 4096)], 1)
    _, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
    at = loops[first]
    return place.reshape(-1, 3)[vertex[at]], normal[at], uv[at], index.reshape(-1, 3)


def in_order(triangles, count):
    """Triangles beside each other in the list share corners, and corners are numbered as they first come."""
    links = [[] for _ in range(count)]
    for i, t in enumerate(triangles):
        for c in t:
            links[c].append(i)
    done, order = np.zeros(len(triangles), bool), []
    for seed in range(len(triangles)):
        queue = [seed]
        while queue:
            i = queue.pop()
            if done[i]:
                continue
            done[i] = True
            order.append(i)
            queue += [j for c in triangles[i] for j in links[c] if not done[j]]
    number = np.full(count, -1)
    flat = triangles[order].reshape(-1)
    _, first = np.unique(flat, return_index=True)
    number[flat[np.sort(first)]] = np.arange(len(first))
    return number[flat].reshape(-1, 3), number


# Whole numbers to a metre, to a normal's length, to full light and across the map: no finer than eyes and pictures can tell.
UNITS = (4096, 42, 63, 8191)


def packed(points, normals, uv, light, triangles, with_map):
    """The streams of one unit: each number as its change from the last, low bytes first, then the high ones."""
    triangles, number = in_order(triangles, len(points))
    back = np.argsort(number[number >= 0])
    keep = np.nonzero(number >= 0)[0][back]
    columns = [np.round(points[keep] * UNITS[0]), np.round(normals[keep] * UNITS[1]), np.round(light[keep, None] * UNITS[2])]
    if with_map:
        columns.append(np.round(uv[keep] * UNITS[3]))
    table = np.concatenate(columns, 1).astype(np.int64)
    if np.abs(table).max() > 32767:
        raise ValueError("a stone reaches farther than whole numbers do")
    steps = np.diff(table, axis=0, prepend=0).T.reshape(-1)
    top, high = [], 0
    for i in triangles.reshape(-1):
        top.append(high - i)
        high = max(high, i + 1)
    split = lambda a: a.astype("<i4").astype("<u2").view(np.uint8).reshape(-1, 2).T.tobytes()
    return split(steps) + split(np.array(top)), len(keep), len(triangles)


def write_stone(folder, name, levels):
    """levels: each a list of (bytes, corners, triangles, turns, mirrored, has a map). The numbers, and a list of what is where."""
    body, table = bytearray(), []
    for units in levels:
        row = []
        for stream, corners_, triangles, turns, both, mapped in units:
            row.append([len(body), corners_, triangles, [round(t, 5) for t in turns], int(both), int(mapped)])
            body += stream
        table.append(row)
    (Path(folder) / f"{name}.raw").write_bytes(bytes(body))
    (Path(folder) / f"{name}.json").write_text(json.dumps({"units": UNITS, "levels": table}, separators=(",", ":")))
    print("STONE", name, "zipped", len(gzip.compress(bytes(body), 9)))


def clay(path, objects, eye, look, lens=60, size=(900, 700)):
    """A quick picture of plain clay, to look at."""
    from mathutils import Vector
    s = bpy.context.scene
    for o in s.objects:
        o.hide_render = o not in objects
    camera = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
    s.collection.objects.link(camera)
    camera.location, camera.data.lens = eye, lens
    camera.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    s.camera, s.render.engine = camera, "BLENDER_WORKBENCH"
    s.display.shading.light, s.display.shading.show_cavity = "STUDIO", True
    s.render.resolution_x, s.render.resolution_y, s.render.filepath = *size, str(path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(camera)
