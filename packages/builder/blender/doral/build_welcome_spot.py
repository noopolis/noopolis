"""Build and compose the Trump National Doral G20 Welcome Spot (where leaders were greeted).

Owns: ground, plush scarlet red carpet, 2-person protocol standing marks, lush multi-color
flower bed (red/yellow/white/violet poinsettias, marigolds, petunias, mulch), 3 stepped rows
of sculpted dark boxwood hedges with dense leaf detail, lighting, and the full scene join
with venue-welcome-front (g20-venue) and g20-letters + horse-fountain (g20-models).

Exports:
  welcome-ground-garden/welcome-ground-garden-{near,mid,far}.glb
  welcome-spot/welcome-join-spec.json
  welcome-spot/welcome-cycles.png
  welcome-spot/welcome-photo-ours-640.png

Usage:
  blender --background --factory-startup --python packages/builder/blender/doral/build_welcome_spot.py
"""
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


def add_curved_leaf(bm, center, size_w, size_l, tilt, yaw, mat_idx, curl=0.22, roll=0.0):
    """Add a small cupped botanical leaf or bract with V-folded midrib and gentle drooping tip."""
    rot = Euler((tilt, roll, yaw), "XYZ").to_matrix()
    # 5-vert tapered ovate leaf with lifted side margins (real botanical cup, never a flat diamond.)
    p0 = Vector((0.0, 0.0, 0.0))
    p1 = Vector((-size_w * 0.50, size_l * 0.42, size_w * 0.16))
    p2 = Vector((0.0, size_l * 0.50, -size_l * 0.03))
    p3 = Vector((size_w * 0.50, size_l * 0.42, size_w * 0.16))
    p4 = Vector((0.0, size_l, -size_l * curl))
    v0, v1, v2, v3, v4 = [bm.verts.new(center + rot @ p) for p in (p0, p1, p2, p3, p4)]
    for tri in ((v0, v1, v4, v2), (v0, v2, v4, v3)):
        f = bm.faces.new(tri)
        f.material_index = mat_idx


def _eval_spline(pts, t):
    """Evaluate Catmull-Rom / linear piecewise smooth 2D polyline at t in [0, 1]."""
    n = len(pts) - 1
    u = max(0.0, min(0.9999, t)) * n
    i = int(u)
    f = u - i
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[min(n, i + 1)]
    p3 = pts[min(n, i + 2)]
    f2, f3 = f * f, f * f * f
    x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * f + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3)
    y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * f + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3)
    return (x, y)


def build_box_hedges(col, density=1.0):
    """Build knee-high boxwood hedges in curved sweeping rows with soft rounded tops and single edge leaves."""
    core_mat = make_boxwood_core_mat()
    leaf_dark = make_mat("Boxwood_Leaf_Dark", (0.014, 0.025, 0.009), roughness=0.86)
    leaf_mid = make_mat("Boxwood_Leaf_Mid", (0.045, 0.068, 0.024), roughness=0.80)
    leaf_tip = make_mat("Boxwood_Leaf_Sun", (0.140, 0.185, 0.068), roughness=0.72)

    # Smooth curved parterre rows matching the photo: knee-high (0.50-0.72m) leaving pale travertine & red steps visible.
    curves = [
        # Row 1: continuous gently curving knee-high front border directly behind flowerbed
        ([(-8.2, 2.52), (-4.5, 2.38), (-1.2, 2.42), (1.8, 2.40), (5.0, 2.36), (8.2, 2.50)], 0.62, 0.50, 28),
        # Row 2 left: curved parterre behind & left of G20 sign
        ([(-7.8, 4.55), (-5.8, 4.30), (-3.8, 4.38), (-2.7, 4.65)], 0.72, 0.64, 14),
        # Row 2 right: iconic curved S-parterre right behind host, leaving pale travertine path & red steps cleanly visible.
        ([(1.15, 5.05), (2.25, 4.55), (3.65, 4.48), (5.10, 4.82), (6.75, 5.10), (8.20, 5.20)], 0.72, 0.64, 22),
        # Row 2 inner curved terrace return beside fountain
        ([(0.85, 6.05), (1.85, 5.75), (3.15, 5.85), (4.55, 6.18)], 0.66, 0.70, 14),
        # Row 3 rear curved hedges flanking the red steps
        ([(-7.8, 6.60), (-5.8, 6.42), (-3.9, 6.60)], 0.70, 0.72, 12),
        ([(4.2, 6.65), (6.0, 6.45), (8.0, 6.68)], 0.70, 0.74, 12),
    ]

    # Soft rounded pillow cross-section profile (broad gentle convex dome top, no sharp brick corners.)
    profile = [
        (-0.48, 0.00), (-0.50, 0.36), (-0.47, 0.64), (-0.36, 0.86), (-0.18, 0.97),
        (0.00, 1.00), (0.18, 0.97), (0.36, 0.86), (0.47, 0.64), (0.50, 0.36), (0.48, 0.00),
    ]

    bm = bmesh.new()
    rng = random.Random(108)
    for (pts, width, height, segs) in curves:
        samples = [_eval_spline(pts, i / float(segs)) for i in range(segs + 1)]
        rings = []
        tangents = []
        normals_2d = []
        arc_len = 0.0
        for i in range(segs + 1):
            p = samples[i]
            p_prev = samples[max(0, i - 1)]
            p_next = samples[min(segs, i + 1)]
            tx, ty = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            tlen = max(1e-5, math.hypot(tx, ty))
            tx, ty = tx / tlen, ty / tlen
            nx, ny = -ty, tx
            tangents.append((tx, ty))
            normals_2d.append((nx, ny))
            if i > 0:
                arc_len += math.hypot(p[0] - samples[i - 1][0], p[1] - samples[i - 1][1])
            # Gentle rounded ends at start/end caps
            end_scale = 0.82 if (i == 0 or i == segs) else 1.0
            ring = []
            for (pu, pv) in profile:
                # Subtle 1.8cm natural hand-sheared foliage undulation
                wob = 0.018 * math.sin(i * 1.7 + pu * 4.5) * pv
                px = p[0] + nx * (pu * width * end_scale + wob)
                py = p[1] + ny * (pu * width * end_scale + wob)
                pz = pv * height * (0.94 + 0.06 * end_scale) + wob * 0.6
                ring.append(bm.verts.new((px, py, max(0.0, pz))))
            rings.append(ring)

        # Loft smooth curved hedge shell + close rounded end caps
        for i in range(segs):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(len(profile) - 1):
                f = bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
                f.material_index = 0
                f.smooth = True
        for end_ring, rev in ((rings[0], True), (rings[-1], False)):
            verts = list(reversed(end_ring)) if rev else list(end_ring)
            f = bm.faces.new(verts)
            f.material_index = 0

        # Dense single tiny 1.8-2.8cm oval boxwood leaves carpeting the rounded top, front face, and silhouette edges.
        n_leaves = int(arc_len * (width + height * 1.4) * 580 * density)
        for _ in range(n_leaves):
            t = rng.random()
            idx = min(segs - 1, int(t * segs))
            frac = t * segs - idx
            cx = samples[idx][0] * (1 - frac) + samples[idx + 1][0] * frac
            cy = samples[idx][1] * (1 - frac) + samples[idx + 1][1] * frac
            nx, ny = normals_2d[idx]
            # Bias 60% of leaves onto the rounded shoulder & top silhouette edges so organic single edge leaves break the roofline.
            pick = rng.random()
            if pick < 0.48:
                # Rounded top crown & upper silhouette edge (sprouting 1.5-4.2cm organically past the rounded top.)
                u = rng.uniform(-0.48, 0.48)
                v = 0.80 + 0.20 * math.cos(u * math.pi)
                out_bias = 0.036
                z_sprout = rng.uniform(0.005, 0.044)
            elif pick < 0.80:
                # Front face & front-top rounded shoulder facing camera (-Y)
                u = -0.49 if ny < 0 else 0.49
                v = rng.uniform(0.10, 0.95)
                out_bias = 0.034
                z_sprout = rng.uniform(-0.008, 0.026)
            else:
                # Opposite shoulder & side edge catching rim light
                u = 0.49 if ny < 0 else -0.49
                v = rng.uniform(0.35, 0.96)
                out_bias = 0.032
                z_sprout = rng.uniform(-0.005, 0.032)
            lx = cx + nx * (u * width + (out_bias if u > 0 else -out_bias) * rng.random())
            ly = cy + ny * (u * width + (out_bias if u > 0 else -out_bias) * rng.random())
            lz = v * height + z_sprout
            r = rng.random() + v * 0.45
            m_idx = 3 if r > 1.02 else (2 if r > 0.56 else 1)
            lw = rng.uniform(0.015, 0.024)
            ll = rng.uniform(0.022, 0.034)
            # Single 4-vert oval leaf for compact high-density edge canopy
            rot = Euler((rng.uniform(-0.45, 1.35), rng.uniform(-0.3, 0.3), rng.uniform(0, math.tau)), "XYZ").to_matrix()
            pts_l = [
                Vector((0.0, 0.0, 0.0)),
                Vector((-lw * 0.5, ll * 0.45, ll * 0.08)),
                Vector((0.0, ll, -ll * 0.08)),
                Vector((lw * 0.5, ll * 0.45, ll * 0.08)),
            ]
            f = bm.faces.new([bm.verts.new(Vector((lx, ly, lz)) + rot @ p) for p in pts_l])
            f.material_index = m_idx

    bm.normal_update()
    assign_box_uvs(bm, scale=2.4)
    me = bpy.data.meshes.new("Welcome_BoxHedges")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Welcome_BoxHedges", me)
    for m in (core_mat, leaf_dark, leaf_mid, leaf_tip):
        obj.data.materials.append(m)
    col.objects.link(obj)


def add_poinsettia_plant(bm, center, radius, bract_mat, center_mat, leaf_mat, rng):
    """Build a lush 15-25cm poinsettia bush (soft full broad-ovate bracts + dark foliage leaves underneath, NO flat spiky stars)."""
    base_yaw = rng.uniform(0, math.tau)
    # 7 lush dark-green poinsettia leaves forming a full leafy base directly beneath the bracts
    for i in range(7):
        yaw = base_yaw + 0.35 + (i / 7.0) * math.tau + rng.uniform(-0.22, 0.22)
        z_off = -0.020 - rng.uniform(0.0, 0.055)
        add_curved_leaf(bm, center + Vector((0, 0, z_off)), radius * 0.58, radius * 0.92, rng.uniform(0.22, 0.65), yaw, leaf_mat, curl=0.28)

    # 7 full soft oval-pointed outer bracts (broad soft leaf shape w=0.56*len, natural domed cup, NEVER spiky triangles)
    cam_tilt = Euler((rng.uniform(0.16, 0.42), rng.uniform(-0.20, 0.20), 0.0), "XYZ").to_matrix()
    for i in range(7):
        yaw = base_yaw + (i / 7.0) * math.tau + rng.uniform(-0.18, 0.18)
        sz = radius * rng.uniform(0.84, 1.08)
        w = sz * 0.56
        rot = cam_tilt @ Euler((rng.uniform(0.06, 0.30), rng.uniform(-0.14, 0.14), yaw), "XYZ").to_matrix()
        pts = [
            Vector((0.0, 0.0, 0.0)),
            Vector((-w * 0.52, sz * 0.44, w * 0.16)),
            Vector((0.0, sz * 0.52, -sz * 0.03)),
            Vector((w * 0.52, sz * 0.44, w * 0.16)),
            Vector((0.0, sz, -sz * 0.22)),
        ]
        v = [bm.verts.new(center + rot @ p) for p in pts]
        for tri in ((v[0], v[1], v[4], v[2]), (v[0], v[2], v[4], v[3])):
            f = bm.faces.new(tri)
            f.material_index = bract_mat

    # 5 softer cupped inner bracts around center
    for i in range(5):
        yaw = base_yaw + 0.52 + (i / 5.0) * math.tau + rng.uniform(-0.15, 0.15)
        sz = radius * rng.uniform(0.50, 0.66)
        w = sz * 0.54
        rot = cam_tilt @ Euler((rng.uniform(-0.26, -0.06), 0.0, yaw), "XYZ").to_matrix()
        pts = [
            Vector((0.0, 0.0, 0.009)),
            Vector((-w * 0.50, sz * 0.46, 0.015)),
            Vector((0.0, sz, -sz * 0.06)),
            Vector((w * 0.50, sz * 0.46, 0.015)),
        ]
        f = bm.faces.new([bm.verts.new(center + rot @ p) for p in pts])
        f.material_index = bract_mat

    # Tiny golden-green cyathia bud cluster
    for k in range(3):
        a = k * 2.09 + base_yaw
        bc = center + cam_tilt @ Vector((0.006 * math.cos(a), 0.006 * math.sin(a), 0.015))
        m = Matrix.Translation(bc) @ Matrix.Scale(0.006, 4)
        ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0, matrix=m)
        vset = set(ret["verts"])
        for f in bm.faces:
            if all(vv in vset for vv in f.verts):
                f.material_index = center_mat


def add_small_pansy(bm, center, radius, petal_mat, eye_mat, rng):
    """Build a true 4-6cm (radius 2-3cm) 5-petal cupped garden pansy blossom perched on upright leafy shoots."""
    cam_tilt = Euler((rng.uniform(0.36, 0.85), rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35)), "XYZ").to_matrix()
    petal_angles = (-2.45, -0.70, -1.55, 0.15, 1.55)
    for idx, ang in enumerate(petal_angles):
        sz = radius * (1.12 if idx == 4 else rng.uniform(0.86, 1.04))
        w = sz * (1.12 if idx == 4 else 0.96)
        cup = -0.20 if idx < 2 else 0.08
        rot = cam_tilt @ Euler((cup, 0.0, ang), "XYZ").to_matrix()
        pts = [
            Vector((0.0, 0.0, 0.0)),
            Vector((-w * 0.54, sz * 0.52, sz * 0.15)),
            Vector((0.0, sz, sz * 0.04)),
            Vector((w * 0.54, sz * 0.52, sz * 0.15)),
        ]
        f = bm.faces.new([bm.verts.new(center + rot @ p) for p in pts])
        f.material_index = petal_mat
    if eye_mat is not None:
        ew = radius * 0.24
        pts = [Vector((-ew, -ew, 0.005)), Vector((ew, -ew, 0.005)), Vector((ew, ew, 0.005)), Vector((-ew, ew, 0.005))]
        f = bm.faces.new([bm.verts.new(center + cam_tilt @ p) for p in pts])
        f.material_index = eye_mat


def add_small_leaf_quad(bm, center, size_w, size_l, tilt, yaw, mat_idx, curl=0.22):
    """Lightweight 4-vert cupped small garden leaf (lets us pack 14,000+ real individual leaves at 60 FPS!)."""
    rot = Euler((tilt, 0.0, yaw), "XYZ").to_matrix()
    pts = [
        Vector((0.0, 0.0, 0.0)),
        Vector((-size_w * 0.52, size_l * 0.45, size_w * 0.22)),
        Vector((0.0, size_l, -size_l * curl)),
        Vector((size_w * 0.52, size_l * 0.45, size_w * 0.22)),
    ]
    f = bm.faces.new([bm.verts.new(center + rot @ p) for p in pts])
    f.material_index = mat_idx


def build_flower_bed(col, density=1.0):
    """Wall-to-wall lush garden bed behind a narrow 12cm bark edge: 100% real small dark leaves (0 blobby spheres), 15-25cm cream/red poinsettias, 4-6cm pansies."""
    mats = [
        make_mat("Flower_Leaf_Dark", (0.005, 0.019, 0.002), roughness=0.72),              # 0 deep shadowed small leaves
        make_mat("Flower_Leaf_Lush", (0.020, 0.058, 0.005), roughness=0.64),              # 1 rich mid-green foliage
        make_mat("Flower_Poinsettia_Cream", (0.95, 0.90, 0.40), roughness=0.58),          # 2 buttery cream poinsettia (prominent in photo.)
        make_mat("Flower_Poinsettia_Red", (0.48, 0.002, 0.004), roughness=0.58),          # 3 deep velvety crimson poinsettia
        make_mat("Flower_Pansy_Yellow", (0.96, 0.70, 0.004), roughness=0.56),             # 4 vivid golden-yellow 4-6cm pansy
        make_mat("Flower_Pansy_Purple", (0.14, 0.008, 0.54), roughness=0.58),             # 5 deep royal purple 4-6cm pansy
        make_mat("Flower_Berry_Center", (0.86, 0.74, 0.04), roughness=0.60),              # 6 yellow-green cyathia / eye
        make_mat("Flower_Pansy_White", (0.95, 0.94, 0.88), roughness=0.58),               # 7 crisp white 4-6cm pansy
        make_mat("Flower_Poinsettia_Ruby", (0.60, 0.008, 0.018), roughness=0.58),         # 8 ruby poinsettia
        make_mat("Flower_Leaf_Tip", (0.046, 0.112, 0.011), roughness=0.60),               # 9 sunlit olive foliage highlights
    ]

    bm = bmesh.new()
    rng = random.Random(2026)

    # 1. Dense wall-to-wall bushy plant rosettes made of 100% real small dark-green leaves (no smooth spheres/domes.)
    # 480 natural upright leafy tufts x 18 small curved leaves = 8,640 rosette leaves + 5,400 fill leaves = 14,000+ real leaves.
    n_tufts = int(460 * density)
    for _ in range(n_tufts):
        tx = rng.uniform(-7.5, 7.5)
        ty = rng.uniform(1.33, 2.12)
        back_t = max(0.0, (ty - 1.33) / 0.79)
        base_z = 0.025 + back_t * 0.06
        tuft_h = rng.uniform(0.09, 0.22) + back_t * 0.12
        for k in range(18):
            ang = (k / 18.0) * math.tau + rng.uniform(-0.25, 0.25)
            rad = rng.uniform(0.01, 0.11)
            lx = tx + math.cos(ang) * rad
            ly = ty + math.sin(ang) * rad * 0.85
            lz = base_z + rng.uniform(0.0, tuft_h)
            rr = rng.random() + (lz / 0.34) * 0.35
            m_idx = 9 if rr > 1.02 else (1 if rr > 0.45 else 0)
            add_small_leaf_quad(
                bm, Vector((lx, ly, lz)),
                rng.uniform(0.024, 0.044),
                rng.uniform(0.040, 0.072),
                rng.uniform(-0.25, 1.05),
                ang + rng.uniform(-0.4, 0.4),
                m_idx, curl=0.25,
            )

    # 2. Extra low shadowed dark foliage carpet right behind the 12cm bark edge so no bare soil gaps show at 2m
    n_fill = int(5200 * density)
    for _ in range(n_fill):
        lx = rng.uniform(-7.5, 7.5)
        ly = rng.uniform(1.32, 2.12)
        back_t = max(0.0, (ly - 1.32) / 0.80)
        lz = 0.02 + back_t * 0.14 + rng.uniform(0.0, 0.12)
        m_idx = 1 if rng.random() > 0.56 else 0
        add_small_leaf_quad(
            bm, Vector((lx, ly, lz)),
            rng.uniform(0.022, 0.040),
            rng.uniform(0.036, 0.064),
            rng.uniform(-0.15, 0.90),
            rng.uniform(0, math.tau),
            m_idx, curl=0.22,
        )

    # 3. Cream-white poinsettias of 15 to 25 cm total diameter (radius 0.075..0.118 m) - prominent in the photo.
    n_cream = int(240 * density)
    for _ in range(n_cream):
        cx = rng.uniform(-7.3, 7.3)
        cy = rng.uniform(1.48, 2.08)
        cz = 0.17 + (cy - 1.48) * 0.25 + rng.uniform(0.0, 0.12)
        add_poinsettia_plant(bm, Vector((cx, cy, cz)), rng.uniform(0.075, 0.118), 2, 6, 0, rng)

    # 4. Deep crimson-red poinsettias of 15 to 25 cm total diameter (radius 0.075..0.115 m)
    n_red = int(180 * density)
    for _ in range(n_red):
        cx = rng.uniform(-7.3, 7.3)
        cy = rng.uniform(1.44, 2.06)
        cz = 0.15 + (cy - 1.44) * 0.24 + rng.uniform(0.0, 0.12)
        bmat = 3 if rng.random() > 0.30 else 8
        add_poinsettia_plant(bm, Vector((cx, cy, cz)), rng.uniform(0.075, 0.115), bmat, 6, 0, rng)

    # 5. Hundreds of 4-6cm (radius 0.020..0.030 m) yellow, white, and purple pansies nestled in dense leafy rosettes.
    clump_specs = [
        (int(185 * density), 4, 6, (1.36, 1.94), 0.10, 0.24),  # ~920 bright golden-yellow 4-6cm pansies & yellow tufts.
        (int(115 * density), 7, 6, (1.35, 1.88), 0.09, 0.21),  # ~570 crisp white 4-6cm pansies
        (int(175 * density), 5, 6, (1.33, 1.70), 0.06, 0.17),  # ~870 royal purple 4-6cm pansies right along the front bark edge.
    ]
    for (n_clumps, p_mat, e_mat, (y0, y1), z_lo, z_hi) in clump_specs:
        for _ in range(n_clumps):
            bx = rng.uniform(-7.4, 7.4)
            by = rng.uniform(y0, y1)
            bz = z_lo + ((by - y0) / max(0.01, y1 - y0)) * (z_hi - z_lo)
            for _ in range(6):
                add_small_leaf_quad(bm, Vector((bx + rng.uniform(-0.05, 0.05), by + rng.uniform(-0.05, 0.05), bz - 0.02)),
                                    0.028, 0.048, rng.uniform(0.15, 0.90), rng.uniform(0, math.tau), 1 if rng.random() > 0.5 else 0, curl=0.22)
            n_blooms = rng.randint(4, 6)
            for _ in range(n_blooms):
                ox = rng.uniform(-0.075, 0.075)
                oy = rng.uniform(-0.060, 0.060)
                oz = rng.uniform(-0.01, 0.065)
                add_small_pansy(bm, Vector((bx + ox, by + oy, bz + oz)), rng.uniform(0.020, 0.030), p_mat, e_mat, rng)

    bm.normal_update()
    me = bpy.data.meshes.new("Welcome_FlowerBed")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Welcome_FlowerBed", me)
    for m in mats:
        obj.data.materials.append(m)
    col.objects.link(obj)


def build_single_basin_fountain(col, statue_lod_file):
    """Build exact single-basin Welcome Spot fountain using g20-models' museum-scanned standing statue.

    Matches the photo: ONE ornate scalloped stone basin at chest height
    (rim z=1.42m, diam=1.60m), compact pedestal hidden behind box hedges (no white ground rim peeking
    in front of MIAMI 2026), arched falling water jets, and lower standing classical statue (top z=2.76m).
    """
    stone_mat = make_mat("WelcomeFountain_Stone", (0.76, 0.78, 0.72), roughness=0.72)
    wet_mat = make_mat("WelcomeFountain_WetStone", (0.56, 0.58, 0.54), roughness=0.40)
    water_mat = make_mat("WelcomeFountain_ClearWater", (0.82, 0.88, 0.90), roughness=0.08, spec=0.65)
    pool_mat = make_mat("WelcomeFountain_Water", (0.04, 0.06, 0.07), roughness=0.06)

    # 1. Import museum-scanned standing statue & amphora from g20-models horse-fountain GLB
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=statue_lod_file)
    imported = [o for o in bpy.data.objects if o not in before]
    keep_names = ("Fountain_TopStatue", "Fountain_StoneAmphora")
    for o in imported:
        if o.type == "MESH" and any(o.name.startswith(k) for k in keep_names):
            # Bake world transform and lower statue from z=[2.10, 3.34] -> z=[1.48, 2.74] atop the single basin
            o.parent = None
            me_s = o.data
            for v in me_s.vertices:
                w = o.matrix_world @ v.co
                v.co = Vector((w.x * 1.04, w.y * 1.04, (w.z - 2.10) * 1.04 + 1.48))
            o.matrix_world = Matrix.Identity(4)
            me_s.update()
            for c in list(o.users_collection):
                c.objects.unlink(o)
            col.objects.link(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)

    # 2. Build ONE ornate 16-lobe scalloped basin (rim z=1.44m, diam=1.64m) + fluted pedestal (hidden behind hedges)
    bm = bmesh.new()
    segs = 32
    # Lathe profile (r, z) for pedestal + single wide scalloped basin + central statue plinth
    profile = [
        (0.54, 0.00), (0.52, 0.14), (0.34, 0.24), (0.26, 0.55), (0.23, 0.96),
        (0.32, 1.12), (0.58, 1.22), (0.80, 1.33), (0.84, 1.42), (0.82, 1.47),
        (0.74, 1.47), (0.68, 1.38), (0.44, 1.30), (0.28, 1.32), (0.26, 1.49), (0.01, 1.49),
    ]
    rings = []
    for (r, z) in profile:
        ring = []
        scallop = 1.0 if z < 1.18 or r < 0.45 else 1.0
        for i in range(segs):
            a = (i / segs) * math.tau
            lobe = 1.0 + (0.048 * math.cos(a * 16.0) if (1.20 <= z <= 1.48 and r >= 0.60) else 0.0)
            rr = r * lobe * scallop
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rings.append(ring)
    for j in range(len(rings) - 1):
        r0, r1 = rings[j], rings[j + 1]
        for i in range(segs):
            i2 = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[i2], r1[i2], r1[i]))
            f.material_index = 1 if profile[j][1] >= 1.15 else 0
            f.smooth = True

    # Subtle water surface inside the single bowl
    w_ring = [bm.verts.new((0.72 * math.cos((i / segs) * math.tau), 0.72 * math.sin((i / segs) * math.tau), 1.42)) for i in range(segs)]
    wf = bm.faces.new(w_ring)
    wf.material_index = 3

    # Compact hidden ground catch basin (radius 0.50m, height 0.10m -> completely hidden behind hedges & MIAMI 2026)
    g_prof = [(0.50, 0.0), (0.50, 0.10), (0.44, 0.10), (0.42, 0.04)]
    g_rings = [[bm.verts.new((r * math.cos((i / segs) * math.tau), r * math.sin((i / segs) * math.tau), z)) for i in range(segs)] for (r, z) in g_prof]
    for j in range(len(g_rings) - 1):
        for i in range(segs):
            i2 = (i + 1) % segs
            f = bm.faces.new((g_rings[j][i], g_rings[j][i2], g_rings[j + 1][i2], g_rings[j + 1][i]))
            f.material_index = 0
            f.smooth = True

    # 20 delicate arched translucent falling water streams cascading from the single basin rim
    for s in range(20):
        a = (s / 20.0) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        tx, ty = -sa, ca
        prev = None
        for k in range(7):
            t = k / 6.0
            rad = 0.81 + 0.30 * t
            zz = 1.44 - 1.16 * (t * t)
            hw = 0.011 + 0.008 * t
            v0 = bm.verts.new((rad * ca - tx * hw, rad * sa - ty * hw, zz))
            v1 = bm.verts.new((rad * ca + tx * hw, rad * sa + ty * hw, zz))
            if prev is not None:
                f = bm.faces.new((prev[0], prev[1], v1, v0))
                f.material_index = 2
            prev = (v0, v1)

    bm.normal_update()
    me = bpy.data.meshes.new("WelcomeFountain_SingleBasin")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("WelcomeFountain_SingleBasin", me)
    for m in (stone_mat, wet_mat, water_mat, pool_mat):
        obj.data.materials.append(m)
    col.objects.link(obj)


def export_fountain_lod(lod_name, src_lod):
    """Export single-basin welcome-fountain GLB reusing g20-models' museum-scanned statue."""
    clear_scene()
    col = bpy.data.collections.new("WelcomeFountain")
    bpy.context.scene.collection.children.link(col)
    src_path = os.path.join(PARTS_DIR, f"horse-fountain/horse-fountain-{src_lod}.glb")
    build_single_basin_fountain(col, src_path)
    out_path = os.path.join(OUT_GARDEN, f"welcome-fountain-{lod_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in col.objects if o.type == "MESH")
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported fountain {lod_name}: {tris} polys, {kb:.0f} KB -> {out_path}")
    return out_path


def export_garden_lod(lod_name, density):
    """Build and export our owned welcome-ground-garden GLB at given LOD density."""
    clear_scene()
    col = bpy.data.collections.new("WelcomeGroundGarden")
    bpy.context.scene.collection.children.link(col)
    build_ground_and_carpet(col)
    build_box_hedges(col, density=density)
    build_flower_bed(col, density=density)
    out_path = os.path.join(OUT_GARDEN, f"welcome-ground-garden-{lod_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in col.objects if o.type == "MESH")
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported {lod_name}: {tris} polys, {kb:.0f} KB -> {out_path}")
    return out_path


def import_glb_placed(path, name, pos_gltf, rot_y, scale):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    holder = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(holder)
    holder.location = gltf_to_blender(pos_gltf)
    holder.rotation_euler = Euler((0.0, 0.0, rot_y), "XYZ")
    holder.scale = Vector((scale, scale, scale))
    for o in added:
        if o.parent is None:
            o.parent = holder
    return holder, added


def setup_world_and_light():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for dev in prefs.devices:
        dev.use = True
    scene.cycles.device = "GPU"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 8

    # AgX Medium High Contrast (identical to Entrance & Venue)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.10

    # Real Miami HDRI sky light
    world = bpy.data.worlds.new("WelcomeWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.15
    hdri_path = os.path.join(ASSETS_DIR, "hdri/kloofendal_43d_clear_puresky_2k.exr")
    if os.path.exists(hdri_path):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdri_path)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(146.5))
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        bg.inputs["Color"].default_value = (0.45, 0.66, 0.92, 1.0)
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Soft bright warm morning sun hitting front colonnade from SSE (matching the photo)
    sun_data = bpy.data.lights.new("MiamiMorningSun", type="SUN")
    sun_data.energy = 3.1
    sun_data.color = (1.0, 0.96, 0.90)
    sun_data.angle = math.radians(5.5)  # Soft hazy coastal morning sun matching arrival photos
    sun_obj = bpy.data.objects.new("MiamiMorningSun", sun_data)
    bpy.context.scene.collection.objects.link(sun_obj)
    # Direction TO sun in Blender coords: [0.32, -0.76, 0.56] -> light points along [-0.32, +0.76, -0.56]
    sun_dir = Vector((-0.32, 0.76, -0.56)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()


def render_composed_welcome():
    """Compose all 4 parts (garden/carpet + venue-welcome-front + g20-letters + horse-fountain) and render."""
    clear_scene()
    col = bpy.data.collections.new("WelcomeGroundGarden")
    bpy.context.scene.collection.children.link(col)
    build_ground_and_carpet(col)
    build_box_hedges(col, density=1.0)
    build_flower_bed(col, density=1.0)

    # Mount peer GLBs at exact join positions
    p = JOIN_SPEC["parts"]
    _, front_objs = import_glb_placed(
        os.path.join(PARTS_DIR, "venue-welcome-front/venue-welcome-front-near.glb"),
        "VenueWelcomeFront",
        p["venue-welcome-front"]["pos_gltf"],
        p["venue-welcome-front"]["rotY"],
        p["venue-welcome-front"]["scale"],
    )
    # Soften imported glass/sconce reflections in Cycles so doors mirror soft outdoor garden light like the photo
    for mat in bpy.data.materials:
        if mat.name.startswith("Welcome_Door_Glass") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.045, 0.055, 0.050, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.06
                if "Coat Weight" in bsdf.inputs:
                    bsdf.inputs["Coat Weight"].default_value = 0.85
        elif mat.name.startswith("Welcome_Warm_Glow") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf and "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 0.22
        elif mat.name.startswith("Welcome_Scarlet_Carpet") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.42, 0.008, 0.008, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.90
    import_glb_placed(
        os.path.join(PARTS_DIR, "g20-letters/g20-letters-near.glb"),
        "G20Letters",
        p["g20-letters"]["pos_gltf"],
        p["g20-letters"]["rotY"],
        p["g20-letters"]["scale"],
    )
    import_glb_placed(
        os.path.join(OUT_GARDEN, "welcome-fountain-near.glb"),
        "WelcomeFountain",
        p["welcome-fountain"]["pos_gltf"],
        p["welcome-fountain"]["rotY"],
        p["welcome-fountain"]["scale"],
    )

    setup_world_and_light()

    # Exact 92mm long-lens camera with real shallow DoF (focus on 2-person standing mark at 13.8m -> soft background.)
    cam_spec = JOIN_SPEC["cameraArrival"]
    cam_data = bpy.data.cameras.new("WelcomeCam")
    cam_data.lens = cam_spec["lens_mm_ff"]
    cam_data.sensor_width = cam_spec["sensor_width_mm"]
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = cam_spec["focus_dist_m"]
    cam_data.dof.aperture_fstop = cam_spec["fstop"]
    cam_obj = bpy.data.objects.new("WelcomeCam", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    cam_pos = gltf_to_blender(cam_spec["pos_gltf"])
    cam_tgt = gltf_to_blender(cam_spec["target_gltf"])
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (cam_tgt - cam_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj

    scene = bpy.context.scene
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    out_png = os.path.join(OUT_SPOT, "welcome-cycles.png")
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)

    # Save join spec + build 2-panel (Photo | Ours) 640px sheet
    with open(os.path.join(OUT_SPOT, "welcome-join-spec.json"), "w") as f:
        json.dump(JOIN_SPEC, f, indent=2)
        f.write("\n")

    pair_png = os.path.join(OUT_SPOT, "welcome-photo-ours-640.png")
    subprocess.run([
        "ffmpeg", "-v", "error", "-y",
        "-i", HERO_PHOTO, "-i", out_png,
        "-filter_complex",
        "[0:v]scale=640:427:force_original_aspect_ratio=increase,crop=640:427[a];"
        "[1:v]scale=640:427:force_original_aspect_ratio=increase,crop=640:427[b];"
        "[a][b]hstack=inputs=2",
        pair_png,
    ], check=True, timeout=30)
    print(f"Rendered Welcome Spot -> {out_png} and sheet -> {pair_png}")


def main():
    export_garden_lod("near", 1.0)
    export_garden_lod("mid", 0.42)
    export_garden_lod("far", 0.14)
    export_fountain_lod("near", "near")
    export_fountain_lod("mid", "middle")
    export_fountain_lod("far", "far")
    if "--export-only" not in sys.argv:
        render_composed_welcome()


if __name__ == "__main__":
    main()
