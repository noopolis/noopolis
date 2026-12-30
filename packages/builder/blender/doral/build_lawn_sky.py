"""Build Doral Bermuda lawn (baked mowing + dry spots + soil edge + fallen leaves + 3D blades) and flat Miami horizon."""
import argparse
import json
import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from doral_common import (
    add_camera,
    export_glb,
    make_pbr_material,
    mesh_tri_count,
    reset_scene,
    save_side_by_side,
    setup_cycles,
    setup_miami_sky,
    write_sheet,
)
from lawn_textures import build_baked_lawn_maps
from sky_horizon import build_miami_horizon


def lawn_height(x: float, y: float) -> float:
    return 0.065 * math.sin(x * 0.22) * math.cos(y * 0.19) + 0.028 * math.sin(x * 0.62 + y * 0.48)


def make_baked_lawn_mat(name: str, maps: dict[str, str], uv_scale: float = 1.25) -> bpy.types.Material:
    """Clean image-only PBR lawn material that exports 1:1 to glTF (identical in Cycles and WebGL2!)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (uv_scale, uv_scale, 1.0)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    dtex = nt.nodes.new("ShaderNodeTexImage")
    dtex.image = bpy.data.images.load(maps["diff"], check_existing=True)
    nt.links.new(mp.outputs["Vector"], dtex.inputs["Vector"])
    nt.links.new(dtex.outputs["Color"], bsdf.inputs["Base Color"])

    rtex = nt.nodes.new("ShaderNodeTexImage")
    rtex.image = bpy.data.images.load(maps["rough"], check_existing=True)
    rtex.image.colorspace_settings.name = "Non-Color"
    nt.links.new(mp.outputs["Vector"], rtex.inputs["Vector"])
    nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = bpy.data.images.load(maps["norm"], check_existing=True)
    ntex.image.colorspace_settings.name = "Non-Color"
    nt.links.new(mp.outputs["Vector"], ntex.inputs["Vector"])
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.95
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_blade_mat(name: str, color: tuple[float, float, float], rough: float = 0.70) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.14
    return mat


def build_bermuda_tuft(name: str, mats: list[bpy.types.Material], n_blades: int = 34, radius: float = 0.28, max_h: float = 0.068) -> bpy.types.Object:
    rng = random.Random(108)
    bm = bmesh.new()
    for _ in range(n_blades):
        a = rng.uniform(0.0, math.tau)
        r = radius * math.sqrt(rng.random())
        bx, by = r * math.cos(a), r * math.sin(a)
        h = max_h * rng.uniform(0.50, 1.15)
        bw = rng.uniform(0.005, 0.009)
        lean_a = rng.uniform(0.0, math.tau)
        lean_d = h * rng.uniform(0.32, 0.78)
        dx, dy = math.cos(lean_a), math.sin(lean_a)
        sx, sy = -dy, dx
        v0a, v0b = bm.verts.new((bx - sx * bw, by - sy * bw, -0.012)), bm.verts.new((bx + sx * bw, by + sy * bw, -0.012))
        v1a = bm.verts.new((bx + dx * lean_d * 0.42 - sx * bw * 0.65, by + dy * lean_d * 0.42 - sy * bw * 0.65, h * 0.56))
        v1b = bm.verts.new((bx + dx * lean_d * 0.42 + sx * bw * 0.65, by + dy * lean_d * 0.42 + sy * bw * 0.65, h * 0.56))
        v2 = bm.verts.new((bx + dx * lean_d, by + dy * lean_d, h))
        roll = rng.random()
        m_i = 0 if roll < 0.62 else (1 if roll < 0.88 else 2)
        for vs in ((v0a, v0b, v1b, v1a), (v1a, v1b, v2)):
            f = bm.faces.new(vs)
            f.material_index = m_i
            f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)
    return obj


def build_lawn_patch(name: str, size_x: float, size_y: float, segs: int, mat: bpy.types.Material) -> bpy.types.Object:
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    grid = [[bm.verts.new((-size_x * 0.5 + size_x * (i / segs), -size_y * 0.5 + size_y * (j / segs), lawn_height(-size_x * 0.5 + size_x * (i / segs), -size_y * 0.5 + size_y * (j / segs)))) for i in range(segs + 1)] for j in range(segs + 1)]
    for j in range(segs):
        for i in range(segs):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x / size_x + 0.5, lp.vert.co.y / size_y + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_conformed_mulch_and_leaves(name: str, cx: float, cy: float, radius: float, mulch_mat: bpy.types.Material, leaf_mats: list[bpy.types.Material]) -> bpy.types.Object:
    """Conformed palm bark mulch ring + dark soil edge + 140 scattered fallen dry brown palm leaflets & leaves on the grass."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    segs = 32
    center = bm.verts.new((cx, cy, lawn_height(cx, cy) + 0.055))
    mid_ring, out_ring, soil_ring = [], [], []
    for i in range(segs):
        a = (math.tau * i) / segs
        wob = 1.0 + 0.035 * math.sin(i * 3.0)
        mx, my = cx + radius * 0.72 * wob * math.cos(a), cy + radius * 0.72 * wob * math.sin(a)
        ox, oy = cx + radius * wob * math.cos(a), cy + radius * wob * math.sin(a)
        sx, sy = cx + (radius + 0.16) * wob * math.cos(a), cy + (radius + 0.16) * wob * math.sin(a)
        mid_ring.append(bm.verts.new((mx, my, lawn_height(mx, my) + 0.048)))
        out_ring.append(bm.verts.new((ox, oy, lawn_height(ox, oy) + 0.004)))
        soil_ring.append(bm.verts.new((sx, sy, lawn_height(sx, sy) - 0.015)))
    for i in range(segs):
        ni = (i + 1) % segs
        for f, mi in (
            (bm.faces.new((center, mid_ring[i], mid_ring[ni])), 0),
            (bm.faces.new((mid_ring[i], out_ring[i], out_ring[ni], mid_ring[ni])), 0),
            (bm.faces.new((out_ring[i], soil_ring[i], soil_ring[ni], out_ring[ni])), 0),
        ):
            f.material_index = mi
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = ((lp.vert.co.x - cx) * 1.1, (lp.vert.co.y - cy) * 1.1)

    # Scatter 150 fallen dry brown/straw palm leaflets and oval leaves resting naturally on the lawn around the tree & kerb.
    rng = random.Random(219)
    for k in range(150):
        lx = rng.uniform(-6.8, 6.8)
        ly = rng.uniform(-6.2, 5.2)
        lz = lawn_height(lx, ly) + 0.014
        yaw = rng.uniform(0.0, math.tau)
        dx, dy = math.cos(yaw), math.sin(yaw)
        sx, sy = -dy, dx
        if k % 3 == 0:  # slender fallen dried palm leaflet strip
            ll, lw = rng.uniform(0.18, 0.34), rng.uniform(0.014, 0.022)
        else:  # small fallen dry broadleaf/ficus leaf
            ll, lw = rng.uniform(0.06, 0.11), rng.uniform(0.032, 0.055)
        v0 = bm.verts.new((lx - dx * ll * 0.5, ly - dy * ll * 0.5, lz))
        v1 = bm.verts.new((lx + sx * lw * 0.5, ly + sy * lw * 0.5, lz + 0.006))
        v2 = bm.verts.new((lx + dx * ll * 0.5, ly + dy * ll * 0.5, lz + 0.002))
        v3 = bm.verts.new((lx - sx * lw * 0.5, ly - sy * lw * 0.5, lz + 0.006))
        f = bm.faces.new((v0, v1, v2, v3))
        f.material_index = 1 if (k % 2 == 0) else 2
        f.smooth = True

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mulch_mat)
    for m in leaf_mats:
        obj.data.materials.append(m)
    return obj


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--spec", default="")
    parser.add_argument("--photo", default="")
    parser.add_argument("--blend-out", default="")
    args, _ = parser.parse_known_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    sun_elev, sun_azim = 32.95, 146.52
    if args.spec and os.path.exists(args.spec):
        with open(args.spec, "r", encoding="utf-8") as fh:
            sp = json.load(fh)
        sun_elev = sp["sun"]["elevationDeg"]
        sun_azim = sp["sun"]["azimuthDegCWFromNorth"]

    tex_cache = os.path.join(args.assets, "baked_lawn_textures")
    lawn_maps = build_baked_lawn_maps(args.assets, tex_cache, force=True)

    reset_scene()
    scene = setup_cycles(samples=64, width=960, height=720)
    hdri_day = os.path.join(args.assets, "hdri", "kloofendal_43d_clear_puresky_2k.exr")
    setup_miami_sky(hdri_day, sun_elev_deg=sun_elev, sun_azim_deg=sun_azim, sun_energy=5.4, hdri_strength=1.25)

    lawn_dir = os.path.join(args.out, "doral-lawn")
    os.makedirs(lawn_dir, exist_ok=True)
    lawn_mat = make_baked_lawn_mat("DoralBermudaLawnBaked", lawn_maps, uv_scale=1.25)
    mulch_mat = make_pbr_material("DoralPalmMulchRing", os.path.join(args.assets, "textures", "aerial_wood_snips"), uv_scale=(3.2, 3.2), tint=(0.32, 0.19, 0.12), rough_bias=0.14, normal_strength=1.15)
    for node in mulch_mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > 512:
            node.image.scale(512, 512)
            node.image.pack()

    blade_mats = [
        make_blade_mat("BermudaBladeMain", (0.085, 0.195, 0.025)),
        make_blade_mat("BermudaBladeSun", (0.145, 0.275, 0.036)),
        make_blade_mat("BermudaBladeDry", (0.34, 0.29, 0.12), rough=0.82),
    ]
    fallen_mats = [
        make_blade_mat("FallenLeafBrown", (0.24, 0.15, 0.07), rough=0.84),
        make_blade_mat("FallenLeafStraw", (0.42, 0.32, 0.14), rough=0.80),
    ]
    tuft = build_bermuda_tuft("bermuda_tuft_near", blade_mats, n_blades=34, radius=0.28, max_h=0.068)
    tuft_t = mesh_tri_count([tuft])
    tuft_b = export_glb([tuft], os.path.join(lawn_dir, "bermuda-tuft-near.glb"))

    lawn_near = build_lawn_patch("doral_lawn_near", 30.0, 30.0, segs=24, mat=lawn_mat)
    mulch_leaves = build_conformed_mulch_and_leaves("doral_mulch_and_leaves", -2.2, 2.8, radius=0.92, mulch_mat=mulch_mat, leaf_mats=fallen_mats)

    rng = random.Random(348)
    clumps = []
    for ix in range(-7, 8):
        for iy in range(-7, 5):
            gx = ix * 0.72 + rng.uniform(-0.30, 0.30)
            gy = iy * 0.72 + rng.uniform(-0.30, 0.30)
            if math.hypot(gx + 2.2, gy - 2.8) < 0.96:
                continue
            c = tuft.copy()
            c.data = tuft.data.copy()
            c.location = Vector((gx, gy, lawn_height(gx, gy)))
            c.rotation_euler = Euler((0.0, 0.0, rng.uniform(0.0, math.tau)), "XYZ")
            sc = rng.uniform(1.15, 1.55)
            c.scale = Vector((sc, sc, rng.uniform(0.85, 1.15)))
            scene.collection.objects.link(c)
            clumps.append(c)

    bpy.ops.object.select_all(action="DESELECT")
    for c in clumps:
        c.select_set(True)
    bpy.context.view_layer.objects.active = clumps[0]
    bpy.ops.object.join()
    clumps_joined = bpy.context.view_layer.objects.active
    clumps_joined.name = "bermuda_foreground_blades"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    tuft.hide_render = True
    tuft.location = (0, 0, -50)

    near_t = mesh_tri_count([lawn_near, clumps_joined, mulch_leaves])
    near_b = export_glb([lawn_near, clumps_joined, mulch_leaves], os.path.join(lawn_dir, "doral-lawn-near.glb"))

    lawn_mid = build_lawn_patch("doral_lawn_mid", 30.0, 30.0, segs=8, mat=lawn_mat)
    mid_t = mesh_tri_count([lawn_mid, mulch_leaves])
    mid_b = export_glb([lawn_mid, mulch_leaves], os.path.join(lawn_dir, "doral-lawn-mid.glb"))
    bpy.data.objects.remove(lawn_mid, do_unlink=True)

    lawn_far = build_lawn_patch("doral_lawn_far", 30.0, 30.0, segs=2, mat=lawn_mat)
    far_t = mesh_tri_count([lawn_far])
    far_b = export_glb([lawn_far], os.path.join(lawn_dir, "doral-lawn-far.glb"))
    bpy.data.objects.remove(lawn_far, do_unlink=True)

    write_sheet(lawn_dir, "doral-lawn", {
        "footprint_m": "30x30m baked Bermuda lawn (mowing bands, Dec dry spots, soil edges, 150 fallen leaves) + 3D blades",
        "triangles_near": near_t, "triangles_tuft": tuft_t, "triangles_mid": mid_t, "triangles_far": far_t,
        "size_kb_near": round(near_b / 1024, 1), "size_kb_tuft": round(tuft_b / 1024, 1), "size_kb_mid": round(mid_b / 1024, 1), "size_kb_far": round(far_b / 1024, 1),
        "sources": "ambientCG Grass004 + Grass001, Poly Haven aerial_wood_snips (CC0) + 3D Bermuda blades & fallen leaves",
    })
    print(f"EXPORTED doral-lawn: near={near_t} ({near_b/1024:.0f}KB) mid={mid_t} ({mid_b/1024:.0f}KB) far={far_t}", flush=True)

    # 2. Flat 360-deg Miami Horizon Ring (trees, palms, low villas, NE Downtown Doral cluster, no hills!).
    sky_dir = os.path.join(args.out, "miami-sky")
    os.makedirs(sky_dir, exist_ok=True)
    palm_sprite = os.path.join(args.assets, "baked_palm_textures", "royal-palm-a_far_v2.png")
    horizon = build_miami_horizon("doral_horizon_ring", palm_sprite_png=palm_sprite, radius=420.0)
    hor_t = mesh_tri_count([horizon])
    hor_b = export_glb([horizon], os.path.join(sky_dir, "miami-horizon-far.glb"))
    write_sheet(sky_dir, "miami-sky", {
        "date_time": "2026-12-14 10:15 EST, Miami 25.814N 80.3355W",
        "sun_elevation_deg": sun_elev, "sun_azimuth_deg_cw_north": sun_azim,
        "hdri_day_exr": hdri_day, "horizon_triangles": hor_t, "horizon_size_kb": round(hor_b / 1024, 1),
        "horizon_features": "100% flat Miami treeline, 44 palm clusters, 36 terracotta villas, NE Downtown Doral 5-tower cluster",
        "sources": "Poly Haven kloofendal_43d_clear_puresky & qwantani_dusk_1_puresky (CC0)",
    })
    print(f"EXPORTED miami-sky: horizon={hor_t} tris ({hor_b/1024:.0f}KB)", flush=True)

    bpy.ops.mesh.primitive_plane_add(size=860.0, location=(0.0, 0.0, -0.06))
    ext = bpy.context.active_object
    ext.data.materials.append(make_baked_lawn_mat("FarLawnSkirt", lawn_maps, uv_scale=28.0))

    if args.blend_out:
        os.makedirs(os.path.dirname(args.blend_out), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=args.blend_out)

    add_camera("LawnSkyCam", loc=(0.0, -6.5, 1.15), target=(-12.0, 4.0, 1.10), lens_mm=34.0)
    render_out = os.path.join(lawn_dir, "cycles-render.png")
    scene.render.filepath = render_out
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
