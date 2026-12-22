"""Pass 3 realistic architectural PBR materials (stone joints, wear, grooves, steel seams, clear greenish glass)."""
import math
import os
import bpy
import numpy as np
from hbf_graphics import (
    build_clock_image,
    build_departure_board_image,
    build_platform_sign_image,
    build_portal_header_image,
    build_poster_image,
    build_sector_image,
    build_shop_fascia_image,
    save_and_load_image,
)

DEFAULT_TEX_DIR = "/Users/apresmoi/Documents/noopolis-org/.local-evidence/film-60/stations-real/berlin-hbf/textures"


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Converts a tileable 2D height field [0..1] into a tangent-space OpenGL normal map RGBA."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nx, ny, nz = -dx, -dy, np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    out = np.ones((*height.shape, 4), dtype=np.float32)
    out[:, :, 0] = nx * inv * 0.5 + 0.5
    out[:, :, 1] = ny * inv * 0.5 + 0.5
    out[:, :, 2] = nz * inv * 0.5 + 0.5
    return out


def make_granite_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 512, tiles: int = 4, rough_base: float = 0.28, seed: int = 11):
    """Generates realistic Berlin speckled granite slabs with dark hairline joints, slab variation and soft reflection roughness."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size]
    step = size // tiles
    tx, ty = xx // step, yy // step
    lx, ly = xx % step, yy % step

    slab_v = rng.uniform(0.92, 1.08, size=(tiles, tiles))
    slab_w = rng.uniform(-0.015, 0.015, size=(tiles, tiles))
    sv, sw = slab_v[ty % tiles, tx % tiles], slab_w[ty % tiles, tx % tiles]

    grain_hi = rng.normal(0.0, 0.048, size=(size, size))
    grain_md = rng.normal(0.0, 0.032, size=(size // 4, size // 4)).repeat(4, axis=0).repeat(4, axis=1)
    wear = np.sin(xx * (2 * math.pi / size)) * np.cos(yy * (2 * math.pi / size)) * 0.03

    joint = (lx < 3) | (ly < 3)
    chamfer = (lx == 3) | (ly == 3) | (lx == step - 1) | (ly == step - 1)

    diff = np.ones((size, size, 4), dtype=np.float32)
    val = sv + grain_hi + grain_md + wear
    diff[:, :, 0] = base_rgb[0] * val + sw
    diff[:, :, 1] = base_rgb[1] * val
    diff[:, :, 2] = base_rgb[2] * val - sw
    diff[chamfer, :3] *= 0.88
    diff[joint, :3] *= 0.42

    r_field = np.clip(rough_base + grain_md * 1.4 - wear * 1.2 + rng.normal(0.0, 0.025, size=(size, size)), 0.16, 0.58)
    r_field[joint] = 0.78
    r_field[chamfer] = 0.46
    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_field

    h_field = 0.85 + grain_hi * 0.6 + grain_md * 0.4
    h_field[chamfer] = 0.65
    h_field[joint] = 0.12
    return (
        save_and_load_image(name + "_D", diff, out_dir, "sRGB"),
        save_and_load_image(name + "_R", rough, out_dir, "Non-Color"),
        save_and_load_image(name + "_N", height_to_normal(h_field, 1.9), out_dir, "Non-Color"),
    )


def make_tactile_maps(out_dir: str, size: int = 256):
    """Real Berlin platform white tactile guide paving with raised longitudinal ribs and joints."""
    yy, xx = np.mgrid[0:size, 0:size]
    phase = (xx % (size // 6)) / float(size // 6)
    rib = ((phase > 0.25) & (phase < 0.75)).astype(np.float32)
    joint = (yy % (size // 2)) < 3
    rng = np.random.default_rng(29)
    grit = rng.normal(0.0, 0.025, size=(size, size))

    diff = np.ones((size, size, 4), dtype=np.float32)
    tone = 0.88 + 0.07 * rib + grit
    diff[:, :, 0] = tone * 0.96
    diff[:, :, 1] = tone * 0.94
    diff[:, :, 2] = tone * 0.89
    diff[joint, :3] *= 0.52

    h_field = 0.35 + 0.55 * rib + grit * 0.4
    h_field[joint] = 0.10
    return (
        save_and_load_image("Tactile_D", diff, out_dir, "sRGB"),
        save_and_load_image("Tactile_N", height_to_normal(h_field, 3.0), out_dir, "Non-Color"),
    )


def make_steel_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 256, rough_base: float = 0.30, slatted: bool = False):
    """Architectural brushed Berlin steel / grooved aluminum with panel seams, bolts and zero rust."""
    rng = np.random.default_rng(41 if not slatted else 53)
    yy, xx = np.mgrid[0:size, 0:size]
    brush = rng.normal(0.0, 0.028, size=(size, 1)).repeat(size, axis=1) + rng.normal(0.0, 0.015, size=(size, size))

    diff = np.ones((size, size, 4), dtype=np.float32)
    h_field = np.full((size, size), 0.75, dtype=np.float32) + brush * 0.5
    r_field = np.full((size, size), rough_base, dtype=np.float32) + brush * 1.4

    diff[:, :, 0] = base_rgb[0] * (1.0 + brush)
    diff[:, :, 1] = base_rgb[1] * (1.0 + brush)
    diff[:, :, 2] = base_rgb[2] * (1.0 + brush)

    if slatted:
        slat_h = size // 12
        groove = (yy % slat_h) < 2
        v_seam = (xx % (size // 2)) < 2
        diff[groove, :3] *= 0.40
        diff[v_seam, :3] *= 0.66
        h_field[groove] = 0.15
        h_field[v_seam] = 0.35
        r_field[groove] = 0.65
    else:
        seam = ((yy % (size // 2)) < 2) | ((xx % (size // 2)) < 2)
        diff[seam, :3] *= 0.60
        h_field[seam] = 0.25
        for bx in range(16, size, 32):
            for by in (8, size // 2 + 8):
                mask = np.hypot(xx - bx, yy - by) <= 2.6
                diff[mask, :3] *= 0.76
                h_field[mask] = 0.98

    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = np.clip(r_field, 0.14, 0.72)
    return (
        save_and_load_image(name + "_D", diff, out_dir, "sRGB"),
        save_and_load_image(name + "_R", rough, out_dir, "Non-Color"),
        save_and_load_image(name + "_N", height_to_normal(h_field, 2.2), out_dir, "Non-Color"),
    )


def make_concrete_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], size: int = 256):
    """Architectural cast Berlin concrete with board seams, subtle tie-rod holes (Schalungsloecher) and wear."""
    rng = np.random.default_rng(77)
    yy, xx = np.mgrid[0:size, 0:size]
    low = rng.normal(0.0, 0.045, size=(size // 8, size // 8)).repeat(8, axis=0).repeat(8, axis=1)
    fine = rng.normal(0.0, 0.032, size=(size, size))
    seam = ((yy % (size // 2)) < 2) | ((xx % (size // 2)) < 2)

    diff = np.ones((size, size, 4), dtype=np.float32)
    val = 1.0 + low + fine
    diff[:, :, 0] = base_rgb[0] * val
    diff[:, :, 1] = base_rgb[1] * val
    diff[:, :, 2] = base_rgb[2] * val
    diff[seam, :3] *= 0.70

    h_field = 0.75 + low * 0.5 + fine * 0.4
    h_field[seam] = 0.28
    for hx in (size // 4, 3 * size // 4):
        for hy in (size // 4, 3 * size // 4):
            mask = np.hypot(xx - hx, yy - hy) <= 3.5
            diff[mask, :3] *= 0.56
            h_field[mask] = 0.12

    rough = np.ones((size, size, 4), dtype=np.float32)
    r = np.clip(0.56 + low * 1.4 + fine, 0.36, 0.80)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r
    return (
        save_and_load_image(name + "_D", diff, out_dir, "sRGB"),
        save_and_load_image(name + "_R", rough, out_dir, "Non-Color"),
        save_and_load_image(name + "_N", height_to_normal(h_field, 1.8), out_dir, "Non-Color"),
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
        nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])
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
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def make_graphic_material(name: str, img: bpy.types.Image, roughness: float = 0.30, emission: float = 0.65, alpha: bool = False) -> bpy.types.Material:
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


def create_material_library(tex_dir: str = DEFAULT_TEX_DIR, max_tex: int = 512) -> dict[str, bpy.types.Material]:
    gen_dir = os.path.join(tex_dir, "gen")
    sz = 512 if max_tex >= 512 else 256
    hi = max_tex >= 512
    m: dict[str, bpy.types.Material] = {}

    # 1. Real Berlin speckled granite slabs with dark hairline joints & soft specular floor reflections
    m["granite_light"] = build_pbr_from_maps("HbfGraniteLight", *make_granite_maps(gen_dir, "GranL", (0.72, 0.70, 0.66), sz, 4, 0.28, 11), 0.0, 0.28, 0.42)
    m["granite_dark"] = build_pbr_from_maps("HbfGraniteDark", *make_granite_maps(gen_dir, "GranD", (0.32, 0.31, 0.29), sz, 4, 0.30, 17), 0.0, 0.30, 0.42)
    m["granite_cream"] = build_pbr_from_maps("HbfGraniteCream", *make_granite_maps(gen_dir, "GranC", (0.84, 0.79, 0.69), sz, 4, 0.28, 23), 0.0, 0.28, 0.38)
    m["plaza_granite"] = build_pbr_from_maps("HbfPlazaGranite", *make_granite_maps(gen_dir, "PlazaG", (0.74, 0.72, 0.68), sz, 4, 0.42, 31), 0.0, 0.42, 0.45)

    # 2. Ribbed tactile platform guide strip & scuffed dark safety strip
    td, tn = make_tactile_maps(gen_dir, 256 if hi else 128)
    m["tactile_white"] = build_pbr_from_maps("HbfTactileWhite", td, None, tn, 0.0, 0.50, 0.75)
    m["safety_dark"] = make_flat_material("HbfSafetyDark", (0.16, 0.18, 0.20), 0.46, 0.0)

    # 3. Architectural cast Berlin concrete (with form seams & tie holes) + ballastless slab track & crushed ballast
    m["concrete_smooth"] = build_pbr_from_maps("HbfConcreteSmooth", *make_concrete_maps(gen_dir, "ConcS", (0.70, 0.68, 0.65), 256), 0.0, 0.56, 0.42)
    m["concrete_column"] = build_pbr_from_maps("HbfConcreteColumn", *make_concrete_maps(gen_dir, "ConcC", (0.48, 0.50, 0.52), 256), 0.0, 0.46, 0.35)
    m["slab_track"] = build_pbr_from_maps("HbfSlabTrack", *make_concrete_maps(gen_dir, "SlabT", (0.34, 0.33, 0.31), 256), 0.0, 0.76, 0.55)
    m["ballast"] = build_pbr_from_maps("HbfBallast", *make_granite_maps(gen_dir, "BalG", (0.28, 0.26, 0.24), 256, 8, 0.88, 61), 0.0, 0.88, 0.85)

    # 4. Cool architectural steel with bolted joints & grooved brushed silver aluminum (ZERO rusty brown!)
    m["steel_structural"] = build_pbr_from_maps("HbfSteelStruct", *make_steel_maps(gen_dir, "SteelS", (0.64, 0.68, 0.71), 256, 0.30, False), 0.62, 0.30, 0.35)
    m["steel_dark"] = build_pbr_from_maps("HbfSteelDark", *make_steel_maps(gen_dir, "SteelD", (0.19, 0.22, 0.25), 256, 0.32, False), 0.68, 0.32, 0.30)
    m["steel_strut"] = make_flat_material("HbfSteelStrut", (0.68, 0.71, 0.74), 0.30, 0.35)
    m["steel_rail"] = make_flat_material("HbfSteelRail", (0.78, 0.81, 0.84), 0.20, 0.92)
    m["aluminum_fascia"] = build_pbr_from_maps("HbfAlumFascia", *make_steel_maps(gen_dir, "AlumF", (0.74, 0.77, 0.80), 256, 0.30, True), 0.48, 0.30, 0.45)
    m["ceiling_slat"] = build_pbr_from_maps("HbfCeilingSlat", *make_steel_maps(gen_dir, "CeilS", (0.72, 0.75, 0.78), 256, 0.26, True), 0.44, 0.26, 0.40)
    m["stainless"] = make_flat_material("HbfStainless", (0.85, 0.88, 0.90), 0.16, 0.94)

    # 5. Architectural float glass: nearly clear, subtle green tint, crisp reflections (NO milky baby blue!)
    m["glass_vault"] = make_flat_material("HbfGlassVault", (0.72, 0.84, 0.79), 0.035, 0.08, alpha=0.14)
    m["glass_clear"] = make_flat_material("HbfGlassClear", (0.74, 0.85, 0.80), 0.03, 0.06, alpha=0.13)
    m["glass_curtain"] = make_flat_material("HbfGlassCurtain", (0.22, 0.34, 0.33), 0.04, 0.22, alpha=0.42)

    # 6. Accents, lighting, warm shop glow, ticket machines & wood benches
    m["db_blue"] = make_flat_material("HbfDbBlue", (0.045, 0.10, 0.28), 0.28, 0.14)
    m["red_accent"] = make_flat_material("HbfRedAccent", (0.78, 0.07, 0.10), 0.30, 0.12)
    m["third_rail"] = make_flat_material("HbfThirdRail", (0.90, 0.72, 0.14), 0.40, 0.08)
    m["rubber_black"] = make_flat_material("HbfRubberBlack", (0.07, 0.08, 0.10), 0.62, 0.0)
    m["tunnel_dark"] = make_flat_material("HbfTunnelDark", (0.025, 0.03, 0.038), 0.90, 0.0)
    m["led_white"] = make_flat_material("HbfLedWhite", (0.97, 0.98, 1.0), 0.18, 0.0, emission=4.6)
    m["warm_shop"] = make_flat_material("HbfWarmShop", (0.98, 0.82, 0.52), 0.35, 0.0, emission=2.4)
    m["warm_shelf"] = make_flat_material("HbfWarmShelf", (0.86, 0.68, 0.42), 0.45, 0.0, emission=0.45)
    m["wood_bench"] = make_flat_material("HbfWoodBench", (0.56, 0.40, 0.26), 0.46, 0.0)
    m["signal_red"] = make_flat_material("HbfSignalRed", (0.95, 0.12, 0.10), 0.2, 0.0, emission=5.0)

    # 7. Crisp station graphics, clocks, departure board, posters & invented shop fascias
    m["clock_face"] = make_graphic_material("HbfClockMat", build_clock_image(gen_dir, 256 if hi else 128), 0.22, 0.75)
    m["departure_board"] = make_graphic_material("HbfDepBoardMat", build_departure_board_image(gen_dir, 1024 if hi else 512, 512 if hi else 256), 0.20, 1.25)
    m["sign_sbahn"] = make_graphic_material("HbfSignSBahn", build_platform_sign_image(gen_dir, "HbfSignSBahnImg", "15", "16", "S-BAHN", True), 0.26, 0.80)
    m["sign_main"] = make_graphic_material("HbfSignMain", build_platform_sign_image(gen_dir, "HbfSignMainImg", "11", "14", "FERNBAHN", False), 0.26, 0.80)
    m["sign_tief"] = make_graphic_material("HbfSignTief", build_platform_sign_image(gen_dir, "HbfSignTiefImg", "3", "4", "ICE  RE", False), 0.26, 0.85)
    m["sign_dir"] = make_graphic_material("HbfSignDir", build_platform_sign_image(gen_dir, "HbfSignDirImg", "1-8", "15", "GLEISE", False), 0.26, 0.80)
    m["sector_e"] = make_graphic_material("HbfSectorE", build_sector_image(gen_dir, "E"), 0.26, 0.80)
    m["sector_c"] = make_graphic_material("HbfSectorC", build_sector_image(gen_dir, "C"), 0.26, 0.80)
    m["portal_header"] = make_graphic_material("HbfPortalHeaderMat", build_portal_header_image(gen_dir, 1024 if hi else 512, 192 if hi else 96), 0.22, 1.15, alpha=True)

    m["poster_1"] = make_graphic_material("HbfPoster1", build_poster_image(gen_dir, "ImgPoster1", (0.10, 0.24, 0.42), (0.86, 0.48, 0.16), "BERLIN", "KONZERT"), 0.22, 1.05)
    m["poster_2"] = make_graphic_material("HbfPoster2", build_poster_image(gen_dir, "ImgPoster2", (0.14, 0.34, 0.26), (0.88, 0.76, 0.22), "MUSEUM", "MITTE"), 0.22, 1.05)
    m["poster_3"] = make_graphic_material("HbfPoster3", build_poster_image(gen_dir, "ImgPoster3", (0.48, 0.14, 0.18), (0.18, 0.44, 0.66), "SPREE", "KULTUR"), 0.22, 1.05)

    for key, label, col in [
        ("shop_bakery", "BAECKEREI", (0.86, 0.56, 0.16)),
        ("shop_cafe", "KAFFEEHAUS", (0.74, 0.28, 0.16)),
        ("shop_books", "BUCHHANDLUNG", (0.14, 0.30, 0.54)),
        ("shop_travel", "REISEBEDARF", (0.12, 0.46, 0.48)),
        ("shop_flowers", "BLUMEN", (0.16, 0.54, 0.26)),
        ("shop_bistro", "BISTRO", (0.78, 0.22, 0.22)),
    ]:
        m[key] = make_graphic_material("Hbf" + key, build_shop_fascia_image(gen_dir, "Img_" + key, label, col), 0.26, 0.75)
    return m
