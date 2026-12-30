import json
import math
import os
import random
import subprocess
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

PARTS_DIR = os.environ.get("DORAL_PARTS", "")
ASSETS_DIR = os.environ.get("DORAL_ASSETS", "")
HERO_PHOTO = os.environ.get("DORAL_WELCOME_PHOTO", "")

OUT_GARDEN = os.path.join(PARTS_DIR, "welcome-ground-garden")
OUT_SPOT = os.path.join(PARTS_DIR, "welcome-spot")
os.makedirs(OUT_GARDEN, exist_ok=True)
os.makedirs(OUT_SPOT, exist_ok=True)

# Exact join placements in glTF Y-up meters (+X East, +Y Up, +Z South).
# Origin [0,0,0] = center of leader red-carpet photo mark in front of flower bed & G20 sign.
JOIN_SPEC = {
    "specVersion": "g20-welcome-join.v1",
    "coordFrame": "glTF Y-up meters; origin [0,0,0] = center of 2-person leader photo mark on red carpet; -Z = North toward Clubhouse doors; +X = East.",
    "leaderSpots": [
        {"role": "visiting_leader", "pos_gltf": [-0.68, 0.0, 0.0], "facingYawRad": 0.0},
        {"role": "us_host", "pos_gltf": [0.62, 0.0, 0.0], "facingYawRad": 0.0},
    ],
    "cameraArrival": {
        "pos_gltf": [0.0, 1.96, 15.4],
        "target_gltf": [-0.30, 1.46, -12.4],
        "lens_mm_ff": 88.0,
        "sensor_width_mm": 36.0,
        "fstop": 1.15,
        "focus_dist_m": 15.4,
        "aspect": 1.5,
    },
    "parts": {
        "welcome-ground-garden": {"pos_gltf": [0.0, 0.0, 0.0], "rotY": 0.0, "scale": 1.0},
        "venue-welcome-front": {"pos_gltf": [0.0, 0.0, 0.0], "rotY": 0.0, "scale": 1.0},
        "g20-letters": {"pos_gltf": [-1.85, 0.56, -3.05], "rotY": 0.0, "scale": 0.66},
        "welcome-fountain": {"pos_gltf": [-1.42, 0.26, -6.10], "rotY": 0.0, "scale": 1.0},
    },
}


def gltf_to_blender(pos):
    """Convert glTF (x, y_up, z_south) to Blender (x, y_north=-z, z_up=y)."""
    return Vector((pos[0], -pos[2], pos[1]))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_packed_image(name, size, pixel_fn):
    """Create a real tiled sRGB image packed inside the .blend so glTF exports it cleanly."""
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False, float_buffer=False)
    pixels = [0.0] * (size * size * 4)
    idx = 0
    for y in range(size):
        fy = y / float(size)
        for x in range(size):
            fx = x / float(size)
            r, g, b = pixel_fn(x, y, fx, fy)
            pixels[idx] = max(0.0, min(1.0, r))
            pixels[idx + 1] = max(0.0, min(1.0, g))
            pixels[idx + 2] = max(0.0, min(1.0, b))
            pixels[idx + 3] = 1.0
            idx += 4
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def make_tex_mat(name, img, roughness=0.85, metallic=0.0, spec=0.25, base_tint=(1.0, 1.0, 1.0)):
    """glTF-safe textured Principled BSDF material (Image Texture -> Base Color)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    if base_tint == (1.0, 1.0, 1.0):
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        mix.inputs[7].default_value = (*base_tint, 1.0)
        nt.links.new(tex.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    return mat


def make_mat(name, base_color, roughness=0.7, metallic=0.0, spec=0.35, noise_scale=0.0, noise_amt=0.0, bump_str=0.0, sss=0.0):
    """glTF-safe Principled BSDF material: never connects procedural noise to Base Color (glTF drops it to white)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    if sss > 0 and "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = sss
        if "Subsurface Scale" in bsdf.inputs:
            bsdf.inputs["Subsurface Scale"].default_value = 0.015
    return mat


def _hash2(ix, iy, seed=0):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def make_carpet_mat():
    """Plush outdoor deep scarlet red event carpet with subtle woven nap & footstep grain (packed PNG for glTF)."""
    def px(x, y, fx, fy):
        # Fine woven carpet pile + broad subtle brushed nap variation along X
        h1 = _hash2(x, y, 11)
        h2 = _hash2(x // 2, y // 2, 23)
        nap = 0.5 + 0.5 * math.sin(fx * math.tau * 3.0 + math.sin(fy * math.tau * 2.0) * 0.8)
        v = 0.88 + 0.10 * h1 + 0.08 * h2 + 0.06 * nap
        # Pure deep scarlet-crimson in sRGB (~215, 22, 24) so AgX never shifts to pink
        return (0.82 * v, 0.068 * v, 0.072 * v)
    img = make_packed_image("Welcome_Carpet_Tex", 128, px)
    return make_tex_mat("Welcome_Red_Carpet", img, roughness=0.92, spec=0.06)


def make_mulch_mat():
    """Dark wet reddish-espresso shredded cypress bark mulch matching the photo (p50 ~55)."""
    def px(x, y, fx, fy):
        c1 = _hash2(x // 2, y // 6, 71)
        c2 = _hash2((x + y) // 3, (y - x) // 2, 97)
        c3 = _hash2(x, y // 2, 41)
        h = 0.48 * c1 + 0.34 * c2 + 0.18 * c3
        return (0.065 + 0.135 * h, 0.028 + 0.056 * h, 0.018 + 0.032 * h)
    img = make_packed_image("Welcome_Mulch_Tex", 256, px)
    return make_tex_mat("Welcome_Cypress_Mulch", img, roughness=0.95, spec=0.05)


def make_boxwood_core_mat():
    """Natural muted olive-sage clipped boxwood micro-foliage (photo sat ~118, deep crevices + sunlit tips)."""
    def px(x, y, fx, fy):
        c1 = _hash2(x // 2, y // 2, 31)
        c2 = _hash2(x, y, 53)
        c3 = _hash2(x // 4, y // 4, 83)
        t = 0.50 * c1 + 0.30 * c2 + 0.20 * c3
        if t < 0.44:
            return (0.028 + 0.026 * t, 0.044 + 0.038 * t, 0.016 + 0.015 * t)
        elif t < 0.80:
            return (0.125 + 0.095 * t, 0.175 + 0.115 * t, 0.068 + 0.045 * t)
        return (0.30 + 0.11 * t, 0.38 + 0.12 * t, 0.16 + 0.05 * t)
    img = make_packed_image("Welcome_Boxwood_Tex", 256, px)
    return make_tex_mat("Boxwood_Core_Shade", img, roughness=0.88, spec=0.06)


def assign_box_uvs(bm, scale=1.0):
    """Assign clean world-space triplanar box UVs so packed textures tile crisply without stretching."""
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def build_ground_and_carpet(col):
    """Build foreground plush red carpet, 2-person protocol marks, travertine terrace, and mulch bed."""
    carpet_mat = make_carpet_mat()
    mark_mat = make_mat("Welcome_Standing_Mark", (0.76, 0.56, 0.20), roughness=0.35, metallic=0.72)
    trav_mat = make_mat("Welcome_Terrace_Travertine", (0.74, 0.68, 0.58), roughness=0.72)
    mulch_mat = make_mulch_mat()
    kerb_mat = make_mat("Welcome_Garden_Kerb", (0.24, 0.18, 0.14), roughness=0.88)

    # 1. Foreground scarlet red carpet (glTF z = -1.32 to +16.0 -> Blender y = -16.0 to +1.32)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=40, y_segments=24, size=1.0)
    for v in bm.verts:
        gx = v.co.x * 9.0
        t = (v.co.y + 1.0) * 0.5
        by = -16.0 + t * 17.32
        bz = 0.0025 * math.sin(gx * 1.4 + by * 0.9) * math.cos(by * 0.7)
        v.co = Vector((gx, by, bz))
    bm.normal_update()
    assign_box_uvs(bm, scale=0.45)
    me = bpy.data.meshes.new("Welcome_RedCarpet")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Welcome_RedCarpet", me)
    obj.data.materials.append(carpet_mat)
    col.objects.link(obj)

    # 2. Subtle protocol standing marks for two people in front (visiting leader x=-0.68, US host x=+0.62, z=0)
    bm_m = bmesh.new()
    for sx in (-0.68, 0.62):
        for (cx, cy, dx, dy) in ((sx, 0.0, 0.08, 0.012), (sx, -0.05, 0.012, 0.05)):
            m = Matrix.Translation((cx, cy, 0.005)) @ Matrix.Diagonal((dx * 2, dy * 2, 0.003, 1.0))
            bmesh.ops.create_cube(bm_m, size=1.0, matrix=m)
    me_m = bpy.data.meshes.new("Welcome_LeaderMarks")
    bm_m.to_mesh(me_m)
    bm_m.free()
    obj_m = bpy.data.objects.new("Welcome_LeaderMarks", me_m)
    obj_m.data.materials.append(mark_mat)
    col.objects.link(obj_m)

    # 3. Pale cream travertine terrace floor behind flower bed up to steps (glTF z = -2.05 to -8.4 -> Blender y = 2.05 to 8.4)
    bm_t = bmesh.new()
    bmesh.ops.create_grid(bm_t, x_segments=28, y_segments=14, size=1.0)
    for v in bm_t.verts:
        v.co = Vector((v.co.x * 11.5, 5.25 + v.co.y * 3.2, 0.008))
    me_t = bpy.data.meshes.new("Welcome_TravertineTerrace")
    bm_t.to_mesh(me_t)
    bm_t.free()
    obj_t = bpy.data.objects.new("Welcome_TravertineTerrace", me_t)
    obj_t.data.materials.append(trav_mat)
    col.objects.link(obj_t)

    # 4. Mounded dark red-brown cypress bark mulch bed (narrow 12cm visible bark rim right at carpet edge, rising under dense plants)
    bm_s = bmesh.new()
    bmesh.ops.create_grid(bm_s, x_segments=96, y_segments=10, size=1.0)
    rng = random.Random(42)
    for v in bm_s.verts:
        gx = v.co.x * 8.5
        t = (v.co.y + 1.0) * 0.5
        wiggle = (0.025 * math.sin(gx * 2.3) + 0.015 * math.sin(gx * 5.7)) * (1.0 - t)
        by = 1.22 + wiggle + t * 0.96
        crown = math.sin(min(1.0, max(0.0, t)) * math.pi)
        bz = (0.004 if t < 0.06 else 0.010 + 0.085 * crown) + 0.012 * (rng.random() - 0.5) * crown
        v.co = Vector((gx, by, max(0.003, bz)))
    bm_s.normal_update()
    assign_box_uvs(bm_s, scale=2.2)
    me_s = bpy.data.meshes.new("Welcome_FlowerMulchBed")
    bm_s.to_mesh(me_s)
    bm_s.free()
    obj_s = bpy.data.objects.new("Welcome_FlowerMulchBed", me_s)
    obj_s.data.materials.append(mulch_mat)
    col.objects.link(obj_s)

    # 4b. Fine dark & mid reddish-brown shredded cypress bark slivers strictly along the 12cm front bark strip (1.22..1.44m)
    bm_b = bmesh.new()
    bark_dark = make_mat("Welcome_Bark_Dark", (0.065, 0.022, 0.012), roughness=0.96, spec=0.04)
    bark_mid = make_mat("Welcome_Bark_Mid", (0.145, 0.052, 0.028), roughness=0.94, spec=0.05)
    for _ in range(1100):
        bx = rng.uniform(-7.6, 7.6)
        by = rng.uniform(1.22, 1.44)
        bz = 0.011 + max(0.0, (by - 1.22) * 0.14)
        bw = rng.uniform(0.004, 0.0085)
        bl = rng.uniform(0.018, 0.040)
        rot = Euler((rng.uniform(-0.22, 0.22), rng.uniform(-0.18, 0.18), rng.uniform(0, math.tau)), "XYZ").to_matrix()
        pts = [Vector((-bw, -bl, 0)), Vector((bw, -bl * 0.8, 0.005)), Vector((bw * 0.8, bl, 0.003)), Vector((-bw * 0.9, bl * 0.9, 0.006))]
        f = bm_b.faces.new([bm_b.verts.new(Vector((bx, by, bz)) + rot @ p) for p in pts])
        f.material_index = 1 if rng.random() > 0.55 else 0
    bm_b.normal_update()
    me_b = bpy.data.meshes.new("Welcome_BarkChips")
    bm_b.to_mesh(me_b)
    bm_b.free()
    obj_b = bpy.data.objects.new("Welcome_BarkChips", me_b)
    obj_b.data.materials.append(bark_dark)
    obj_b.data.materials.append(bark_mid)
    col.objects.link(obj_b)

    # 5. Buried dark border lip tucked cleanly beneath back of flowerbed (never shows as a grey line.)
    bm_k = bmesh.new()
    bmesh.ops.create_cube(bm_k, size=1.0, matrix=Matrix.Translation((0.0, 2.14, -0.02)) @ Matrix.Diagonal((16.5, 0.08, 0.04, 1.0)))
    me_k = bpy.data.meshes.new("Welcome_GardenKerb")
    bm_k.to_mesh(me_k)
    bm_k.free()
    obj_k = bpy.data.objects.new("Welcome_GardenKerb", me_k)
    obj_k.data.materials.append(kerb_mat)
    col.objects.link(obj_k)
