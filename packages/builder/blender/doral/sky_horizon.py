"""Flat 360-degree Miami Doral horizon: continuous flat tropical treeline, palms, terracotta roofs and Downtown Doral."""
import math
import os
import random
import bpy
import bmesh
from mathutils import Matrix, Vector


def build_miami_horizon(name: str, palm_sprite_png: str = "", radius: float = 420.0) -> bpy.types.Object:
    """True flat South Florida horizon (no hills!): flat treeline canopy, palm clusters, villas and NE Downtown Doral."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rng = random.Random(305)

    # 1. Flat continuous low dark canopy treeline belt (strictly flat South Florida terrain, organic micro-canopy 7-11m).
    segs = 288
    bot, top = [], []
    for i in range(segs):
        a = (math.tau * i) / segs
        ca, sa = math.cos(a), math.sin(a)
        # Flat Miami tree canopy height (8-11m, NO hills or mountains!).
        h = 8.8 + 1.4 * math.sin(i * 1.3) + 0.9 * math.sin(i * 3.7) + rng.uniform(-0.8, 1.1)
        bot.append(bm.verts.new((radius * ca, radius * sa, -1.5)))
        top.append(bm.verts.new((radius * ca, radius * sa, h)))
    for i in range(segs):
        ni = (i + 1) % segs
        f = bm.faces.new((bot[i], bot[ni], top[ni], top[i]))
        f.material_index = 0
        f.smooth = True

    # 2. Low 2-3 storey Mediterranean terracotta-roofed resort villas tucked BEHIND the flat treeline.
    for k in range(36):
        a = (math.tau * k) / 36.0 + rng.uniform(-0.04, 0.04)
        d = radius + 12.0 + rng.uniform(0.0, 18.0)
        w = rng.uniform(16.0, 32.0)
        dep = rng.uniform(10.0, 16.0)
        h = rng.uniform(7.5, 11.2)
        rot_z = Matrix.Rotation(a + rng.uniform(-0.25, 0.25), 4, "Z")
        pos = Vector((d * math.cos(a), d * math.sin(a), h * 0.5 - 1.0))
        rw = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(pos) @ rot_z @ Matrix.Diagonal((w, dep, h, 1.0)))
        for v in rw["verts"]:
            for f in v.link_faces:
                f.material_index = 4
        # Sloped terracotta hipped roof cap peeking above the stucco walls.
        rr = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=w * 0.62, radius2=w * 0.18, depth=2.8, matrix=Matrix.Translation(Vector((d * math.cos(a), d * math.sin(a), h + 0.3))) @ rot_z)
        for v in rr["verts"]:
            for f in v.link_faces:
                f.material_index = 5

    # 3. Dense organic clusters of distant Miami palms poking above the flat canopy (varied groups, NOT evenly spaced!).
    if palm_sprite_png and os.path.exists(palm_sprite_png):
        for cl in range(44):
            base_a = (math.tau * cl) / 44.0 + rng.uniform(-0.04, 0.04)
            group_n = rng.randint(4, 8)
            for _ in range(group_n):
                a = base_a + rng.uniform(-0.025, 0.025)
                d = radius - rng.uniform(8.0, 38.0)
                cx, cy = d * math.cos(a), d * math.sin(a)
                tx, ty = -math.sin(a), math.cos(a)
                ph = rng.uniform(11.5, 19.5)
                pw = ph * 0.48
                v0, v1 = bm.verts.new((cx - tx * pw, cy - ty * pw, -1.0)), bm.verts.new((cx + tx * pw, cy + ty * pw, -1.0))
                v2, v3 = bm.verts.new((cx + tx * pw, cy + ty * pw, ph)), bm.verts.new((cx - tx * pw, cy - ty * pw, ph))
                f = bm.faces.new((v0, v1, v2, v3))
                f.material_index = 3
                for lp, uv in zip(f.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
                    lp[uv_layer].uv = uv

    # 4. Real Downtown Doral mid-rise cluster located at TRUE Northeast (azimuth ~42-62 deg CW from North = Blender angle ~0.48..0.84 rad).
    # Never a lone white tower to the West: 5 realistic varied-height glass-and-concrete Doral buildings grouped together.
    doral_towers = [
        (0.54, 520, 32, 20, 48, 13),
        (0.60, 560, 28, 18, 56, 15),
        (0.66, 540, 36, 20, 40, 11),
        (0.73, 590, 30, 18, 44, 12),
        (0.80, 550, 26, 18, 34, 9),
    ]
    for a, dist, w, d, h, floors in doral_towers:
        rot_z = Matrix.Rotation(a + 0.15, 4, "Z")
        base_pos = Vector((dist * math.cos(a), dist * math.sin(a), -1.5))
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(base_pos + Vector((0, 0, h * 0.5))) @ rot_z @ Matrix.Diagonal((w * 0.88, d * 0.88, h, 1.0)))
        for v in res["verts"]:
            for f in v.link_faces:
                f.material_index = 1
        for fl in range(floors + 1):
            fz = (fl / float(floors)) * h
            rs = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(base_pos + Vector((0, 0, fz))) @ rot_z @ Matrix.Diagonal((w, d, 0.52, 1.0)))
            for v in rs["verts"]:
                for f in v.link_faces:
                    f.material_index = 2

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)

    # Humid South Florida atmospheric haze palette (soft coastal blues muted into distance).
    for mname, col, rough in (
        ("HorizonFlatCanopy", (0.10, 0.17, 0.12), 0.94),
        ("HorizonTowerGlass", (0.28, 0.42, 0.54), 0.22),
        ("HorizonTowerConcrete", (0.72, 0.76, 0.80), 0.68),
    ):
        m = bpy.data.materials.new(mname)
        m.use_nodes = True
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (col[0], col[1], col[2], 1.0)
        bsdf.inputs["Roughness"].default_value = rough
        obj.data.materials.append(m)

    # Index 3: hazy distant palm clusters.
    mp = bpy.data.materials.new("HorizonPalmSilhouettes")
    mp.use_nodes = True
    nt = mp.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88
    if palm_sprite_png and os.path.exists(palm_sprite_png):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(palm_sprite_png, check_existing=True)
        dtint = nt.nodes.new("ShaderNodeMix")
        dtint.data_type = "RGBA"
        dtint.blend_type = "MULTIPLY"
        dtint.inputs["Factor"].default_value = 1.0
        nt.links.new(tex.outputs["Color"], dtint.inputs["A"])
        dtint.inputs["B"].default_value = (0.36, 0.44, 0.36, 1.0)
        hmix = nt.nodes.new("ShaderNodeMix")
        hmix.data_type = "RGBA"
        hmix.inputs["Factor"].default_value = 0.26
        nt.links.new(dtint.outputs["Result"], hmix.inputs["A"])
        hmix.inputs["B"].default_value = (0.24, 0.33, 0.40, 1.0)
        nt.links.new(hmix.outputs["Result"], bsdf.inputs["Base Color"])
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    obj.data.materials.append(mp)

    # Index 4 & 5: distant hazy Doral Mediterranean stucco walls + warm terracotta roofs.
    for mname, col in (("HorizonVillaStucco", (0.64, 0.62, 0.56)), ("HorizonTerracotta", (0.48, 0.34, 0.26))):
        m = bpy.data.materials.new(mname)
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (col[0], col[1], col[2], 1.0)
        m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
        obj.data.materials.append(m)
    return obj
