from __future__ import annotations

import math
import os
import sys
from collections.abc import Callable

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import make_cloth_color, make_emissive, make_metal, make_scanned_material
from classical_parts import TAU, _box_bm, _lathe_bm, _link
from g20_logo import add_g20_sign
from plenary_real_size import HALL_SCALE, behind_riser, build_press_riser, hall_point, lights_to_real_size, to_real_size

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
PTEX_DIR = os.path.join(SOURCE_DIR, "plenary-tex")
RENDERS_DIR = os.path.join(SOURCE_DIR, "renders")
BLEND_OUT = os.path.join(SOURCE_DIR, "doral-plenary-hall.blend")
FONT_SANS = "/System/Library/Fonts/Helvetica.ttc"

# Exact seat order matching summit photo (the main TV view):
# Looking North (+Y) toward stage wall:
#   Seat 0 (right of center): UNITED STATES (plate index 0)
#   Seat 1 (center):          CHINA         (plate index 1)
#   Seat 2 (left of center):  UNITED KINGDOM(plate index 2)
#   Seat 38 (far right):      TURKIYE       (plate index 3)
#   Seat 14 (South-West arc): ITALY         (plate index 14, matching the TV pictures)
SEAT_START_ANGLE = math.pi / 2.0 - 0.200

SEAT_PLATE_INDICES = [
    0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 3,
]

# Flags stand in alphabetical order, 43 cm apart: Kenya next to the left column, Korea next to the right one
RIGHT_FLAG_CODES = ["kr", "mx", "nl", "ng", "no", "pl", "qa", "sg", "es", "ch", "uk", "us"]
LEFT_FLAG_CODES = ["ke", "kz", "jp", "it", "ie", "id", "in", "de", "fr", "fi", "eu"]
FLAG_STEP = 0.43
FLAG_HOIST, FLAG_FLY = 1.40, 2.10
FLAG_PHASE = {c: 0.35 + i * 1.35 for i, c in enumerate(RIGHT_FLAG_CODES)} | {c: 0.9 + i * 1.3 for i, c in enumerate(LEFT_FLAG_CODES)}


def _flag_crease(a, r, phase: float):
    """Depth from 0 to 1 of the folds of a hanging flag, at angle a from the fly and distance r from its upper corner."""
    turn = (math.radians(32.0) - a) * 6.3
    return np.minimum(1.0, r / 0.9) * (0.5 + 0.5 * np.sin(3.0 * turn + phase + 0.7 * r))


def _flag_with_folds(path: str, phase: float) -> str:
    """The flag picture with the shade of its own folds: they are narrower than a texel of the baked light."""
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    along = (np.arange(w) + 0.5) / w * FLAG_FLY
    down = (1.0 - (np.arange(h)[:, None] + 0.5) / h) * FLAG_HOIST
    deep = _flag_crease(np.arctan2(down, along), np.hypot(along, down), phase)
    px[:, :, :3] *= (1.0 - 0.34 * deep ** 1.4)[:, :, None]
    img.pixels.foreach_set(px.ravel())
    out = path.replace(".png", "-folds.png")
    img.filepath_raw, img.file_format = out, "PNG"
    img.save()
    bpy.data.images.remove(img)
    return out


def _image_material(
    name: str,
    img_path: str,
    *,
    roughness: float = 0.65,
    metallic: float = 0.0,
    coat: float = 0.0,
    sheen: float = 0.0,
    fabric_bump: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0.0:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Sheen Weight" in bsdf.inputs and sheen > 0.0:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(img_path, check_existing=True)
    tex.image.colorspace_settings.name = "sRGB"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if fabric_bump:
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 90.0
        noise.inputs["Detail"].default_value = 6.0
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.09
        bump.inputs["Distance"].default_value = 0.004
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _build_plenary_materials() -> dict[str, bpy.types.Material]:
    # Rich satin-gloss American walnut tabletop + warm non-glare oiled walnut apron (matches Cycles contrast live.)
    walnut_tex = os.path.join(PTEX_DIR, "walnut-grain.png")
    walnut = _image_material("Plenary_Walnut", walnut_tex, roughness=0.22, metallic=0.02, coat=0.28)
    walnut_apron = _image_material("Plenary_Walnut_Apron", walnut_tex, roughness=0.52, metallic=0.0, coat=0.0)
    bsdf_wa = next(n for n in walnut_apron.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Specular IOR Level" in bsdf_wa.inputs:
        bsdf_wa.inputs["Specular IOR Level"].default_value = 0.14

    walnut_dark = make_scanned_material(
        "Plenary_Walnut_Dark", "wood_table_worn",
        scale=0.65, tint=(0.085, 0.055, 0.038), tint_mix=0.70,
        rough_scale=0.68, rough_bias=0.12, normal_strength=0.30, macro_var=0.04, ao_strength=0.45,
    )

    # Smooth warm cream-ivory executive leather chairs (leather_white PBR scan calibrated for warm broadcast light)
    cream_leather = make_scanned_material(
        "Plenary_Cream_Leather", "leather_white",
        scale=1.8, tint=(0.72, 0.51, 0.49), tint_mix=0.62,
        rough_scale=0.52, rough_bias=0.18, normal_strength=0.32, macro_var=0.03, ao_strength=0.35,
    )

    carpet_tex = os.path.join(PTEX_DIR, "ballroom-carpet.png")
    carpet = _image_material("Plenary_Navy_Carpet", carpet_tex, roughness=0.92, fabric_bump=True)
    screen_tex = os.path.join(PTEX_DIR, "summit-screen.png")
    summit_screen = _image_material("Plenary_Summit_Screen", screen_tex, roughness=0.22, metallic=0.05)
    bsdf_sc = next(n for n in summit_screen.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex_sc = next(n for n in summit_screen.node_tree.nodes if n.type == "TEX_IMAGE")
    if "Emission Color" in bsdf_sc.inputs:
        summit_screen.node_tree.links.new(tex_sc.outputs["Color"], bsdf_sc.inputs["Emission Color"])
        bsdf_sc.inputs["Emission Strength"].default_value = 0.85
    ceil_lamp = make_emissive("Plenary_Ceil_Lamp", (1.0, 0.90, 0.74), strength=14.0)
    crystal_glow = make_emissive("Plenary_Crystal_Glow", (1.0, 0.92, 0.78), strength=6.5)
    truss_dark = make_metal("Plenary_Truss_Black", (0.045, 0.046, 0.050), metallic=0.72, roughness=0.38)

    # Bright pale blush-pink ivory ballroom wainscoting (exact backdrop in the TV pictures)
    ivory_wall = make_scanned_material(
        "Plenary_Ivory_Wall", "white_plaster_02",
        scale=0.25, tint=(0.83, 0.70, 0.72), tint_mix=0.86,
        rough_scale=0.84, rough_bias=0.12, normal_strength=0.12, macro_var=0.02, ao_strength=0.20,
    )
    # Plain white plaster: the light of the lamps comes back from it without a colour of its own
    ceiling_white = make_scanned_material(
        "Plenary_Ceiling_White", "white_plaster_02",
        scale=0.25, tint=(0.80, 0.78, 0.74), tint_mix=0.86,
        rough_scale=0.84, rough_bias=0.12, normal_strength=0.12, macro_var=0.02, ao_strength=0.20,
    )
    # Bright crisp WHITE raised MIAMI 2026 letters with warm self-lift so they gleam crisp white off the pink-cream wall.
    star_pearl = make_metal("Plenary_Star_Pearl", (0.98, 0.96, 0.96), metallic=0.04, roughness=0.34)
    star_shade = make_metal("Plenary_Star_Shade", (0.36, 0.29, 0.32), metallic=0.0, roughness=0.9)
    white_letters = make_metal("Plenary_Letters_Ivory", (1.0, 1.0, 1.0), metallic=0.0, roughness=0.28)
    # The stage lamps hit the letters harder than the wall behind them
    for lit_mat, glow in ((white_letters, 0.10), (star_pearl, 0.07)):
        lit = lit_mat.node_tree.nodes["Principled BSDF"]
        lit.inputs["Emission Color"].default_value = (1.0, 0.97, 0.97, 1.0)
        lit.inputs["Emission Strength"].default_value = glow
    bsdf_wl = next(n for n in white_letters.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Emission Color" in bsdf_wl.inputs:
        bsdf_wl.inputs["Emission Color"].default_value = (1.0, 0.99, 0.98, 1.0)
        bsdf_wl.inputs["Emission Strength"].default_value = 0.95
    letters_side = make_metal("Plenary_Letters_Side", (0.62, 0.52, 0.52), metallic=0.02, roughness=0.48)
    gold_band = make_metal("Plenary_Champagne_Gold", (0.68, 0.56, 0.30), metallic=0.68, roughness=0.28)
    riser_gold = make_metal("Plenary_Riser_Gold", (0.24, 0.175, 0.10), metallic=0.3, roughness=0.42)
    bronze_trim = make_metal("Plenary_Bronze_Trim", (0.48, 0.41, 0.32), metallic=0.55, roughness=0.38)
    sign_red = make_metal("Plenary_Sign_Red", (0.62, 0.012, 0.035), metallic=0.25, roughness=0.34)
    sign_gold = make_metal("Plenary_Sign_Gold", (0.80, 0.64, 0.38), metallic=0.45, roughness=0.32)
    sign_line = make_metal("Plenary_Sign_Line", (0.12, 0.085, 0.05), metallic=0.2, roughness=0.5)
    sign_grey = make_metal("Plenary_Sign_Grey", (0.36, 0.325, 0.34), metallic=0.30, roughness=0.42)
    sign_grey_line = make_metal("Plenary_Sign_Grey_Line", (0.17, 0.15, 0.16), metallic=0.2, roughness=0.5)
    base_oak = make_scanned_material(
        "Plenary_Base_Oak", "wood_table_worn",
        scale=0.65, tint=(0.44, 0.335, 0.255), tint_mix=0.80,
        rough_scale=0.70, rough_bias=0.14, normal_strength=0.15, macro_var=0.03, ao_strength=0.25,
    )
    brass_pole = make_metal("Plenary_Brass_Pole", (0.86, 0.68, 0.26), metallic=0.95, roughness=0.20)
    # Warm medium pleated taupe-grey ballroom drapery behind the flags (photo curtain p50=106.)
    curtain_taupe = make_scanned_material(
        "Plenary_Taupe_Curtain", "fabric_pattern_07",
        scale=2.2, tint=(0.36, 0.30, 0.265), tint_mix=0.90,
        rough_scale=0.86, rough_bias=0.12, normal_strength=0.65, macro_var=0.03, ao_strength=0.38,
    )
    bsdf_ct = next(n for n in curtain_taupe.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Sheen Weight" in bsdf_ct.inputs:
        bsdf_ct.inputs["Sheen Weight"].default_value = 0.0

    # Tabletop props materials
    mic_black = make_metal("Plenary_Mic_Black", (0.032, 0.033, 0.036), metallic=0.22, roughness=0.42)
    mic_led = make_emissive("Plenary_Mic_RedLED", (1.0, 0.04, 0.03), strength=24.0)
    folder_leather = make_scanned_material(
        "Plenary_Folder_Leather", "leather_white",
        scale=2.4, tint=(0.065, 0.055, 0.050), tint_mix=0.88,
        rough_scale=0.45, rough_bias=0.18, normal_strength=0.32, macro_var=0.02, ao_strength=0.25,
    )
    paper_white = make_cloth_color("Plenary_Paper_White", (0.94, 0.93, 0.90), roughness=0.78)
    porcelain = make_metal("Plenary_Porcelain", (0.96, 0.95, 0.93), metallic=0.0, roughness=0.10)
    tumbler_white = make_metal("Plenary_White_Tumbler", (0.95, 0.94, 0.92), metallic=0.04, roughness=0.24)
    silver_cap = make_metal("Plenary_Silver_Cap", (0.84, 0.86, 0.90), metallic=0.92, roughness=0.18)

    cobalt_glass = bpy.data.materials.new("Plenary_Cobalt_Bottle")
    cobalt_glass.use_nodes = True
    cbsdf = cobalt_glass.node_tree.nodes["Principled BSDF"]
    cbsdf.inputs["Base Color"].default_value = (0.03, 0.12, 0.66, 1.0)
    cbsdf.inputs["Roughness"].default_value = 0.04
    cbsdf.inputs["IOR"].default_value = 1.52
    if "Transmission Weight" in cbsdf.inputs:
        cbsdf.inputs["Transmission Weight"].default_value = 0.72
    if "Coat Weight" in cbsdf.inputs:
        cbsdf.inputs["Coat Weight"].default_value = 0.8

    clear_glass = bpy.data.materials.new("Plenary_Clear_Glass")
    clear_glass.use_nodes = True
    gbsdf = clear_glass.node_tree.nodes["Principled BSDF"]
    gbsdf.inputs["Base Color"].default_value = (0.92, 0.96, 0.98, 1.0)
    gbsdf.inputs["Roughness"].default_value = 0.03
    gbsdf.inputs["IOR"].default_value = 1.51
    if "Transmission Weight" in gbsdf.inputs:
        gbsdf.inputs["Transmission Weight"].default_value = 0.88

    stage_mat = _image_material(
        "Plenary_Stage_Backdrop", os.path.join(PTEX_DIR, "stage-backdrop.png"),
        roughness=0.80, metallic=0.0,
    )
    column_mat = _image_material(
        "Plenary_Column_G20", os.path.join(PTEX_DIR, "column-g20.png"),
        roughness=0.78, metallic=0.0,
    )
    plates_mat = _image_material(
        "Plenary_Nameplates_Atlas", os.path.join(PTEX_DIR, "nameplates-atlas.png"),
        roughness=0.72, metallic=0.0, coat=0.0,
    )
    bsdf_pl = next(n for n in plates_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Specular IOR Level" in bsdf_pl.inputs:
        bsdf_pl.inputs["Specular IOR Level"].default_value = 0.04

    mats = {
        "walnut": walnut, "walnut_apron": walnut_apron, "walnut_dark": walnut_dark,
        "cream_leather": cream_leather, "carpet": carpet, "ivory_wall": ivory_wall, "ceiling_white": ceiling_white,
        "star_pearl": star_pearl, "star_shade": star_shade, "white_letters": white_letters, "letters_side": letters_side, "gold_band": gold_band, "riser_gold": riser_gold,
        "bronze_trim": bronze_trim, "brass_pole": brass_pole, "curtain_taupe": curtain_taupe,
        "mic_black": mic_black, "mic_led": mic_led, "folder_leather": folder_leather,
        "paper_white": paper_white, "porcelain": porcelain, "tumbler_white": tumbler_white,
        "silver_cap": silver_cap, "cobalt_glass": cobalt_glass, "clear_glass": clear_glass,
        "stage_mat": stage_mat, "column_mat": column_mat, "plates_mat": plates_mat,
        "summit_screen": summit_screen, "ceil_lamp": ceil_lamp,
        "crystal_glow": crystal_glow, "truss_dark": truss_dark,
        "sign_red": sign_red, "sign_gold": sign_gold, "sign_line": sign_line,
        "sign_grey": sign_grey, "sign_grey_line": sign_grey_line, "base_oak": base_oak,
    }
    for code in set(RIGHT_FLAG_CODES + LEFT_FLAG_CODES):
        p = os.path.join(PTEX_DIR, f"flag-{code}.png")
        if os.path.exists(p):
            mats[f"flag_{code}"] = _image_material(f"Plenary_Flag_{code}", _flag_with_folds(p, FLAG_PHASE[code]), roughness=0.68, sheen=0.0, fabric_bump=True)
    return mats


def _seat_angles(rx: float, ry: float, count: int, start: float) -> list[float]:
    """Arc-length uniform ellipse angles matching doral-landmark-plenary.ts."""
    steps = 720
    def pt(i: int) -> tuple[float, float]:
        a = start + (i * TAU) / steps
        return rx * math.cos(a), ry * math.sin(a)

    lengths = [0.0]
    for i in range(1, steps + 1):
        x0, y0 = pt(i - 1)
        x1, y1 = pt(i)
        lengths.append(lengths[-1] + math.hypot(x1 - x0, y1 - y0))
    total = lengths[-1]
    angles = []
    idx = 0
    for k in range(count):
        want = (k * total) / count
        while idx < steps - 1 and lengths[idx + 1] < want:
            idx += 1
        frac = (want - lengths[idx]) / max(1e-6, lengths[idx + 1] - lengths[idx])
        angles.append(start + ((idx + frac) * TAU) / steps)
    return angles
