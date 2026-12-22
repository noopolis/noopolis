"""Shared procedural PBR texture generators and Cycles Metal GPU dual-GI lightmap baker for Part 4 stations."""
import math
import os
import bpy
import numpy as np
from mathutils import Vector

_SKIP_LM_TOKENS = (
    "glass", "led", "bulb", "lamp_glow", "tube_glow", "poster", "sign",
    "__lm", "__hbflm", "daylightglass", "yellowgable", "headlight",
)


def height_to_normal(h: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Converts a 2D [0..1] heightfield into a tangent-space normal map RGBA float32 array."""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx, ny, nz = -gx, -gy, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.ones((h.shape[0], h.shape[1], 4), dtype=np.float32)
    out[:, :, 0] = nx * inv * 0.5 + 0.5
    out[:, :, 1] = ny * inv * 0.5 + 0.5
    out[:, :, 2] = nz * inv * 0.5 + 0.5
    return out


def save_image(name: str, rgba: np.ndarray, out_dir: str, colorspace: str = "sRGB") -> bpy.types.Image:
    """Saves an RGBA float32 [0..1] numpy array as PNG and loads it as a Blender image."""
    os.makedirs(out_dir, exist_ok=True)
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    flat = np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel()
    img.pixels.foreach_set(flat)
    img.filepath_raw = os.path.join(out_dir, f"{name}.png")
    img.file_format = "PNG"
    img.save()
    loaded = bpy.data.images.load(img.filepath_raw, check_existing=True)
    try:
        loaded.colorspace_settings.name = colorspace
    except Exception:
        pass
    loaded.pack()
    return loaded


def _fbm(size: int, seed: int, octaves: tuple[tuple[int, float], ...]) -> np.ndarray:
    """Tileable multi-octave value noise via upsampled random grids."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    yy, xx = np.mgrid[0:size, 0:size]
    for grid, weight in octaves:
        g = rng.normal(0.0, 1.0, size=(grid, grid)).astype(np.float32)
        fx = (xx * grid) / float(size)
        fy = (yy * grid) / float(size)
        x0 = np.floor(fx).astype(np.int32) % grid
        y0 = np.floor(fy).astype(np.int32) % grid
        x1 = (x0 + 1) % grid
        y1 = (y0 + 1) % grid
        tx = fx - np.floor(fx)
        ty = fy - np.floor(fy)
        tx = tx * tx * (3.0 - 2.0 * tx)
        ty = ty * ty * (3.0 - 2.0 * ty)
        v0 = g[y0, x0] * (1.0 - tx) + g[y0, x1] * tx
        v1 = g[y1, x0] * (1.0 - tx) + g[y1, x1] * tx
        acc += (v0 * (1.0 - ty) + v1 * ty) * weight
    return acc


def make_pbr_material(
    name: str,
    diff_img: bpy.types.Image | None = None,
    rough_img: bpy.types.Image | None = None,
    norm_img: bpy.types.Image | None = None,
    base_color: tuple[float, float, float] = (0.5, 0.5, 0.5),
    metallic: float = 0.0,
    roughness: float = 0.65,
    normal_strength: float = 1.0,
    emission_color: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    """Creates a clean Principled BSDF material compatible with glTF 2.0 export."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 0.999:
        mat.blend_method = "BLEND"
    if emission_color and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if diff_img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = diff_img
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    if rough_img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = rough_img
        nt.links.new(t.outputs["Color"], bsdf.inputs["Roughness"])
    if norm_img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = norm_img
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_asphalt_maps(out_dir: str, name: str = "Asphalt", size: int = 512):
    """Worn dark station asphalt with large patches, stains, joints, aggregate grit and gloss lanes."""
    yy, xx = np.mgrid[0:size, 0:size]
    patches = _fbm(size, 11, ((4, 0.42), (8, 0.28), (16, 0.18), (32, 0.10)))
    stains = _fbm(size, 23, ((6, 0.55), (12, 0.35)))
    rng = np.random.default_rng(37)
    grit = rng.normal(0.0, 0.075, size=(size, size)).astype(np.float32)
    pebbles = (rng.random((size, size)) > 0.94).astype(np.float32) * 0.14

    # Longitudinal worn foot-traffic sheen band + subtle transverse tar expansion joints
    wear_lane = np.exp(-((xx / float(size) - 0.48) / 0.28) ** 2) * 0.14
    joint = ((yy % (size // 2)) < 2) | ((np.abs(xx - size // 2 + (patches * 10).astype(np.int32)) < 2) & (stains > 0.25))

    base = 0.40 + patches * 0.13 + wear_lane * 1.05 + grit * 0.55 + pebbles - np.maximum(0.0, stains - 0.12) * 0.14
    base = np.clip(base, 0.12, 0.68)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = base * 1.01
    diff[:, :, 1] = base * 1.00
    diff[:, :, 2] = base * 0.97
    diff[joint, :3] *= 0.38

    # Worn glossy lanes reflect overhead skylight -> realistic high p90; rough dusty corners -> low p10
    r_val = np.clip(0.54 - wear_lane * 1.9 - patches * 0.18 + grit * 0.65, 0.18, 0.86)
    r_val[joint] = 0.85
    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val

    h_field = np.clip(0.5 + grit * 1.6 + pebbles * 1.2 + patches * 0.2, 0.0, 1.0)
    h_field[joint] = 0.08
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 2.8), out_dir, "Non-Color"),
    )


def make_ballast_maps(out_dir: str, name: str = "Ballast", size: int = 512):
    """High-contrast crushed granite ballast stones with deep shadow crevices and pale stone facets."""
    rng = np.random.default_rng(71)
    # Multi-scale cellular Voronoi stone tessellation for crisp individual ballast rocks
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    n_cells = 110
    pts_x = rng.uniform(0, size, n_cells)
    pts_y = rng.uniform(0, size, n_cells)
    stone_col = rng.uniform(0.28, 0.90, n_cells).astype(np.float32)
    stone_warm = rng.uniform(-0.02, 0.03, n_cells).astype(np.float32)

    d1 = np.full((size, size), 1e9, dtype=np.float32)
    d2 = np.full((size, size), 1e9, dtype=np.float32)
    cid = np.zeros((size, size), dtype=np.int32)
    for i in range(n_cells):
        dx = np.abs(xx - pts_x[i])
        dx = np.minimum(dx, size - dx)
        dy = np.abs(yy - pts_y[i])
        dy = np.minimum(dy, size - dy)
        dist = np.sqrt(dx * dx + dy * dy)
        closer = dist < d1
        d2 = np.where(closer, d1, np.minimum(d2, dist))
        d1 = np.where(closer, dist, d1)
        cid = np.where(closer, i, cid)

    edge = np.clip((d2 - d1) / 6.4, 0.0, 1.0)
    crevice = edge ** 0.88
    oil = np.clip(0.70 + 0.30 * _fbm(size, 79, ((4, 0.6), (8, 0.4))), 0.28, 1.25)
    grit = rng.normal(0.0, 0.055, size=(size, size)).astype(np.float32)

    val = np.clip((stone_col[cid] * crevice * oil + grit), 0.01, 0.92)
    warm = stone_warm[cid]
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = np.clip(val * 1.02 + warm, 0.01, 0.92)
    diff[:, :, 1] = np.clip(val * 1.00, 0.01, 0.90)
    diff[:, :, 2] = np.clip(val * 0.96 - warm, 0.01, 0.86)

    rough = np.ones((size, size, 4), dtype=np.float32)
    r_val = np.clip(0.86 - val * 0.35, 0.48, 0.96)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val

    h_field = np.clip(crevice * 0.85 + grit * 0.8, 0.0, 1.0)
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 4.8), out_dir, "Non-Color"),
    )


def make_metro_tile_maps(out_dir: str, name: str = "MetroTile", size: int = 512):
    """Glossy white bevelled Parisian metro tiles (7.5x15cm brick bond) with dark grout and subtle grime."""
    yy, xx = np.mgrid[0:size, 0:size]
    rows, cols = 16, 8
    rh, cw = size // rows, size // cols
    row = yy // rh
    x_shift = (xx + (row % 2) * (cw // 2)) % size
    lx = x_shift % cw
    ly = yy % rh
    grout = (lx < 2) | (ly < 2)
    bevel = ((lx >= 2) & (lx < 5)) | ((lx >= cw - 3)) | ((ly >= 2) & (ly < 4)) | ((ly >= rh - 2))

    grime = _fbm(size, 43, ((4, 0.5), (8, 0.35), (16, 0.15))) * 0.06
    rng = np.random.default_rng(47)
    tile_v = rng.uniform(0.94, 1.03, size=(rows, cols))
    tv = tile_v[row % rows, (x_shift // cw) % cols]

    val = np.clip(0.58 * tv + grime * 1.5, 0.26, 0.80)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.00
    diff[:, :, 1] = val * 1.00
    diff[:, :, 2] = val * 0.99
    diff[bevel, :3] *= 0.80
    diff[grout, :3] *= 0.26

    r_val = np.full((size, size), 0.18, dtype=np.float32) + np.abs(grime) * 1.4
    r_val[bevel] = 0.24
    r_val[grout] = 0.85
    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = np.clip(r_val, 0.12, 0.92)

    h_field = np.full((size, size), 0.92, dtype=np.float32)
    h_field[bevel] = 0.58
    h_field[grout] = 0.08
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 2.8), out_dir, "Non-Color"),
    )


def make_wood_plank_maps(out_dir: str, name: str = "WoodEaves", size: int = 512):
    """Warm grey-white painted timber eaves planks with recessed seams, subtle grain and warm weathering."""
    yy, xx = np.mgrid[0:size, 0:size]
    planks = 12
    pw = size // planks
    pidx = yy // pw
    ly = yy % pw
    seam = (ly < 3) | (ly >= pw - 1)
    rng = np.random.default_rng(61)
    plank_v = rng.uniform(0.90, 1.06, size=(planks,))[pidx % planks]
    grain = _fbm(size, 67, ((4, 0.45), (16, 0.35), (64, 0.20))) * 0.06
    streak = rng.normal(0.0, 0.025, size=(size, size // 8)).repeat(8, axis=1)

    val = np.clip(0.84 * plank_v + grain + streak, 0.48, 0.94)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.01
    diff[:, :, 1] = val * 1.00
    diff[:, :, 2] = val * 0.96
    diff[seam, :3] *= 0.40

    rough = np.ones((size, size, 4), dtype=np.float32)
    r_val = np.clip(0.72 + grain * 0.8, 0.52, 0.92)
    r_val[seam] = 0.92
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val

    h_field = np.clip(0.84 + grain * 0.6, 0.3, 1.0)
    h_field[seam] = 0.12
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 2.4), out_dir, "Non-Color"),
    )


def make_tactile_stud_maps(out_dir: str, name: str = "TactileStuds", size: int = 256):
    """Warm cream Parisian podotactile dot-stud band with dome studs and tile seams."""
    yy, xx = np.mgrid[0:size, 0:size]
    cell = size // 8
    cx = (xx % cell) - cell * 0.5
    cy = (yy % cell) - cell * 0.5
    dist = np.sqrt(cx * cx + cy * cy) / (cell * 0.34)
    stud = np.clip(1.0 - dist * dist, 0.0, 1.0)
    seam = (yy < 3) | (xx < 2)
    wear = _fbm(size, 83, ((4, 0.5), (16, 0.5))) * 0.06

    val = np.clip(0.60 + 0.16 * stud + wear * 1.5, 0.36, 0.82)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.01
    diff[:, :, 1] = val * 0.98
    diff[:, :, 2] = val * 0.88
    diff[seam, :3] *= 0.42

    h_field = np.clip(0.28 + 0.68 * stud + wear * 0.4, 0.0, 1.0)
    h_field[seam] = 0.05
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 3.6), out_dir, "Non-Color"),
    )


def make_limestone_maps(out_dir: str, name: str = "Limestone", size: int = 256):
    """Pale warm platform edge limestone coping with joints, scuffs and mineral grain."""
    yy, xx = np.mgrid[0:size, 0:size]
    noise = _fbm(size, 97, ((4, 0.45), (16, 0.35), (64, 0.20))) * 0.07
    joint = (yy % (size // 2)) < 3
    val = np.clip(0.86 + noise, 0.56, 0.98)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.01
    diff[:, :, 1] = val * 0.99
    diff[:, :, 2] = val * 0.94
    diff[joint, :3] *= 0.45

    h_field = np.clip(0.80 + noise * 1.4, 0.2, 1.0)
    h_field[joint] = 0.10
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 2.2), out_dir, "Non-Color"),
    )


def make_steel_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 256, rough_base: float = 0.42):
    """Weathered painted iron/steel with rivet heads, panel seams and dust variation."""
    yy, xx = np.mgrid[0:size, 0:size]
    wear = _fbm(size, 107, ((4, 0.5), (16, 0.3), (32, 0.2))) * 0.09
    seam = ((yy % (size // 2)) < 2) | ((xx % (size // 2)) < 2)
    diff = np.ones((size, size, 4), dtype=np.float32)
    for c in range(3):
        diff[:, :, c] = np.clip(base_rgb[c] * (1.0 + wear), 0.04, 0.85)
    diff[seam, :3] *= 0.55

    h_field = np.clip(0.68 + wear * 0.8, 0.2, 0.95)
    h_field[seam] = 0.18
    for bx in range(16, size, 32):
        for by in (10, size // 2 + 10):
            m = np.hypot(xx - bx, yy - by) <= 2.8
            diff[m, :3] *= 0.78
            h_field[m] = 0.98

    rough = np.ones((size, size, 4), dtype=np.float32)
    r_val = np.clip(rough_base + wear * 0.8, 0.22, 0.82)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 2.4), out_dir, "Non-Color"),
    )


def make_timber_sleeper_maps(out_dir: str, name: str = "TimberSleeper", size: int = 256):
    """Dark creosote-oiled timber railway sleepers with wood fibres and cracks."""
    yy, xx = np.mgrid[0:size, 0:size]
    grain = _fbm(size, 131, ((4, 0.5), (32, 0.35), (64, 0.15)))
    fibres = np.sin(yy * 0.45 + grain * 4.0) * 0.05
    val = np.clip(0.28 + grain * 0.08 + fibres, 0.08, 0.48)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.12
    diff[:, :, 1] = val * 0.95
    diff[:, :, 2] = val * 0.82
    h_field = np.clip(0.5 + fibres * 3.0 + grain * 0.5, 0.0, 1.0)
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 3.0), out_dir, "Non-Color"),
    )


def _is_lm_target(obj: bpy.types.Object) -> bool:
    if obj.type != "MESH" or not obj.data.polygons:
        return False
    mat = obj.data.materials[0] if obj.data.materials else None
    if mat is None:
        return False
    low = mat.name.lower()
    return not any(tok in low for tok in _SKIP_LM_TOKENS)


def _add_carrier_quad(col: bpy.types.Collection, name: str, img: bpy.types.Image) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(0, 0, -50), (0.01, 0, -50), (0.01, 0.01, -50), (0, 0.01, -50)], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for lp, co in zip(mesh.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[lp.index].uv = co
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def _set_neutral_warm_sky(strength: float, tint: tuple[float, float, float] = (1.0, 0.96, 0.90)) -> None:
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("StationBakeWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if strength <= 0.001:
        bg.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs["Strength"].default_value = 0.0
    else:
        bg.inputs["Color"].default_value = (*tint, 1.0)
        bg.inputs["Strength"].default_value = strength


def bake_station_dual_lightmaps(
    col: bpy.types.Collection,
    glass_mats: list[bpy.types.Material],
    lamp_specs: list[dict],
    out_dir: str,
    prefix: str,
    res: int = 1024,
    sky_strength: float = 1.25,
    sky_tint: tuple[float, float, float] = (1.0, 0.96, 0.90),
    samples: int = 40,
) -> tuple[bpy.types.Image, bpy.types.Image]:
    """Bakes Cycles Metal GPU dual GI lightmaps (neutral-warm sky bounce + lamp bounce) onto UVMap_Light (TEXCOORD_1)."""
    os.makedirs(out_dir, exist_ok=True)
    targets = [o for o in col.objects if _is_lm_target(o)]
    if not targets:
        raise RuntimeError(f"No lightmap targets in {col.name}")

    bpy.ops.object.select_all(action="DESELECT")
    for o in targets:
        mesh = o.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        lm_uv = mesh.uv_layers.get("UVMap_Light") or mesh.uv_layers.new(name="UVMap_Light")
        mesh.uv_layers.active = lm_uv
        mesh.uv_layers.active_index = 1
        o.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.0025, area_weight=1.0, correct_aspect=True)
    bpy.ops.object.mode_set(mode="OBJECT")

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    used_gpu = False
    for d in prefs.devices:
        d.use = (d.type == "METAL")
        if d.use:
            used_gpu = True
    scene.cycles.device = "GPU" if used_gpu else "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 6
    scene.cycles.glossy_bounces = 2
    scene.cycles.transparent_max_bounces = 8
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False
    scene.render.bake.margin = 6
    scene.render.bake.margin_type = "EXTEND"

    # Let physical sky light stream cleanly through skylight/gable glass during GI bake
    saved_alpha = []
    for gm in glass_mats:
        if gm and gm.use_nodes:
            bsdf = next((n for n in gm.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf:
                saved_alpha.append((bsdf, float(bsdf.inputs["Alpha"].default_value), float(bsdf.inputs["Emission Strength"].default_value)))
                bsdf.inputs["Alpha"].default_value = 0.05
                bsdf.inputs["Emission Strength"].default_value = 0.0

    lamp_col = bpy.data.collections.new("TmpBakeLamps")
    scene.collection.children.link(lamp_col)
    for idx, spec in enumerate(lamp_specs):
        ltype = spec.get("type", "AREA")
        ld = bpy.data.lights.new(f"BakeLamp_{idx}", type=ltype)
        ld.energy = float(spec["energy"])
        ld.color = tuple(spec["color"])
        if ltype == "AREA":
            ld.shape = "RECTANGLE"
            ld.size = float(spec.get("sx", 1.0))
            ld.size_y = float(spec.get("sy", 1.0))
        elif ltype == "POINT":
            ld.shadow_soft_size = float(spec.get("radius", 0.25))
        lo = bpy.data.objects.new(f"BakeLamp_{idx}", ld)
        lo.location = Vector(spec["pos"])
        lo.rotation_euler = tuple(spec.get("rot", (0.0, 0.0, 0.0)))
        lamp_col.objects.link(lo)

    def _run_pass(img_name: str, sky_val: float, lamps_on: bool) -> bpy.types.Image:
        img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=False)
        try:
            img.colorspace_settings.name = "sRGB"
        except Exception:
            pass
        _set_neutral_warm_sky(sky_val, sky_tint)
        lamp_col.hide_render = not lamps_on

        tmp_nodes = []
        seen = set()
        for o in targets:
            for mat in o.data.materials:
                if mat and mat.use_nodes and mat not in seen:
                    seen.add(mat)
                    nt = mat.node_tree
                    node = nt.nodes.new("ShaderNodeTexImage")
                    node.image = img
                    nt.nodes.active = node
                    tmp_nodes.append((nt, node))

        bpy.ops.object.select_all(action="DESELECT")
        for o in targets:
            o.data.uv_layers.active_index = 1
            o.select_set(True)
        bpy.context.view_layer.objects.active = targets[0]
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=6)

        for nt, node in tmp_nodes:
            nt.nodes.remove(node)
        img.filepath_raw = os.path.join(out_dir, f"{img_name}.png")
        img.file_format = "PNG"
        img.save()
        loaded = bpy.data.images.load(img.filepath_raw, check_existing=True)
        try:
            loaded.colorspace_settings.name = "sRGB"
        except Exception:
            pass
        loaded.pack()
        return loaded

    img_sky = _run_pass(f"{prefix}_LmSky", sky_strength, lamps_on=False)
    img_lamp = _run_pass(f"{prefix}_LmLamp", 0.0, lamps_on=True)

    for bsdf, a, em in saved_alpha:
        bsdf.inputs["Alpha"].default_value = a
        bsdf.inputs["Emission Strength"].default_value = em
    for o in targets:
        o.data.uv_layers.active_index = 0
    for lo in list(lamp_col.objects):
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.collections.remove(lamp_col)

    _add_carrier_quad(col, "__LmSky", img_sky)
    _add_carrier_quad(col, "__LmLamp", img_lamp)
    return img_sky, img_lamp
