import math
import os
import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SRC_DIR = os.path.join(os.environ.get("DORAL_PARTS", ""), "lion-fountain")
SCULPT_DIR = os.environ.get("DORAL_SCULPT", "")
PEOPLE_DIR = os.environ.get("DORAL_PEOPLE", "")
OUT_DIR = os.path.join(os.environ.get("DORAL_PARTS", ""), "entrance-porch")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _hash2(ix, iy, seed=0):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def _vnoise(x, y, seed=0):
    ix, iy = int(math.floor(x)), int(math.floor(y))
    fx, fy = x - ix, y - iy
    u = fx * fx * (3.0 - 2.0 * fx)
    v = fy * fy * (3.0 - 2.0 * fy)
    a = _hash2(ix, iy, seed)
    b = _hash2(ix + 1, iy, seed)
    c = _hash2(ix, iy + 1, seed)
    d = _hash2(ix + 1, iy + 1, seed)
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v


def _fbm(x, y, seed=0, octs=4):
    val, amp, freq = 0.0, 0.5, 1.0
    for o in range(octs):
        val += amp * _vnoise(x * freq, y * freq, seed + o * 19)
        freq *= 2.03
        amp *= 0.5
    return val


def make_packed_image(name, w, h, pixel_fn, non_color=False):
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    pixels = [0.0] * (w * h * 4)
    idx = 0
    for y in range(h):
        fy = y / float(h)
        for x in range(w):
            fx = x / float(w)
            r, g, b = pixel_fn(x, y, fx, fy)
            pixels[idx] = max(0.0, min(1.0, r))
            pixels[idx + 1] = max(0.0, min(1.0, g))
            pixels[idx + 2] = max(0.0, min(1.0, b))
            pixels[idx + 3] = 1.0
            idx += 4
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def make_stone_normal_image():
    """Packed 256x256 tangent-space normal map of fine weathered limestone/travertine pitting."""
    sz = 256
    heights = [[0.0] * sz for _ in range(sz)]
    for y in range(sz):
        fy = y / float(sz)
        for x in range(sz):
            fx = x / float(sz)
            pit = _fbm(fx * 22.0, fy * 22.0, seed=43, octs=4)
            drip = _fbm(fx * 18.0, fy * 4.0, seed=79, octs=3)
            grain = _vnoise(fx * 64.0, fy * 64.0, seed=101)
            heights[y][x] = 0.55 * pit + 0.25 * drip + 0.20 * grain

    def px(x, y, fx, fy):
        hl = heights[y][(x - 1) % sz]
        hr = heights[y][(x + 1) % sz]
        hd = heights[(y - 1) % sz][x]
        hu = heights[(y + 1) % sz][x]
        strength = 2.6
        nx = (hl - hr) * strength
        ny = (hd - hu) * strength
        nz = 1.0
        inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
        return (nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5)

    return make_packed_image("Fountain_Stone_NormalTex", sz, sz, px, non_color=True)


def make_stone_mat(name, normal_img, bowl_wet=False):
    """Mostly light grey-beige stone (no loud yellow-green moss); brown runoff ONLY on bowls/column."""
    def px(x, y, fx, fy):
        mottle = _fbm(fx * 7.5, fy * 7.5, seed=37, octs=4)
        grain = _vnoise(fx * 56.0, fy * 56.0, seed=71)
        if not bowl_wet:
            # Aged light grey-beige carved limestone/travertine matching the photo (p50 ~ 133-146)
            base = 0.54 - 0.09 * mottle + 0.035 * grain
            r = base * 1.03
            g = base * 0.99
            b = base * 0.92
            # Subtle warm-grey mineral aging (no yellow-green.)
            streak = max(0.0, min(1.0, (_fbm(fx * 14.0, fy * 3.0, seed=11, octs=3) - 0.48) * 2.2)) * 0.25
            r *= (1.0 - 0.18 * streak)
            g *= (1.0 - 0.21 * streak)
            b *= (1.0 - 0.26 * streak)
        else:
            # Wet bowls & splash column: weathered travertine with warm brown vertical water stains ONLY here.
            drip = _fbm(fx * 15.0, fy * 2.2, seed=17, octs=4)
            base = 0.48 - 0.10 * mottle + 0.035 * grain
            r = base * 1.02
            g = base * 0.98
            b = base * 0.88
            brown = max(0.0, min(1.0, (drip - 0.34) * 2.8)) * 0.86
            r = r * (1.0 - 0.44 * brown) + 0.24 * brown
            g = g * (1.0 - 0.54 * brown) + 0.17 * brown
            b = b * (1.0 - 0.68 * brown) + 0.09 * brown
        return (r, g, b)

    img = make_packed_image(f"{name}_Tex", 256, 256, px)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.42 if bowl_wet else 0.80
    bsdf.inputs["Metallic"].default_value = 0.0
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = normal_img
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.62
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_delicate_water_mat():
    """Delicate translucent silver-white sparkling water filaments & droplets (no thick white wires)."""
    mat = bpy.data.materials.new(name="Fountain_WaterStreams")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.86, 0.90, 0.94, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.06
    bsdf.inputs["Alpha"].default_value = 0.50
    bsdf.inputs["Emission Color"].default_value = (0.70, 0.76, 0.84, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.12
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


def bake_stone_weathering(obj, uv_scale=0.58, brown_under=0.0, groove_dark=0.56, world_up_rot=None):
    """Bake crisp dark crevice grooves, gentle top-lightening, and optional brown underside stain (bowls ONLY)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    uv_layer = bm.loops.layers.uv.verify()
    col_layer = bm.loops.layers.color.verify()

    rot3 = world_up_rot if world_up_rot is not None else Matrix.Identity(3)

    vert_concavity = {}
    for v in bm.verts:
        conc = 0.0
        cnt = 0
        for e in v.link_edges:
            if len(e.link_faces) == 2:
                ang = e.calc_face_angle_signed(0.0)
                if ang < -0.05:
                    conc += min(1.0, (-ang) / 1.15)
                cnt += 1
        vert_concavity[v.index] = min(1.0, (conc / max(1, cnt)) * 3.0)

    zs = [v.co.z for v in bm.verts]
    zmin = min(zs) if zs else 0.0
    zspan = max(0.05, (max(zs) - zmin) if zs else 1.0)

    for f in bm.faces:
        wn = (rot3 @ f.normal).normalized()
        ax, ay, az = abs(f.normal.x), abs(f.normal.y), abs(f.normal.z)
        under = max(0.0, min(1.0, (-wn.z + 0.18) / 0.85))
        top_lit = max(0.0, min(1.0, (wn.z - 0.35) / 0.65))
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)
            elif ax >= ay:
                lp[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
            else:
                lp[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)

            h_norm = (co.z - zmin) / zspan
            base_damp = max(0.0, 1.0 - h_norm * 4.5) * 0.18
            groove = vert_concavity.get(lp.vert.index, 0.0)

            r, g, b = 0.96, 0.95, 0.93
            # Light grey-beige sunlit tops
            r += 0.14 * top_lit
            g += 0.14 * top_lit
            b += 0.13 * top_lit
            # Soft neutral shadow under dry cornices; warm brown water stain ONLY when brown_under > 0.
            if brown_under > 0.01:
                st = under * brown_under
                r *= (1.0 - 0.44 * st)
                g *= (1.0 - 0.54 * st)
                b *= (1.0 - 0.68 * st)
            else:
                sh = under * 0.28
                r *= (1.0 - sh)
                g *= (1.0 - sh * 1.01)
                b *= (1.0 - sh * 1.04)
            # Crisp dark charcoal-grey grooves in carved creases
            dark = min(0.68, groove * groove_dark + base_damp)
            r *= (1.0 - dark)
            g *= (1.0 - dark)
            b *= (1.0 - dark * 1.02)
            lp[col_layer] = (max(0.18, min(1.15, r)), max(0.18, min(1.15, g)), max(0.16, min(1.15, b)), 1.0)

    bm.to_mesh(me)
    bm.free()
