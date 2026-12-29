"""Leaf cut-out, leaflets, photo tones and light through the fronds for the finished library palms."""
from pathlib import Path

import bpy
import numpy as np

# Mean display colours of the palms in the photo, by surface.
TONE_LEAF, TONE_DEAD = (70, 86, 44), (92, 84, 60)
TONE_SHAFT, TONE_BARK = (92, 104, 70), (126, 121, 110)


def _tone_of(name: str) -> tuple:
    nl = name.lower()
    if "canopy_02" in nl or "fruit" in nl or "dried" in nl or "ripe" in nl or "part" in nl or "peel" in nl or "baked" in nl:
        return TONE_DEAD
    if "stitch" in nl or "branch" in nl or "breanch" in nl:
        return TONE_SHAFT
    if any(w in nl for w in ("bark", "trunk", "wood", "stem")):
        return TONE_BARK
    return TONE_LEAF


def _is_leaf(name: str) -> bool:
    return any(w in name.lower() for w in ("leaf", "leave", "canopy", "frond"))


def _base_image(mat: bpy.types.Material):
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat and mat.use_nodes else None
    if not bsdf or not bsdf.inputs["Base Color"].is_linked:
        return None, None
    node = bsdf.inputs["Base Color"].links[0].from_node
    if node.type == "MIX":  # the source multiplies its own vertex colours in, which the light bake replaces
        node = next((i.links[0].from_node for i in node.inputs if i.links and i.links[0].from_node.type == "TEX_IMAGE"), node)
        if node.type == "TEX_IMAGE":
            mat.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    return bsdf, node if node.type == "TEX_IMAGE" else None


def restore_leaf_cutout(obj: bpy.types.Object, cutout_png: Path) -> None:
    """Put the leaf opacity picture of the source file back into the frond alpha that its GLB export dropped."""
    op = bpy.data.images.load(str(cutout_png))
    for mat in obj.data.materials:
        bsdf, tex = _base_image(mat)
        if not tex or "canopy" not in mat.name.lower():
            continue
        img = tex.image
        img.scale(*op.size)
        w, h = img.size
        px, ox = np.empty(w * h * 4, np.float32), np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        op.pixels.foreach_get(ox)
        px[3::4] = ox[0::4]
        rgba = bpy.data.images.new(img.name + "_RGBA", w, h, alpha=True)
        rgba.pixels.foreach_set(px)
        rgba.pack()
        tex.image = rgba
        mat.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.surface_render_method = "DITHERED"


def spread_leaf_colour(px: np.ndarray) -> np.ndarray:
    """Fill the see-through part of a leaf picture with the leaf colour next to it, so small sizes show no pale rim."""
    solid = px[:, :, 3] > 0.5
    if solid.all() or not solid.any():
        return px
    weight, colour = solid.astype(np.float32), px[:, :, :3] * solid[:, :, None]
    fill, got = np.zeros_like(colour), np.zeros_like(weight)
    reach = 1
    while reach < max(px.shape[:2]) and (got < 1e-4).any():
        for axis in (0, 1):
            weight = weight + np.roll(weight, reach, axis) + np.roll(weight, -reach, axis)
            colour = colour + np.roll(colour, reach, axis) + np.roll(colour, -reach, axis)
        new = (got < 1e-4) & (weight > 1e-3)
        fill[new], got[new] = colour[new] / weight[new][:, None], 1.0
        scale = max(1.0, float(weight.max()))
        weight, colour, reach = weight / scale, colour / scale, reach * 2
    out = px.copy()
    out[~solid, :3] = fill[~solid]
    return out


def match_photo_tones(obj: bpy.types.Object) -> None:
    """Scale each library surface to the mean colour that this surface has on the palms of the photo."""
    seen = set()
    for mat in obj.data.materials:
        _, tex = _base_image(mat)
        if not tex or tex.image in seen:
            continue
        img = tex.image
        seen.add(img)
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        solid = px[:, 3] > 0.4
        lit = solid & (px[:, :3].max(1) > 0.06)
        mean = (px[lit, :3] ** 2.2).mean(0)
        gain = (np.array(_tone_of(mat.name)) / 255.0) ** 2.2 / np.maximum(mean, 1e-4)
        px[:, :3] = np.clip((px[:, :3] ** 2.2) * gain, 0.0, 1.0) ** (1 / 2.2)
        img.pixels.foreach_set(spread_leaf_colour(px.reshape(h, w, 4)).ravel())
        img.pack()


def shrink_keeping_cover(img: bpy.types.Image, max_px: int) -> None:
    """Shrink a picture and lift its alpha so the same share of it stays leaf: thin leaflets do not fade away."""
    w, h = img.size
    if max(w, h) <= max_px:
        return
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    cover = float((px[3::4] > 0.5).mean())
    k = max_px / max(w, h)
    nw, nh = max(64, round(w * k)), max(64, round(h * k))
    img.scale(nw, nh)
    if 0.0 < cover < 0.995:
        px = np.empty(nw * nh * 4, np.float32)
        img.pixels.foreach_get(px)
        cut = max(0.04, float(np.quantile(px[3::4], 1.0 - cover)))
        px[3::4] = np.clip(px[3::4] * (0.5 / cut), 0.0, 1.0)
        img.pixels.foreach_set(px)
    img.pack()


def light_through_leaves(obj: bpy.types.Object, cell: float = 0.45) -> None:
    """Fronds pass light: mix each leaf corner with the brighter light found around it, so leaf backs are not black."""
    me = obj.data
    n = len(me.loops)
    vi, mi = np.empty(n, np.int32), np.empty(len(me.polygons), np.int32)
    me.loops.foreach_get("vertex_index", vi)
    me.polygons.foreach_get("material_index", mi)
    total = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_total", total)
    leaf_slot = np.array([bool(m) and _is_leaf(m.name) for m in me.materials])
    leaf = np.repeat(leaf_slot[mi], total)
    attr = me.color_attributes["Color"].data
    col = np.empty(n * 4, np.float32)
    attr.foreach_get("color", col)
    col = col.reshape(-1, 4)
    col[:, 3] = 1.0  # the bake stores its hit alpha here, and viewers multiply it into the leaf cut-out
    attr.foreach_set("color", col.ravel())
    if not leaf.any():
        return
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    key = np.floor(co.reshape(-1, 3)[vi[leaf]] / cell).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    own = col[leaf, :3]
    cnt = np.bincount(inv).astype(np.float32)
    rms = np.stack([np.sqrt(np.bincount(inv, own[:, k] ** 2) / cnt) for k in range(3)], 1)[inv]
    col[leaf, :3] = np.maximum(0.40 * own + 0.60 * rms, 0.24)
    attr.foreach_set("color", col.ravel())


def fine_leaflets(px: np.ndarray, count: int = 64) -> np.ndarray:
    """The date frond of the library has 20 broad leaflets a side, a real one far more and thinner: cut them anew along
    the same rib. px is RGBA with the tip of the frond in row 0."""
    h, w = px.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    grid = np.stack(((xx + 0.5) / w, (yy + 0.5) / h), -1)
    rib = lambda t: (1 - t) ** 2 * np.array((0.467, 0.96)) + 2 * t * (1 - t) * np.array((0.482, 0.55)) + t * t * np.array((0.597, 0.057))
    alpha, tone, rng = np.zeros((h, w)), np.ones((h, w)), np.random.default_rng(5)

    def stroke(points: np.ndarray, widths: np.ndarray, light: float) -> None:
        for a, b, wa, wb in zip(points[:-1], points[1:], widths[:-1], widths[1:]):
            lo, hi = np.minimum(a, b) - 0.012, np.maximum(a, b) + 0.012
            box = np.s_[max(0, int(lo[1] * h)):int(hi[1] * h) + 1, max(0, int(lo[0] * w)):int(hi[0] * w) + 1]
            q, d = grid[box] - a, b - a
            along = np.clip((q @ d) / max(float(d @ d), 1e-9), 0, 1)
            cover = np.clip((wa + (wb - wa) * along - np.linalg.norm(q - along[..., None] * d, axis=-1)) * w + 0.5, 0, 1)
            tone[box] = np.where(cover > alpha[box], light, tone[box])
            alpha[box] = np.maximum(alpha[box], cover)

    for i in range(count):
        for side in (-1, 1):
            t = 0.02 + 0.97 * (i + 0.5 * (side > 0) + rng.uniform(-0.2, 0.2)) / count
            ahead = rib(min(t + 0.01, 1)) - rib(t)
            ahead /= np.linalg.norm(ahead)
            long = np.interp(t, (0, 0.35, 0.65, 0.85, 1), (0.34, 0.31, 0.25, 0.14, 0.06)) * rng.uniform(0.86, 1.04)
            open_ = np.radians(np.interp(t, (0, 0.5, 1), (80, 54, 22)) + rng.uniform(-5, 5))
            way = np.linspace(0, 1, 7)
            turn = side * (open_ - 0.22 * way)  # each leaflet bends a little to the tip
            steps = np.stack((ahead[0] * np.cos(turn) - ahead[1] * np.sin(turn), ahead[0] * np.sin(turn) + ahead[1] * np.cos(turn)), 1) * long / 6
            points = rib(t) + np.concatenate((np.zeros((1, 2)), np.cumsum(steps[:-1], 0)))
            stroke(points, 0.0031 * np.interp(way, (0, 0.25, 0.7, 1), (0.75, 1, 0.85, 0.15)), rng.uniform(0.72, 1.25))
    ribs = np.stack([rib(t) for t in np.linspace(0, 1, 24)])
    stroke(ribs, np.linspace(0.0045, 0.0015, 24), 1.1)
    leaf = px[..., 3:] > 0.5
    mean = px[leaf[..., 0], :3].mean(0)
    out = px.copy()
    out[..., :3] = np.clip(np.where(leaf, 0.5 * px[..., :3] + 0.5 * mean, mean) * tone[..., None], 0, 1)
    out[..., 3] = alpha
    return out


def hang_fronds(points: np.ndarray, normals: np.ndarray, crown_z: float) -> tuple[np.ndarray, np.ndarray]:
    """Date fronds as arcs: the inner ones rise first, the outer ones leave the heart level or low, and all hang at the tip (z up).
    Each point keeps its way along the frond, so no frond gets longer."""
    rel = points - np.array((0.0, 0.0, crown_z))
    flat, reach = np.hypot(rel[:, 0], rel[:, 1]), np.linalg.norm(rel, axis=1)
    now = np.arctan2(flat, rel[:, 2])
    start = np.radians(np.interp(np.degrees(now), (25, 36, 52, 66, 82), (0, 18, 56, 93, 130)))
    side, up, turn, steps = np.zeros(len(rel)), np.zeros(len(rel)), start, 24
    for k in range(steps):
        turn = np.minimum(start + 1.2 * ((k + 0.5) / steps * reach / 5.7) ** 1.4 * np.sin(np.clip(start + 0.35, 0, np.pi / 2)), 2.95)
        side += np.sin(turn) * reach / steps
        up += np.cos(turn) * reach / steps
    out = np.stack((rel[:, 0], rel[:, 1]), 1) / np.maximum(flat, 1e-6)[:, None]
    c, s = np.cos(turn - now), np.sin(turn - now)
    r, z = normals[:, 0] * out[:, 0] + normals[:, 1] * out[:, 1], normals[:, 2]
    across = normals[:, :2] - out * r[:, None]
    return np.column_stack((out * side[:, None], up + crown_z)), np.column_stack((across + out * (r * c + z * s)[:, None], z * c - r * s))
