"""Cycles frond curtain baking and palm PBR materials."""
import math, os, random, bpy, bmesh
from mathutils import Vector
from doral_common import reset_scene, setup_cycles, setup_miami_sky

def make_image_bsdf(name: str, maps: dict[str, str], tint=(1.0, 1.0, 1.0)) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    dtex = nt.nodes.new("ShaderNodeTexImage")
    dtex.image = bpy.data.images.load(maps["diff"], check_existing=True)
    tm = nt.nodes.new("ShaderNodeMix")
    tm.data_type = "RGBA"
    tm.blend_type = "MULTIPLY"
    tm.inputs["Factor"].default_value = 1.0
    nt.links.new(dtex.outputs["Color"], tm.inputs["A"])
    tm.inputs["B"].default_value = (tint[0], tint[1], tint[2], 1.0)
    nt.links.new(tm.outputs["Result"], bsdf.inputs["Base Color"])

    if "rough" in maps:
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = bpy.data.images.load(maps["rough"], check_existing=True)
        rtex.image.colorspace_settings.name = "Non-Color"
        nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])
    if "norm" in maps:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = bpy.data.images.load(maps["norm"], check_existing=True)
        ntex.image.colorspace_settings.name = "Non-Color"
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.85
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_frond_sheet_mat(
    name: str,
    rgba_png: str,
    tint=(1.0, 1.0, 1.0),
    translucency: float = 0.30,
    roughness: float = 0.38,
) -> bpy.types.Material:
    """Alpha-cutout Cycles+glTF frond material with golden-green translucent sun backlight."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(rgba_png, check_existing=True)
    tm = nt.nodes.new("ShaderNodeMix")
    tm.data_type = "RGBA"
    tm.blend_type = "MULTIPLY"
    tm.inputs["Factor"].default_value = 1.0
    nt.links.new(tex.outputs["Color"], tm.inputs["A"])
    tm.inputs["B"].default_value = (tint[0], tint[1], tint[2], 1.0)
    nt.links.new(tm.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])

    if translucency > 0.0:
        trans = nt.nodes.new("ShaderNodeBsdfTranslucent")
        warm = nt.nodes.new("ShaderNodeMix")
        warm.data_type = "RGBA"
        warm.blend_type = "MULTIPLY"
        warm.inputs["Factor"].default_value = 1.0
        nt.links.new(tm.outputs["Result"], warm.inputs["A"])
        warm.inputs["B"].default_value = (1.55, 1.65, 0.55, 1.0)
        nt.links.new(warm.outputs["Result"], trans.inputs["Color"])
        mix_lit = nt.nodes.new("ShaderNodeMixShader")
        mix_lit.inputs["Fac"].default_value = translucency
        nt.links.new(bsdf.outputs["BSDF"], mix_lit.inputs[1])
        nt.links.new(trans.outputs["BSDF"], mix_lit.inputs[2])
        # Apply alpha mask cleanly after translucent mix so background stays 100% transparent.
        alpha_sh = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix_alpha = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(tex.outputs["Alpha"], mix_alpha.inputs["Fac"])
        nt.links.new(alpha_sh.outputs["BSDF"], mix_alpha.inputs[1])
        nt.links.new(mix_lit.outputs["Shader"], mix_alpha.inputs[2])
        nt.links.new(mix_alpha.outputs["Shader"], out.inputs["Surface"])
    else:
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def bake_dense_leaflet_curtain(
    leaflet_maps: dict[str, str],
    out_png: str,
    hdri_path: str,
    n_leaflets: int = 72,
    max_len: float = 0.96,
    blade_w: float = 0.031,
    stiff: bool = False,
    seed: int = 17,
    force: bool = False,
) -> str:
    """Bake ONE airy feathery botanical leaflet curtain with no edge clipping and crisp sky gaps."""
    if not force and os.path.exists(out_png):
        return out_png
    reset_scene()
    scene = setup_cycles(samples=32, width=1024, height=512)
    scene.render.film_transparent = True
    setup_miami_sky(hdri_path, sun_elev_deg=62.0, sun_azim_deg=155.0, sun_energy=3.8, hdri_strength=1.35)

    rng = random.Random(seed)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    frond_len = 4.0

    # Place slender separated feathery leaflets along X in [0.24, 3.65] so tips taper cleanly well inside X < 3.95.
    for k in range(n_leaflets):
        u_norm = k / max(1, n_leaflets - 1)
        t = 0.06 + 0.85 * u_norm
        x0 = t * frond_len
        # Graceful feather envelope: builds quickly from petiole, peaks at 38%, tapers smoothly to fine point at tip.
        env = (math.sin(math.pi * max(0.01, min(0.99, u_norm))) ** 0.78) * (1.0 - 0.25 * u_norm)
        # Subtle organic wind clumping & random shorter/bent leaflets (no machine uniformity!).
        llen = max_len * env * rng.uniform(0.76, 1.15)
        bw = blade_w * (0.65 + 0.45 * env) * rng.uniform(0.85, 1.15)
        sweep = math.radians(16.0 + 34.0 * (u_norm ** 1.2) + rng.uniform(-9.0, 9.0))
        dx = math.sin(sweep)
        dy = math.cos(sweep)
        z0 = rng.uniform(-0.02, 0.02)
        # Keep every tip strictly inside X < 3.96 and Y < 1.88 so no clipping ever happens.
        max_x_room = max(0.08, (3.94 - x0) / max(0.15, abs(dx)))
        llen = min(llen, max_x_room, 1.82)
        bend_x = rng.uniform(-0.08, 0.10) * (0.30 if stiff else 1.0) * llen
        pts = [
            Vector((x0, 0.0, z0)),
            Vector((x0 + dx * llen * 0.35 + bend_x * 0.2, dy * llen * 0.35, z0 + 0.015)),
            Vector((x0 + dx * llen * 0.72 + bend_x * 0.6, dy * llen * 0.72, z0 - 0.015)),
            Vector((x0 + dx * llen * 1.00 + bend_x, dy * llen * 1.00, z0 - 0.05)),
        ]
        wvec = Vector((dy, -dx, 0.0)).normalized()
        v0a, v0b = bm.verts.new(pts[0] - wvec * bw * 0.38), bm.verts.new(pts[0] + wvec * bw * 0.38)
        v1a, v1b = bm.verts.new(pts[1] - wvec * bw * 0.54), bm.verts.new(pts[1] + wvec * bw * 0.54)
        v2a, v2b = bm.verts.new(pts[2] - wvec * bw * 0.32), bm.verts.new(pts[2] + wvec * bw * 0.32)
        v3 = bm.verts.new(pts[3])
        for verts, uvs in (
            ((v0a, v0b, v1b, v1a), ((0.0, 0.0), (1.0, 0.0), (1.0, 0.35), (0.0, 0.35))),
            ((v1a, v1b, v2b, v2a), ((0.0, 0.35), (1.0, 0.35), (1.0, 0.72), (0.0, 0.72))),
            ((v2a, v2b, v3), ((0.0, 0.72), (1.0, 0.72), (0.5, 1.0))),
        ):
            f = bm.faces.new(verts)
            f.smooth = True
            for lp, uv in zip(f.loops, uvs):
                lp[uv_layer].uv = uv

    mesh = bpy.data.meshes.new("CurtainBake")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("CurtainBake", mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(make_image_bsdf("BakeLeaf", leaflet_maps))

    cam_d = bpy.data.cameras.new("CurtainCam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 4.0
    cam_o = bpy.data.objects.new("CurtainCam", cam_d)
    scene.collection.objects.link(cam_o)
    # 1024x512 = 2:1 aspect, so X spans [0, 4.0] and Y spans [0, 2.0] (bottom of image Y=0 is rachis!).
    cam_o.location = (2.0, 0.62, 3.0)
    cam_o.rotation_euler = (0.0, 0.0, 0.0)
    # Wait: ortho_scale=4.0 at 2:1 gives X in [0, 4.0], Y in [0.62 - 1.0, 0.62 + 1.0] = [-0.38, 1.62].
    # Put cam_o.location.y = 0.60 and ensure leaflet base is at Y = -0.38? No, cleaner: cam_o.location.y = 0.60 -> set base at Y=0 => V=0.2?
    # Better: set cam_o.location.y = 0.62 -> Wait: let's put cam_o.location.y = 0.62 and max_len=1.22 -> Y in [0, 1.25], cam center Y=0.62, ortho_scale=4.0 => Y spans [-0.38, 1.62].
    # Even cleaner: set cam_o.location.y = 0.60, shift all verts by Y = -0.58? No! At ortho_scale=4.0 and 2:1, visible Y is [cy - 1.0, cy + 1.0].
    # So if cy = 1.0, visible Y is [0.0, 2.0]! Then Y=0 (rachis) is EXACTLY V=0 (bottom edge of PNG).
    cam_o.location = (2.0, 1.0, 3.0)
    scene.camera = cam_o
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    return out_png


