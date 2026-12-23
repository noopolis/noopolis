"""Architectural PBR materials for Berlin Hauptbahnhof: graphite steel, polished hall granite, tinted glass and signage."""
import math
import os
import subprocess
import tempfile
import bpy
import numpy as np
from hbf_graphics import save_and_load_image

DEFAULT_TEX_DIR = os.path.join(tempfile.gettempdir(), "berlin-hbf-tex")
SWIFT_RENDERER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "render_hbf_graphics.swift")


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nx, ny, nz = -dx, -dy, np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    out = np.ones((*height.shape, 4), dtype=np.float32)
    out[:, :, 0] = nx * inv * 0.5 + 0.5
    out[:, :, 1] = ny * inv * 0.5 + 0.5
    out[:, :, 2] = nz * inv * 0.5 + 0.5
    return out


def make_granite_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 512, tiles: int = 4, rough_base: float = 0.24, seed: int = 11, soft_joint: bool = False):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size]
    step = size // tiles
    tx, ty = xx // step, yy // step
    lx, ly = xx % step, yy % step

    slab_v = rng.uniform(0.95, 1.05, size=(tiles, tiles)) if soft_joint else rng.uniform(0.90, 1.10, size=(tiles, tiles))
    slab_w = rng.uniform(-0.008, 0.008, size=(tiles, tiles)) if soft_joint else rng.uniform(-0.014, 0.014, size=(tiles, tiles))
    sv, sw = slab_v[ty % tiles, tx % tiles], slab_w[ty % tiles, tx % tiles]

    grain_hi = rng.normal(0.0, 0.024 if soft_joint else 0.045, size=(size, size))
    grain_md = rng.normal(0.0, 0.018 if soft_joint else 0.032, size=(size // 4, size // 4)).repeat(4, axis=0).repeat(4, axis=1)
    wear = np.sin(xx * (2 * math.pi / size)) * np.cos(yy * (2 * math.pi / size)) * 0.028

    joint = (lx < (1 if soft_joint else 3)) | (ly < (1 if soft_joint else 3))
    chamfer = (lx == 3) | (ly == 3) | (lx == step - 1) | (ly == step - 1)

    diff = np.ones((size, size, 4), dtype=np.float32)
    val = sv + grain_hi + grain_md + wear
    diff[:, :, 0] = base_rgb[0] * val + sw
    diff[:, :, 1] = base_rgb[1] * val
    diff[:, :, 2] = base_rgb[2] * val - sw
    diff[chamfer, :3] *= 0.985 if soft_joint else 0.86
    diff[joint, :3] *= 0.92 if soft_joint else 0.36

    r_field = np.clip(rough_base + grain_md * 1.1 - wear * 1.1 + rng.normal(0.0, 0.02, size=(size, size)), 0.10, 0.62)
    r_field[joint] = 0.78
    r_field[chamfer] = 0.44
    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_field

    h_field = 0.85 + grain_hi * 0.55 + grain_md * 0.35
    h_field[chamfer] = 0.64
    h_field[joint] = 0.12
    return (
        save_and_load_image(name + "_D", diff, out_dir, "sRGB"),
        save_and_load_image(name + "_R", rough, out_dir, "Non-Color"),
        save_and_load_image(name + "_N", height_to_normal(h_field, 1.8), out_dir, "Non-Color"),
    )


def make_tactile_maps(out_dir: str, size: int = 256):
    yy, xx = np.mgrid[0:size, 0:size]
    phase = (xx % (size // 6)) / float(size // 6)
    rib = ((phase > 0.25) & (phase < 0.75)).astype(np.float32)
    joint = (yy % (size // 2)) < 3
    rng = np.random.default_rng(29)
    grit = rng.normal(0.0, 0.025, size=(size, size))

    diff = np.ones((size, size, 4), dtype=np.float32)
    tone = 0.88 + 0.08 * rib + grit
    diff[:, :, 0] = tone * 0.96
    diff[:, :, 1] = tone * 0.97
    diff[:, :, 2] = tone * 0.98
    diff[joint, :3] *= 0.56

    h_field = 0.32 + 0.58 * rib + grit * 0.35
    h_field[joint] = 0.10
    return (
        save_and_load_image("Tactile_D", diff, out_dir, "sRGB"),
        save_and_load_image("Tactile_N", height_to_normal(h_field, 3.0), out_dir, "Non-Color"),
    )


def make_steel_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 256, rough_base: float = 0.28, slatted: bool = False):
    rng = np.random.default_rng(41 if not slatted else 53)
    yy, xx = np.mgrid[0:size, 0:size]
    brush = rng.normal(0.0, 0.028, size=(size, 1)).repeat(size, axis=1) + rng.normal(0.0, 0.015, size=(size, size))

    diff = np.ones((size, size, 4), dtype=np.float32)
    h_field = np.full((size, size), 0.75, dtype=np.float32) + brush * 0.5
    r_field = np.full((size, size), rough_base, dtype=np.float32) + brush * 1.2

    diff[:, :, 0] = base_rgb[0] * (1.0 + brush)
    diff[:, :, 1] = base_rgb[1] * (1.0 + brush)
    diff[:, :, 2] = base_rgb[2] * (1.0 + brush)

    if slatted:
        slat_h = size // 12
        groove = (yy % slat_h) < 2
        v_seam = (xx % (size // 2)) < 2
        diff[groove, :3] *= 0.35
        diff[v_seam, :3] *= 0.62
        h_field[groove] = 0.14
        h_field[v_seam] = 0.34
        r_field[groove] = 0.68
    else:
        seam = ((yy % (size // 2)) < 2) | ((xx % (size // 2)) < 2)
        diff[seam, :3] *= 0.55
        h_field[seam] = 0.24
        for bx in range(16, size, 32):
            for by in (8, size // 2 + 8):
                mask = np.hypot(xx - bx, yy - by) <= 2.6
                diff[mask, :3] *= 0.72
                h_field[mask] = 0.98

    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = np.clip(r_field, 0.14, 0.72)
    return (
        save_and_load_image(name + "_D", diff, out_dir, "sRGB"),
        save_and_load_image(name + "_R", rough, out_dir, "Non-Color"),
        save_and_load_image(name + "_N", height_to_normal(h_field, 2.2), out_dir, "Non-Color"),
    )


def make_concrete_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 256):
    rng = np.random.default_rng(77)
    yy, xx = np.mgrid[0:size, 0:size]
    low = rng.normal(0.0, 0.012, size=(size // 8, size // 8)).repeat(8, axis=0).repeat(8, axis=1)
    fine = rng.normal(0.0, 0.008, size=(size, size))
    seam = ((yy % (size // 2)) < 2) | ((xx % (size // 2)) < 2)

    diff = np.ones((size, size, 4), dtype=np.float32)
    val = 1.0 + low + fine
    diff[:, :, 0] = base_rgb[0] * val
    diff[:, :, 1] = base_rgb[1] * val
    diff[:, :, 2] = base_rgb[2] * val
    diff[seam, :3] *= 0.90

    h_field = 0.78 + low * 0.3 + fine * 0.25
    h_field[seam] = 0.52
    for hx in (size // 4, 3 * size // 4):
        for hy in (size // 4, 3 * size // 4):
            mask = np.hypot(xx - hx, yy - hy) <= 2.5
            diff[mask, :3] *= 0.88
            h_field[mask] = 0.55

    rough = np.ones((size, size, 4), dtype=np.float32)
    r = np.clip(0.56 + low * 0.6 + fine, 0.42, 0.74)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r
    return (
        save_and_load_image(name + "_D", diff, out_dir, "sRGB"),
        save_and_load_image(name + "_R", rough, out_dir, "Non-Color"),
        save_and_load_image(name + "_N", height_to_normal(h_field, 1.0), out_dir, "Non-Color"),
    )


def build_pbr_from_maps(name: str, d_img, r_img, n_img, metallic: float = 0.0, roughness: float = 0.45, normal_strength: float = 0.45) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness

    if d_img:
        td = nt.nodes.new("ShaderNodeTexImage")
        td.image = d_img
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Color"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        nt.links.new(td.outputs["Color"], mix.inputs["A"])
        nt.links.new(vc.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    if r_img:
        tr = nt.nodes.new("ShaderNodeTexImage")
        tr.image = r_img
        nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
    if n_img and normal_strength > 0:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = n_img
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_flat_material(name: str, rgb: tuple[float, float, float], roughness: float = 0.4, metallic: float = 0.0, alpha: float = 1.0, emission: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha >= 0.999 and emission <= 0.0:
        mat["paint"] = (*rgb, roughness, metallic)  # hbf_palette.py joins these into one draw
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Color"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["A"].default_value = (*rgb, 1.0)
        nt.links.new(vc.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def load_graphic_material(name: str, gen_dir: str, stem: str, w: int, h: int, roughness: float = 0.28, emission: float = 0.85, alpha: bool = False) -> bpy.types.Material:
    path = os.path.join(gen_dir, f"{stem}_{w}x{h}.png")
    img = bpy.data.images.load(path, check_existing=False)
    img.name = stem
    img.pack()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    if emission > 0:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
    if alpha:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    return mat


BOOK_COVERS = {
    "blue": (0.02, 0.22, 0.48), "cyan": (0.03, 0.42, 0.55), "yellow": (0.88, 0.58, 0.02), "orange": (0.80, 0.24, 0.03), "red": (0.62, 0.03, 0.05),
    "pink": (0.78, 0.07, 0.34), "purple": (0.17, 0.04, 0.20), "brown": (0.060, 0.034, 0.028), "ink": (0.022, 0.024, 0.032), "lime": (0.32, 0.50, 0.03),
    "teal": (0.02, 0.17, 0.17),
}


def create_material_library(tex_dir: str = DEFAULT_TEX_DIR, max_tex: int = 512) -> dict[str, bpy.types.Material]:
    gen_dir = os.path.join(tex_dir, "gen")
    sz = 512 if max_tex >= 512 else 256
    hi = max_tex >= 512
    cmd = ["swift", SWIFT_RENDERER, gen_dir] + ([] if hi else ["--phone"])
    subprocess.run(cmd, check=True, timeout=30)

    m: dict[str, bpy.types.Material] = {}

    # 1. Neutral dark-grey polished granite in main hall (roughness=0.22) + plain light concrete platform stone
    m["granite_hall"] = build_pbr_from_maps("HbfGraniteHall", *make_granite_maps(gen_dir, "GranH", (0.21, 0.22, 0.24), sz, 2, 0.22, 7, soft_joint=True), 0.0, 0.22, 0.02)
    m["granite_light"] = build_pbr_from_maps("HbfGraniteLight", *make_granite_maps(gen_dir, "GranL", (0.58, 0.57, 0.55), sz, 4, 0.36, 11, soft_joint=True), 0.0, 0.36, 0.10)
    m["granite_dark"] = build_pbr_from_maps("HbfGraniteDark", *make_granite_maps(gen_dir, "GranD", (0.50, 0.49, 0.47), sz, 4, 0.34, 17, soft_joint=True), 0.02, 0.34, 0.10)
    m["granite_cream"] = build_pbr_from_maps("HbfGraniteCream", *make_granite_maps(gen_dir, "GranC", (0.74, 0.72, 0.66), sz, 2, 0.28, 23, soft_joint=True), 0.0, 0.28, 0.14)
    m["plaza_granite"] = build_pbr_from_maps("HbfPlazaGranite", *make_granite_maps(gen_dir, "PlazaG", (0.68, 0.68, 0.67), sz, 4, 0.42, 31), 0.0, 0.42, 0.34)

    # 2. Crisp white ribbed tactile platform guide strip & dark granite coping edge
    td, tn = make_tactile_maps(gen_dir, 256 if hi else 128)
    m["tactile_white"] = build_pbr_from_maps("HbfTactileWhite", td, None, tn, 0.0, 0.42, 0.65)
    m["safety_dark"] = make_flat_material("HbfSafetyDark", (0.30, 0.31, 0.33), 0.44, 0.0)

    # 3. Smooth architectural concrete, painted light-grey columns, and light-grey concrete slab-track bed
    m["concrete_smooth"] = build_pbr_from_maps("HbfConcreteSmooth", *make_concrete_maps(gen_dir, "ConcS", (0.58, 0.58, 0.57), 256), 0.0, 0.54, 0.14)
    m["concrete_column"] = make_flat_material("HbfConcreteColumn", (0.060, 0.067, 0.073), 0.36, 0.08)
    m["escalator_panel"] = make_flat_material("HbfEscalatorPanel", (0.30, 0.31, 0.32), 0.40, 0.10)
    m["well_concrete"] = make_flat_material("HbfWellConcrete", (0.105, 0.100, 0.094), 0.70, 0.0)
    m["slab_track"] = build_pbr_from_maps("HbfSlabTrack", *make_concrete_maps(gen_dir, "SlabT", (0.48, 0.48, 0.47), 256), 0.0, 0.72, 0.16)
    m["slab_track_low"] = make_flat_material("HbfSlabTrackLow", (0.050, 0.047, 0.044), 0.80, 0.0)
    m["sleeper_concrete"] = make_flat_material("HbfSleeperConcrete", (0.44, 0.44, 0.43), 0.74, 0.0)
    m["ballast"] = build_pbr_from_maps("HbfBallast", *make_granite_maps(gen_dir, "BalG", (0.42, 0.41, 0.39), 256, 8, 0.85, 61), 0.0, 0.85, 0.52)

    # 4. Painted architectural grey steel (DB-Eisenglimmer with clear light and shade, NEVER black lines!)
    m["steel_structural"] = make_flat_material("HbfSteelStruct", (0.196, 0.214, 0.235), 0.36, 0.28)
    m["steel_dark"] = make_flat_material("HbfSteelDark", (0.095, 0.107, 0.119), 0.38, 0.22)
    m["steel_light"] = make_flat_material("HbfSteelLight", (0.47, 0.50, 0.53), 0.34, 0.12)  # Sunlit frames outside
    m["tower_panel"] = make_flat_material("HbfTowerPanel", (0.60, 0.66, 0.66), 0.30, 0.0)
    m["steel_strut"] = make_flat_material("HbfSteelStrut", (0.48, 0.49, 0.51), 0.32, 0.32)
    m["steel_rail"] = make_flat_material("HbfSteelRail", (0.28, 0.27, 0.26), 0.24, 0.82)
    m["step_tread"] = make_flat_material("HbfStepTread", (0.32, 0.34, 0.36), 0.36, 0.48)
    m["aluminum_fascia"] = build_pbr_from_maps("HbfAlumFascia", *make_steel_maps(gen_dir, "AlumF", (0.62, 0.63, 0.65), 256, 0.30, True), 0.32, 0.30, 0.26)
    m["ceiling_slat"] = build_pbr_from_maps("HbfCeilingSlat", *make_steel_maps(gen_dir, "CeilS", (0.58, 0.59, 0.61), 256, 0.26, True), 0.30, 0.26, 0.26)
    m["ceiling_dark"] = make_flat_material("HbfCeilingDark", (0.34, 0.34, 0.36), 0.44, 0.10)
    m["ceiling_field"] = make_flat_material("HbfCeilingField", (0.212, 0.212, 0.226), 0.55, 0.05)
    m["ceiling_coffer"] = make_flat_material("HbfCeilingCoffer", (0.198, 0.198, 0.212), 0.55, 0.05)
    m["warm_well_wall"] = build_pbr_from_maps("HbfWarmWellWall", *make_concrete_maps(gen_dir, "WellW", (0.54, 0.50, 0.46), 256), 0.0, 0.54, 0.10)
    m["daylight_glass"] = make_flat_material("HbfDaylightGlass", (0.95, 0.96, 0.99), 0.12, 0.0, emission=1.55)
    m["daylight_frame"] = make_flat_material("HbfDaylightFrame", (0.64, 0.66, 0.68), 0.34, 0.18, emission=0.22)
    m["plant_green"] = make_flat_material("HbfPlantGreen", (0.16, 0.34, 0.15), 0.62, 0.0)
    m["ice_white"] = make_flat_material("HbfIceWhite", (0.88, 0.88, 0.87), 0.20, 0.08)
    for name, rgb in BOOK_COVERS.items():
        m[f"book_{name}"] = make_flat_material("HbfBook" + name.title(), rgb, 0.42, 0.0)
    m["warm_amber_led"] = make_flat_material("HbfWarmAmberLed", (1.0, 0.94, 0.84), 0.18, 0.0, emission=2.6)
    m["stainless"] = make_flat_material("HbfStainless", (0.58, 0.60, 0.62), 0.28, 0.72)
    m["wood_handrail"] = make_flat_material("HbfWoodHandrail", (0.48, 0.30, 0.16), 0.32, 0.0)
    m["taxi_ivory"] = make_flat_material("HbfTaxiIvory", (0.84, 0.77, 0.58), 0.22, 0.12)
    m["taxi_sign"] = make_flat_material("HbfTaxiSign", (0.96, 0.80, 0.14), 0.24, 0.0, emission=0.65)
    m["car_dark"] = make_flat_material("HbfCarDark", (0.14, 0.16, 0.19), 0.20, 0.35)

    # North hall: dark slate steel of columns, frames and net, teal panels between the shop floors, pale office walls
    m["hall_steel"] = make_flat_material("HbfHallSteel", (0.135, 0.150, 0.162), 0.40, 0.30)
    m["spandrel_teal"] = make_flat_material("HbfSpandrelTeal", (0.018, 0.060, 0.066), 0.10, 0.10)
    m["office_wall"] = make_flat_material("HbfOfficeWall", (0.46, 0.54, 0.50), 0.60, 0.0, emission=0.10)

    # 5. Dark teal architectural mirror glass (sky & opposite houses reflection) + bright cyan interior portal glass + neutral vault glass
    m["glass_portal"] = make_flat_material("HbfGlassPortal", (0.03, 0.13, 0.16), 0.025, 0.0, alpha=0.46)
    m["glass_portal_in"] = make_flat_material("HbfGlassPortalIn", (0.48, 0.88, 0.96), 0.03, 0.0, alpha=0.22)
    m["glass_curtain"] = make_flat_material("HbfGlassCurtain", (0.03, 0.12, 0.15), 0.025, 0.0, alpha=0.58)
    m["glass_vault"] = make_flat_material("HbfGlassVault", (0.46, 0.62, 0.64), 0.04, 0.0, alpha=0.24)
    m["glass_clear"] = make_flat_material("HbfGlassClear", (0.82, 0.86, 0.86), 0.03, 0.0, alpha=0.11)
    # Single-layer thin white exterior letters (South FrontSide) + dark mirrored inner copy (North FrontSide only!)
    m["portal_letters"] = make_flat_material("HbfPortalLetters", (0.98, 0.99, 1.0), 0.20, 0.02, emission=0.95)
    m["portal_letters_in"] = make_flat_material("HbfPortalLettersIn", (0.14, 0.22, 0.26), 0.42, 0.15, emission=0.0)

    # 6. Luminous cobalt DB blue, lighting, warm shop glow, ticket machines & wood benches
    m["db_blue"] = make_flat_material("HbfDbBlue", (0.014, 0.016, 0.16), 0.24, 0.10, emission=0.32)
    m["red_accent"] = make_flat_material("HbfRedAccent", (0.76, 0.07, 0.10), 0.30, 0.12)
    m["third_rail"] = make_flat_material("HbfThirdRail", (0.86, 0.68, 0.12), 0.40, 0.08)
    m["rubber_black"] = make_flat_material("HbfRubberBlack", (0.06, 0.07, 0.08), 0.54, 0.0)
    m["tunnel_dark"] = make_flat_material("HbfTunnelDark", (0.015, 0.018, 0.022), 0.94, 0.0)
    m["led_white"] = make_flat_material("HbfLedWhite", (0.97, 0.98, 1.0), 0.16, 0.0, emission=4.2)
    m["warm_shop"] = make_flat_material("HbfWarmShop", (1.0, 0.84, 0.58), 0.28, 0.0, emission=2.4)
    m["warm_shelf"] = make_flat_material("HbfWarmShelf", (0.86, 0.68, 0.46), 0.40, 0.0, emission=0.65)
    m["wood_bench"] = make_flat_material("HbfWoodBench", (0.46, 0.32, 0.20), 0.46, 0.0)
    m["signal_red"] = make_flat_material("HbfSignalRed", (0.98, 0.12, 0.10), 0.2, 0.0, emission=4.5)
    m["luggage_dark"] = make_flat_material("HbfLuggageDark", (0.10, 0.13, 0.18), 0.38, 0.15)

    # 7. Crisp DIN Alternate graphics rendered by Swift CoreGraphics (controlled exposure, never blown out white!)
    m["clock_face"] = load_graphic_material("HbfClockMat", gen_dir, "HbfClockFace", 256 if hi else 128, 256 if hi else 128, 0.20, 0.65)
    m["departure_board"] = load_graphic_material("HbfDepBoardMat", gen_dir, "HbfDepartureBoard", 1024 if hi else 512, 512 if hi else 256, 0.18, 1.15)
    m["sign_sbahn"] = load_graphic_material("HbfSignSBahn", gen_dir, "HbfSignSBahnImg", 512, 128, 0.22, 0.85)
    for key in ("Main13", "Main11", "Low1", "Low3", "Low5", "Low7", "Name"):  # By the lower track number of the platform
        m[f"sign_{key.lower()}"] = load_graphic_material(f"HbfSign{key}", gen_dir, f"HbfSign{key}Img", 512, 128, 0.22, 0.85)
    m["sign_dir"] = load_graphic_material("HbfSignDir", gen_dir, "HbfSignDirImg", 512, 128, 0.22, 0.92)
    m["sign_upper_dir"] = load_graphic_material("HbfSignUpperDir", gen_dir, "HbfSignUpperDirImg", 512, 128, 0.22, 0.85)
    m["sector_a"] = load_graphic_material("HbfSectorA", gen_dir, "HbfSector_A", 128, 128, 0.22, 0.95)
    m["sector_c"] = load_graphic_material("HbfSectorC", gen_dir, "HbfSector_C", 128, 128, 0.22, 0.95)
    m["sector_e"] = load_graphic_material("HbfSectorE", gen_dir, "HbfSector_E", 128, 128, 0.22, 0.95)
    m["h_marker"] = load_graphic_material("HbfHMarkerMat", gen_dir, "HbfHMarker", 128, 256, 0.35, 0.25)
    m["portal_header"] = load_graphic_material("HbfPortalHeaderMat", gen_dir, "HbfPortalHeader", 1024 if hi else 512, 256 if hi else 128, 0.20, 0.95, alpha=True)

    bw, bh = (384, 768) if hi else (192, 384)
    for k in (1, 2, 3):
        m[f"banner_{k}"] = load_graphic_material(f"HbfBanner{k}", gen_dir, f"ImgBanner{k}", bw, bh, 0.32, 0.24)
        m[f"poster_{k}"] = load_graphic_material(f"HbfPoster{k}", gen_dir, f"ImgPoster{k}", 256, 384, 0.22, 0.55)

    m["hall_signs"] = load_graphic_material("HbfHallSign", gen_dir, "HbfHallSigns", 1024 if hi else 512, 1024 if hi else 512, 0.40, 0.45, alpha=True)
    m["shop_interior"] = load_graphic_material("Hbfshop_interior", gen_dir, "HbfShopInteriors", 1024 if hi else 512, 512 if hi else 256, 0.50, 0.95)
    m["info_14"] = load_graphic_material("HbfInfo14", gen_dir, "ImgInfo14", 256, 512, 0.22, 0.72)
    m["info_78"] = load_graphic_material("HbfInfo78", gen_dir, "ImgInfo78", 256, 512, 0.22, 0.72)

    for key in ("shop_apotheke", "shop_bakery", "shop_flowers", "shop_presse", "shop_drogerie", "shop_cafe"):
        m[key] = load_graphic_material("Hbf" + key, gen_dir, "Img_" + key, 512, 256, 0.28, 0.44)
    return m
