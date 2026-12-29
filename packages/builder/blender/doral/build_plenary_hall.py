"""Build, render (Cycles Metal GPU), and save the hyper-realistic G20 Plenary Hall (Legends Ballroom).

Matched side-by-side to the summit TV pictures:
  - Curved warm-ivory G20 MIAMI 2026 backdrop wall with sweeping warm silver-taupe ribbons, giant gold/crimson G20 crest,
    raised 3D faceted origami 5-point stars & wide-tracked raised MIAMI 2026 typography
  - Right & left embossed G20 FREEDOM 250 architectural column panels with vertical reveal grooves
  - Deeply pleated bronze-taupe ballroom curtains & 23 organic gravity-draped national flags on brass poles with gold finials
  - Warm satin walnut 39-seat oval plenary table with rounded bullnose lip, metallic trim reveal, vertical walnut apron,
    and cantilevered curved inner walnut peninsula table (matching the foreground table in the main TV view)
  - 39 smooth Subsurf-sculpted cream leather executive armchairs (leather_white PBR) + aides' row
  - Vivid royal-blue G20 nameplates (UNITED KINGDOM, CHINA, UNITED STATES, ITALY, ...), slim curved gooseneck mics with red
    LED rings, leather briefing folders + agenda pages, cobalt-blue glass Saratoga water bottles, porcelain cups on saucers
    and one white thermal tumbler.

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_plenary_hall.py
"""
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


def _build_oval_tables(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Build the 39-seat warm satin walnut oval table (bullnose edge, bronze reveal, vertical walnut apron)
    plus the graceful cantilevered curved inner walnut wing table (visible on lower-right in the main TV view).
    """
    # 1. Main 39-seat Leaders' oval table (rx=12.0, ry=5.8, width=1.40, top_z=0.75)
    bm = bmesh.new()
    rx, ry, width, top_z, segs = 12.0, 5.8, 1.40, 0.75, 112
    # Mat idx: 0=walnut, 1=walnut_apron, 2=bronze_trim, 3=walnut_dark
    prof = [
        (0.0, top_z - 0.028, 0),
        (0.012, top_z - 0.008, 0),
        (0.032, top_z, 0),
        (width - 0.032, top_z, 0),
        (width - 0.012, top_z - 0.008, 0),
        (width, top_z - 0.028, 0),
        (width, top_z - 0.056, 0),
        (width - 0.018, top_z - 0.064, 3),   # Dark shadow gap under the top
        (width - 0.018, top_z - 0.084, 3),
        (width - 0.012, top_z - 0.090, 1),   # Smooth vertical satin walnut modesty panel facing inward.
        (width - 0.012, 0.02, 1),
        (width - 0.04, 0.0, 3),
        (0.06, 0.0, 3),
        (0.06, top_z - 0.064, 1),
        (0.02, top_z - 0.056, 0),
    ]
    rings = []
    arc_s = [0.0]
    for s in range(segs):
        a = s * TAU / segs
        ca, sa = math.cos(a), math.sin(a)
        nx, ny = -ca / rx, -sa / ry
        nl = math.hypot(nx, ny)
        nx /= nl
        ny /= nl
        ox, oy = rx * ca, ry * sa
        if s > 0:
            a0 = (s - 1) * TAU / segs
            arc_s.append(arc_s[-1] + math.hypot(ox - rx * math.cos(a0), oy - ry * math.sin(a0)))
        rings.append([bm.verts.new((ox + nx * d, oy + ny * d, z)) for d, z, _ in prof])
    arc_s.append(arc_s[-1] + math.hypot(rx - rx * math.cos((segs - 1) * TAU / segs), -ry * math.sin((segs - 1) * TAU / segs)))
    uv_t = bm.loops.layers.uv.new("UVMap")
    np = len(prof)
    for s in range(segs):
        r0, r1 = rings[s], rings[(s + 1) % segs]
        u0, u1 = arc_s[s] * 0.42, arc_s[s + 1] * 0.42
        for k in range(np):
            kn = (k + 1) % np
            f = bm.faces.new((r0[k], r1[k], r1[kn], r0[kn]))
            f.material_index = prof[k][2]
            f.smooth = (k in (0, 1, 2, 3, 4, 5, 9, 10))
            # Directional wood grain: horizontal along top & bullnose, vertical down front modesty apron (k=9,10).
            if k in (9, 10):
                uvs = [(prof[k][1] * 1.4, u0 * 1.2), (prof[k][1] * 1.4, u1 * 1.2), (prof[kn][1] * 1.4, u1 * 1.2), (prof[kn][1] * 1.4, u0 * 1.2)]
            else:
                v0, v1 = prof[k][0] * 0.65, prof[kn][0] * 0.65
                uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_t].uv = uv
    mesh = bpy.data.meshes.new("Plenary_Main_Oval_Table")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mats["walnut"], mats["walnut_apron"], mats["bronze_trim"], mats["walnut_dark"]]:
        mesh.materials.append(_m)
    _link(bpy.data.objects.new("Plenary_Main_Oval_Table", mesh), col)

    # 2. Round-ended wing tables, as high as the big table and with an open black frame under the edge. The east one
    #    ends 2 cm before the inner rim of the oval
    def before_rim(x: float, y: float) -> float:
        for k in range(4000):
            a = math.pi * k / 3999
            tx, ty = math.cos(a) / rx, math.sin(a) / ry
            d = (width + 0.035) / math.hypot(tx, ty)
            if rx * math.cos(a) - tx * d <= x:
                return min(y, ry * math.sin(a) - ty * d)
        return y

    bm_i = bmesh.new()
    uv_i = bm_i.loops.layers.uv.new("UVMap")
    for cx, cy, len_x, rad_y in ((3.283, 3.80, 2.3, 0.88), (-4.2, 0.60, 2.8, 0.92)):
        pts = []
        n_arc = 24
        for i in range(n_arc + 1):
            a = -math.pi / 2.0 + i * math.pi / n_arc
            pts.append((cx + len_x * 0.5 + rad_y * math.cos(a), cy + rad_y * math.sin(a)))
        for i in range(12):
            pts.append((cx + len_x * (0.5 - (i + 1) / 13), cy + rad_y))
        for i in range(n_arc + 1):
            a = math.pi / 2.0 + i * math.pi / n_arc
            pts.append((cx - len_x * 0.5 + rad_y * math.cos(a), cy + rad_y * math.sin(a)))
        pts = [(px, before_rim(px, py)) for px, py in pts]
        z_top, z_bot = 0.708, 0.655
        v_top = [bm_i.verts.new((px, py, z_top)) for px, py in pts]
        v_mid = [bm_i.verts.new((px, py, z_top - 0.018)) for px, py in pts]
        v_bot = [bm_i.verts.new((px, py, z_bot)) for px, py in pts]
        f_top = bm_i.faces.new(v_top)
        f_top.material_index = 0
        for loop in f_top.loops:
            loop[uv_i].uv = (loop.vert.co.x * 0.55, loop.vert.co.y * 0.55)
        f_bot = bm_i.faces.new(list(reversed(v_bot)))
        f_bot.material_index = 1
        n_pts = len(pts)
        for i in range(n_pts):
            j = (i + 1) % n_pts
            f1 = bm_i.faces.new((v_top[i], v_mid[i], v_mid[j], v_top[j]))
            f1.material_index = 0
            f1.smooth = True
            f2 = bm_i.faces.new((v_mid[i], v_bot[i], v_bot[j], v_mid[j]))
            f2.material_index = 1
            f2.smooth = True
        half_x, near = len_x * 0.5 + rad_y * 0.45, cy - rad_y * 0.52
        far = before_rim(cx + half_x, cy + rad_y * 0.38 + 0.08) - 0.08
        for z_r in (z_bot - 0.045, 0.16):
            for y_r in (near, far):
                _box_bm(bm_i, 2 * half_x, 0.07, 0.07, (cx, y_r, z_r), mat_idx=3)
            for x_r in (cx - half_x, cx + half_x):
                _box_bm(bm_i, 0.07, far - near - 0.07, 0.07, (x_r, (near + far) / 2, z_r), mat_idx=3)
        post = z_bot - 0.08
        for x_p in (cx - half_x + 0.10, cx, cx + half_x - 0.10):
            for y_p in (near, far):
                for z0, z1 in ((0.0, 0.125), (0.195, post)):
                    _box_bm(bm_i, 0.08, 0.08, z1 - z0, (x_p, y_p, (z0 + z1) / 2), mat_idx=3)

    imesh = bpy.data.meshes.new("Plenary_Inner_Peninsula_Tables")
    bm_i.to_mesh(imesh)
    bm_i.free()
    for _m in [mats["walnut"], mats["walnut_apron"], mats["walnut_dark"], mats["truss_dark"]]:
        imesh.materials.append(_m)
    _link(bpy.data.objects.new("Plenary_Inner_Peninsula_Tables", imesh), col)


def _create_cream_armchair_mesh(mats: dict[str, bpy.types.Material]) -> bpy.types.Mesh:
    """True circular-arc rounded cream leather executive armchair (silky 13cm circular upper corners, no straight cuts!)."""
    bm = bmesh.new()
    # Plush rounded seat cushion
    _box_bm(bm, 0.56, 0.50, 0.12, (0.0, 0.03, 0.44), mat_idx=0, bevel=0.045)

    # Smooth circular-arc rounded-rectangle backrest built with 4 lofted upholstered pillow rings along Y (no n-gon pinches.)
    bw, bh = 0.62, 0.68
    z0 = 0.48
    r_top, r_bot = 0.135, 0.085  # Generous 13.5cm true circular upper shoulder arcs matching the TV pictures

    def rounded_rect_pts(inset: float) -> list[tuple[float, float]]:
        rt = max(0.02, r_top - inset)
        rb = max(0.02, r_bot - inset)
        hw = bw * 0.5 - inset
        zt = z0 + bh - inset
        zb = z0 + inset
        corners = [
            (hw - rt, zt - rt, rt, 0.0, math.pi * 0.5),
            (-hw + rt, zt - rt, rt, math.pi * 0.5, math.pi),
            (-hw + rb, zb + rb, rb, math.pi, math.pi * 1.5),
            (hw - rb, zb + rb, rb, math.pi * 1.5, TAU),
        ]
        out: list[tuple[float, float]] = []
        n_arc = 10  # 10 smooth chords per 90 deg corner -> silky circular silhouette even up close.
        for cx_c, cz_c, rad, a0, a1 in corners:
            for i in range(n_arc):
                a = a0 + (i / n_arc) * (a1 - a0)
                out.append((cx_c + rad * math.cos(a), cz_c + rad * math.sin(a)))
        return out

    # 7 cross-sectional slices from back (-0.275) to front (-0.150) forming a plush pillowed leather cushion profile.
    slices = [
        (-0.272, 0.055), (-0.264, 0.024), (-0.246, 0.005),
        (-0.212, 0.0),
        (-0.178, 0.005), (-0.160, 0.024), (-0.152, 0.055),
    ]
    rings = []
    for y_s, ins in slices:
        pts = rounded_rect_pts(ins)
        rings.append([bm.verts.new((px, y_s, pz)) for px, pz in pts])
    n_p = len(rings[0])
    for s in range(len(rings) - 1):
        r0, r1 = rings[s], rings[s + 1]
        for i in range(n_p):
            j = (i + 1) % n_p
            f = bm.faces.new((r0[i], r1[i], r1[j], r0[j]))
            f.material_index = 0
            f.smooth = True
    # Outward-facing back (-Y) and front (+Y, facing leader & camera!) leather panels -> bright cream under Cycles GI.
    fb = bm.faces.new(rings[0])
    fb.material_index = 0
    fb.smooth = False
    ff = bm.faces.new(list(reversed(rings[-1])))
    ff.material_index = 0
    ff.smooth = False
    bmesh.ops.triangulate(bm, faces=[fb, ff])

    # Softly rounded wraparound leather armrests
    for side in (-1.0, 1.0):
        _box_bm(bm, 0.088, 0.44, 0.22, (side * 0.29, 0.0, 0.56), mat_idx=0, bevel=0.036)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _lathe_bm(bm, [(0.26, 0.0), (0.24, 0.035), (0.045, 0.065), (0.045, 0.39)], sides=14, mat_idx=1)

    mesh = bpy.data.meshes.new("Plenary_Cream_Armchair")
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.materials.append(mats["cream_leather"])
    mesh.materials.append(mats["walnut_dark"])
    mesh.update()
    return mesh


def _create_seat_props_mesh(
    name: str,
    plate_idx: int,
    mats: dict[str, bpy.types.Material],
    *,
    with_white_tumbler: bool = False,
    with_bottles_and_cup: bool = True,
) -> bpy.types.Mesh:
    """Build one complete leader's tabletop station: vivid royal-blue G20 nameplate, slim curved gooseneck mic with red LED,
    leather briefing folder + agenda sheets, and authentic beverage set (cobalt Saratoga water bottles, porcelain cup on
    saucer, clear water glass, or the white thermal tumbler).
    Local coords: origin at tabletop (z=0), +Y points INWARD toward center of oval (facing camera across table).
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # 1. Wide royal-blue G20 nameplate wedge facing INWARD (+Y) toward camera across the table.
    # Mat idx: 0=plates_mat, 1=walnut_dark, 2=mic_black, 3=mic_led, 4=folder_leather, 5=paper_white,
    #          6=cobalt_glass, 7=silver_cap, 8=porcelain, 9=clear_glass, 10=tumbler_white
    pw, ph, pd = 0.62, 0.142, 0.072
    py = 0.24  # near inner table edge facing camera
    # Slim dark beveled plinth base
    _box_bm(bm, pw + 0.018, pd + 0.018, 0.014, (0.0, py, 0.007), mat_idx=1, bevel=0.003)
    # Nearly vertical (6 deg tilt) crisp royal-blue front face facing +Y
    v_fl = bm.verts.new((-pw * 0.5, py + pd * 0.46, 0.014))
    v_fr = bm.verts.new((pw * 0.5, py + pd * 0.46, 0.014))
    v_tl = bm.verts.new((-pw * 0.5, py + pd * 0.30, 0.014 + ph))
    v_tr = bm.verts.new((pw * 0.5, py + pd * 0.30, 0.014 + ph))
    v_bl = bm.verts.new((-pw * 0.5, py - pd * 0.40, 0.014))
    v_br = bm.verts.new((pw * 0.5, py - pd * 0.40, 0.014))
    # Normal points +Y (toward camera); v_fr is camera-LEFT -> u0, v_fl is camera-RIGHT -> u1.
    f_front = bm.faces.new((v_fr, v_fl, v_tl, v_tr))
    f_front.material_index = 0
    for fverts in [(v_bl, v_br, v_tr, v_tl), (v_fl, v_bl, v_tl), (v_br, v_fr, v_tr)]:
        ff = bm.faces.new(fverts)
        ff.material_index = 1

    col_i = plate_idx % 4
    row_i = plate_idx // 4
    u0, u1 = col_i / 4.0 + 0.003, (col_i + 1) / 4.0 - 0.003
    v_top = 1.0 - row_i / 10.0 - 0.003
    v_bot = 1.0 - (row_i + 1) / 10.0 + 0.003
    for loop, uv in zip(f_front.loops, [(u0, v_bot), (u1, v_bot), (u1, v_top), (u0, v_top)]):
        loop[uv_layer].uv = uv

    # 2. Slim matte-black gooseneck conference microphone angling across plate toward speaker with glowing red LED ring.
    mx, my = -0.20, 0.10
    _box_bm(bm, 0.095, 0.125, 0.026, (mx, my, 0.013), mat_idx=2, bevel=0.005)
    pts_mic = [
        Vector((mx, my, 0.025)), Vector((mx + 0.02, my - 0.02, 0.11)),
        Vector((mx + 0.05, my - 0.06, 0.21)), Vector((mx + 0.09, my - 0.12, 0.30)),
        Vector((mx + 0.13, my - 0.18, 0.36)), Vector((mx + 0.15, my - 0.22, 0.38)),
    ]
    for k in range(len(pts_mic) - 1):
        p0, p1 = pts_mic[k], pts_mic[k + 1]
        vec = p1 - p0
        quat = Vector((0, 0, 1)).rotation_difference(vec.normalized())
        m_seg = Matrix.Translation((p0 + p1) * 0.5) @ quat.to_matrix().to_4x4()
        rad = 0.0046 if k < 4 else 0.0105
        ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=rad, radius2=rad, depth=vec.length + 0.004, matrix=m_seg)
        for v in ret["verts"]:
            for ff in v.link_faces:
                ff.material_index = 2
                ff.smooth = True
    # Crisp glowing red LED cylindrical collar right below foam mic capsule (unmistakable in the TV pictures)
    p_led = pts_mic[-2].lerp(pts_mic[-1], 0.05)
    vec_tip = (pts_mic[-1] - pts_mic[-2]).normalized()
    quat_tip = Vector((0, 0, 1)).rotation_difference(vec_tip)
    m_led = Matrix.Translation(p_led) @ quat_tip.to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.0115, radius2=0.0115, depth=0.014, matrix=m_led)
    for v in ret["verts"]:
        for ff in v.link_faces:
            ff.material_index = 3

    # 3. Dark leather briefing folder + crisp white agenda sheets + pen directly in front of leader
    _box_bm(bm, 0.32, 0.24, 0.014, (0.04, -0.20, 0.007), mat_idx=4, bevel=0.003)
    _box_bm(bm, 0.25, 0.20, 0.004, (0.04, -0.20, 0.016), mat_idx=5)
    _box_bm(bm, 0.008, 0.15, 0.008, (-0.14, -0.19, 0.004), mat_idx=2)

    # 4. Authentic Saratoga cobalt-blue water bottles + porcelain coffee cup & saucer (delegate seats)
    if with_bottles_and_cup:
        for bx, by in ((0.35, 0.05), (0.43, 0.10)):
            bot_prof = [
                (0.031, 0.0), (0.032, 0.140), (0.024, 0.182), (0.0125, 0.222), (0.0125, 0.240),
            ]
            _lathe_bm(bm, bot_prof, sides=14, mat_idx=6, cap_bottom=True)
            for v in bm.verts[-(len(bot_prof) * 14):]:
                v.co.x += bx
                v.co.y += by
            _lathe_bm(bm, [(0.014, 0.238), (0.014, 0.256)], sides=12, mat_idx=7, cap_top=True)
            for v in bm.verts[-24:]:
                v.co.x += bx
                v.co.y += by

        # Glazed white porcelain coffee cup on saucer + clear water glass
        cx_cup, cy_cup = 0.48, -0.06
        _lathe_bm(bm, [(0.044, 0.0), (0.072, 0.011), (0.068, 0.015), (0.034, 0.005)], sides=14, mat_idx=8, cap_bottom=True)
        for v in bm.verts[-56:]:
            v.co.x += cx_cup
            v.co.y += cy_cup
        _lathe_bm(bm, [(0.030, 0.008), (0.042, 0.076), (0.039, 0.078), (0.027, 0.014)], sides=14, mat_idx=8)
        for v in bm.verts[-56:]:
            v.co.x += cx_cup
            v.co.y += cy_cup
        gx, gy = 0.27, 0.04
        _lathe_bm(bm, [(0.027, 0.0), (0.033, 0.095), (0.030, 0.096), (0.025, 0.008)], sides=12, mat_idx=9, cap_bottom=True)
        for v in bm.verts[-48:]:
            v.co.x += gx
            v.co.y += gy

    # 5. White lidded thermal cup right next to CHINA plate (exact detail from the main TV view)
    if with_white_tumbler:
        tx, ty = 0.34, 0.14
        _lathe_bm(bm, [(0.032, 0.0), (0.039, 0.162), (0.041, 0.174), (0.037, 0.176)], sides=16, mat_idx=10, cap_bottom=True, cap_top=True)
        for v in bm.verts[-64:]:
            v.co.x += tx
            v.co.y += ty

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for _m in [
        mats["plates_mat"], mats["walnut_dark"], mats["mic_black"], mats["mic_led"],
        mats["folder_leather"], mats["paper_white"], mats["cobalt_glass"], mats["silver_cap"],
        mats["porcelain"], mats["clear_glass"], mats["tumbler_white"],
    ]:
        mesh.materials.append(_m)
    mesh.update()
    return mesh


def _build_3d_faceted_star(
    col: bpy.types.Collection,
    name: str,
    pos: Vector,
    yaw: float,
    radius: float,
    mat: bpy.types.Material,
    shade_mat: bpy.types.Material,
    rim_mat: bpy.types.Material,
) -> None:
    """A raised silver star with softly creased arms and a white rim. The light from below throws its shade upward on the wall."""
    bm = bmesh.new()
    ring = []
    for i in range(10):
        a = math.pi / 2.0 + i * TAU / 10.0
        r = radius if i % 2 == 0 else radius * 0.42
        ring.append(bm.verts.new((r * math.cos(a), 0.0, r * math.sin(a))))
    ring_back = [bm.verts.new((v.co.x, 0.028, v.co.z)) for v in ring]
    inner = [bm.verts.new((v.co.x * 0.86, -0.002, v.co.z * 0.86)) for v in ring]
    v_apex = bm.verts.new((0.0, -0.013, 0.0))
    for i in range(10):
        j = (i + 1) % 10
        bm.faces.new((v_apex, inner[j], inner[i]))
        bm.faces.new((inner[i], inner[j], ring[j], ring[i])).material_index = 2
        bm.faces.new((ring[i], ring[j], ring_back[j], ring_back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shade = bm.faces.new([bm.verts.new((v.co.x, 0.026, v.co.z + 0.055)) for v in ring])
    if shade.normal.dot(Vector((0.0, -1.0, 0.0))) < 0:
        shade.normal_flip()
    shade.material_index = 1
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    mesh.materials.append(shade_mat)
    mesh.materials.append(rim_mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pos
    obj.rotation_euler = (0.0, 0.0, yaw)
    _link(obj, col)


def _add_3d_text(
    col: bpy.types.Collection,
    name: str,
    body: str,
    pos: Vector,
    size: float,
    extrude: float,
    mat: bpy.types.Material,
    *,
    side_mat: bpy.types.Material | None = None,
    space_char: float = 1.28,
    font_path: str = FONT_SANS,
    width: float | None = None,
) -> None:
    """Create real beveled 3D extruded typography mounted upright facing -Y with contrasting shaded sides for crisp glTF relief."""
    bpy.ops.object.text_add(location=pos, rotation=(math.pi / 2.0, 0.0, 0.0))
    obj = bpy.context.active_object
    obj.name = name
    obj.data.body = body
    obj.data.size = size
    obj.data.extrude = extrude
    obj.data.bevel_depth = 0.005
    obj.data.bevel_resolution = 2
    obj.data.align_x = "CENTER"
    obj.data.align_y = "CENTER"
    obj.data.space_character = space_char
    if os.path.exists(font_path):
        obj.data.font = bpy.data.fonts.load(font_path, check_existing=True)
    if width is not None:
        # Two trial widths give the tracking that spans the measured width
        spans = []
        for tracking in (1.0, 1.5):
            obj.data.space_character = tracking
            bpy.context.view_layer.update()
            spans.append(obj.dimensions.x)
        obj.data.space_character = 1.0 + 0.5 * (width - spans[0]) / (spans[1] - spans[0])
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.data.materials.append(mat)
    if side_mat is not None:
        obj.data.materials.append(side_mat)
        # Assign shaded side material to all extruded side/bevel faces (normal not pointing straight -Y toward camera.)
        for poly in obj.data.polygons:
            wn = (obj.matrix_world.to_3x3() @ poly.normal).normalized()
            poly.material_index = 0 if wn.y < -0.75 else 1
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def _strut_bm(bm: bmesh.types.BMesh, a: tuple[float, float, float], b: tuple[float, float, float], rad: float) -> None:
    """Thin three-sided bar between two points of a truss."""
    va, vb = Vector(a), Vector(b)
    side = (vb - va).cross(Vector((0.31, 0.52, 0.79))).normalized()
    up = (vb - va).cross(side).normalized()
    off = [(side * math.cos(k * TAU / 3) + up * math.sin(k * TAU / 3)) * rad for k in range(3)]
    ra, rb = [bm.verts.new(va + o) for o in off], [bm.verts.new(vb + o) for o in off]
    for k in range(3):
        bm.faces.new((ra[k], ra[(k + 1) % 3], rb[(k + 1) % 3], rb[k])).material_index = 0


def _build_stage_wall_and_room(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Build the curved G20 MIAMI 2026 stage wall, embossed G20 right/left columns, taupe curtains, flags, carpet & ceiling."""
    # 1. Floor (woven navy carpet) + ballroom enclosure walls with double champagne-gold horizontal bands (the TV pictures)
    bm_r = bmesh.new()
    _box_bm(bm_r, 38.0, 26.0, 0.08, (0, 0, -0.04), mat_idx=0)
    _box_bm(bm_r, 38.0, 26.0, 0.25, (0, 0, 5.45), mat_idx=3)
    # Enclosure walls WITH real open architectural doorways (South y=-11.5 x=0 from Grand Corridor; West x=-18.5 y=0 to Bilateral VIP Vestibule.)
    # South wall split around central 3.2m x 3.4m open ballroom doorway
    _box_bm(bm_r, 17.4, 0.25, 5.4, (-10.3, -11.5, 2.7), mat_idx=1)
    _box_bm(bm_r, 17.4, 0.25, 5.4, (10.3, -11.5, 2.7), mat_idx=1)
    _box_bm(bm_r, 3.4, 0.25, 2.0, (0.0, -11.5, 4.4), mat_idx=1)
    # West wall split around 2.4m x 2.95m open VIP Vestibule doorway
    _box_bm(bm_r, 0.25, 10.8, 5.4, (-18.5, -6.6, 2.7), mat_idx=1)
    _box_bm(bm_r, 0.25, 10.8, 5.4, (-18.5, 6.6, 2.7), mat_idx=1)
    _box_bm(bm_r, 0.25, 2.6, 2.45, (-18.5, 0.0, 4.18), mat_idx=1)
    # Solid East & North enclosure walls
    for wx, wy, sx, sy in [(18.5, 0, 0.25, 24.0), (0, 12.2, 38.0, 0.25)]:
        _box_bm(bm_r, sx, sy, 5.4, (wx, wy, 2.7), mat_idx=1)
    # Ceiling coffer beams + recessed stepped coffer trim & molded architectural pilasters on side/south walls
    for bx in (-12.0, -6.0, 0.0, 6.0, 12.0):
        _box_bm(bm_r, 0.52, 24.0, 0.30, (bx, 0, 5.22), mat_idx=3)
        _box_bm(bm_r, 0.64, 24.0, 0.08, (bx, 0, 5.36), mat_idx=2)
    for by in (-8.0, -2.5, 3.0, 8.5):
        _box_bm(bm_r, 36.0, 0.52, 0.30, (0, by, 5.22), mat_idx=3)
        _box_bm(bm_r, 36.0, 0.64, 0.08, (0, by, 5.36), mat_idx=2)
    # Architectural side-wall & south-wall classical pilasters, wainscot rails, and doorway architraves
    for py_p in (-9.6, -6.4, -3.2, 3.2, 6.4, 9.6):
        for sx_w in (-1.0, 1.0):
            wx_p = sx_w * 18.28
            _box_bm(bm_r, 0.18, 0.44, 5.25, (wx_p, py_p, 2.62), mat_idx=1)
            _box_bm(bm_r, 0.24, 0.54, 0.26, (wx_p, py_p, 0.13), mat_idx=2)
            _box_bm(bm_r, 0.24, 0.54, 0.22, (wx_p, py_p, 5.02), mat_idx=2)
    for px_p in (-15.0, -11.2, -7.4, -3.6, 7.4, 11.2, 15.0):
        _box_bm(bm_r, 0.44, 0.18, 5.25, (px_p, -11.28, 2.62), mat_idx=1)
        _box_bm(bm_r, 0.54, 0.24, 0.26, (px_p, -11.28, 0.13), mat_idx=2)
        _box_bm(bm_r, 0.54, 0.24, 0.22, (px_p, -11.28, 5.02), mat_idx=2)
    # Molded doorway architraves + lit vestibule backing alcoves behind West & South doorways (no dark holes)
    _box_bm(bm_r, 0.22, 2.90, 0.26, (-18.32, 0.0, 3.08), mat_idx=2)
    _box_bm(bm_r, 0.20, 0.20, 3.05, (-18.32, -1.35, 1.52), mat_idx=1)
    _box_bm(bm_r, 0.20, 0.20, 3.05, (-18.32, 1.35, 1.52), mat_idx=1)
    _box_bm(bm_r, 0.25, 4.4, 4.4, (-21.8, 0.0, 2.2), mat_idx=1)
    _box_bm(bm_r, 3.6, 4.4, 0.18, (-20.2, 0.0, 4.35), mat_idx=1)
    _box_bm(bm_r, 3.6, 4.4, 0.10, (-20.2, 0.0, -0.05), mat_idx=0)
    for side in (-1.0, 1.0):
        _box_bm(bm_r, 3.3, 0.2, 4.4, (-20.2, side * 2.1, 2.2), mat_idx=1)
        _box_bm(bm_r, 0.2, 3.3, 4.6, (side * 2.4, -13.2, 2.3), mat_idx=1)
    _box_bm(bm_r, 3.70, 0.22, 0.26, (0.0, -11.32, 3.55), mat_idx=2)
    _box_bm(bm_r, 0.22, 0.20, 3.50, (-1.75, -11.32, 1.75), mat_idx=1)
    _box_bm(bm_r, 0.22, 0.20, 3.50, (1.75, -11.32, 1.75), mat_idx=1)
    _box_bm(bm_r, 5.0, 0.25, 4.6, (0.0, -14.8, 2.3), mat_idx=1)
    _box_bm(bm_r, 5.0, 3.6, 0.18, (0.0, -13.2, 4.55), mat_idx=1)
    _box_bm(bm_r, 5.0, 3.6, 0.10, (0.0, -13.2, -0.05), mat_idx=0)

    # Explicit world UVs on patterned ballroom carpet (2.4m repeat) & walls
    uv_r = bm_r.loops.layers.uv.new("UVMap")
    for f in bm_r.faces:
        if f.material_index == 0:
            for lp in f.loops:
                lp[uv_r].uv = (lp.vert.co.x / 2.4, lp.vert.co.y / 2.4)
        else:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for lp in f.loops:
                co = lp.vert.co
                if az >= ax and az >= ay:
                    lp[uv_r].uv = (co.x * 0.4, co.y * 0.4)
                elif ax >= ay:
                    lp[uv_r].uv = (co.y * 0.4, co.z * 0.4)
                else:
                    lp[uv_r].uv = (co.x * 0.4, co.z * 0.4)

    rmesh = bpy.data.meshes.new("Plenary_Ballroom_Shell")
    bm_r.to_mesh(rmesh)
    bm_r.free()
    for _m in [mats["carpet"], mats["ivory_wall"], mats["gold_band"], mats["ceiling_white"]]:
        rmesh.materials.append(_m)
    _link(bpy.data.objects.new("Plenary_Ballroom_Shell", rmesh), col)

    # 1b. Ceiling lamps (recessed downlights), 4 grand crystal chandeliers, wall sconces, overhead trusses & summit screens
    bm_fix = bmesh.new()
    # Mat idx: 0=truss_dark, 1=ceil_lamp, 2=crystal_glow, 3=gold_band, 4=summit_screen
    # 24 recessed circular ceiling downlight cans arrayed across coffer bays (z = 5.31m)
    for lx_c in (-15.0, -9.0, -3.0, 3.0, 9.0, 15.0):
        for ly_c in (-9.6, -5.2, 0.25, 5.75):
            if abs(lx_c) == 9.0 and ly_c == -5.2:
                continue  # a chandelier hangs here
            before_dl = set(bm_fix.verts)
            _lathe_bm(bm_fix, [(0.19, 5.29), (0.19, 5.32), (0.14, 5.32), (0.14, 5.30)], sides=12, mat_idx=0)
            _lathe_bm(bm_fix, [(0.135, 5.305), (0.01, 5.305)], sides=12, mat_idx=1, cap_bottom=True)
            for v in (set(bm_fix.verts) - before_dl):
                v.co.x += lx_c
                v.co.y += ly_c
    # 4 grand tiered crystal-and-champagne ballroom chandeliers in main bays
    for ch_x, ch_y in ((-9.0, -5.2), (9.0, -5.2), (-9.0, 4.55), (9.0, 4.55)):
        before_ch = set(bm_fix.verts)
        _lathe_bm(bm_fix, [(0.16, 5.32), (0.06, 5.20), (0.04, 4.55)], sides=12, mat_idx=3)
        for rad_tier, z_tier, h_tier in ((1.15, 4.98, 0.22), (0.86, 4.74, 0.22), (0.52, 4.52, 0.20)):
            _lathe_bm(bm_fix, [(rad_tier, z_tier), (rad_tier * 0.96, z_tier - h_tier), (rad_tier * 0.86, z_tier - h_tier), (rad_tier * 0.90, z_tier)], sides=20, mat_idx=2)
            _lathe_bm(bm_fix, [(rad_tier * 1.01, z_tier + 0.02), (rad_tier * 1.01, z_tier - 0.02)], sides=20, mat_idx=3)
        for v in (set(bm_fix.verts) - before_ch):
            v.co.x += ch_x
            v.co.y += ch_y
    # 2 slim matte-black overhead broadcast lighting trusses + studio spot cans
    for ty_tr in (-2.2, 2.2):
        for cy_t, cz_t in ((-0.13, 4.56), (0.13, 4.56), (-0.13, 4.82), (0.13, 4.82)):
            _box_bm(bm_fix, 22.0, 0.045, 0.045, (0.0, ty_tr + cy_t, cz_t), mat_idx=0)
        for k in range(56):
            x0, x1 = -11.0 + k * 22.0 / 56, -11.0 + (k + 1) * 22.0 / 56
            up = k % 2 == 0
            for a, b in (((-0.13, 4.56), (-0.13, 4.82)), ((0.13, 4.56), (0.13, 4.82)), ((-0.13, 4.56), (0.13, 4.56)), ((-0.13, 4.82), (0.13, 4.82))):
                (ya, za), (yb, zb) = (a, b) if up else (b, a)
                _strut_bm(bm_fix, (x0, ty_tr + ya, za), (x1, ty_tr + yb, zb), 0.011)
        for sx_tr in (-9.5, -5.0, 0.0, 5.0, 9.5):
            rod = 0.219 if sx_tr == 0.0 else 0.469
            _box_bm(bm_fix, 0.06, 0.06, rod, (sx_tr, ty_tr, 4.845 + rod / 2), mat_idx=0)
            _box_bm(bm_fix, 0.16, 0.22, 0.16, (sx_tr, ty_tr, 4.46), mat_idx=0)
            _box_bm(bm_fix, 0.12, 0.04, 0.12, (sx_tr, ty_tr + (0.12 if ty_tr < 0 else -0.12), 4.46), mat_idx=1)
    # Warm double-shade architectural wall sconces along West, East, and South pilasters
    for sy_sc in (-8.0, 8.0):
        for sx_w in (-1.0, 1.0):
            _box_bm(bm_fix, 0.08, 0.22, 0.42, (sx_w * 18.334, sy_sc, 2.55), mat_idx=3)
            _box_bm(bm_fix, 0.10, 0.14, 0.28, (sx_w * 18.25, sy_sc, 2.60), mat_idx=1)
    for sx_sc in (-13.1, -9.3, -5.5, 5.5, 9.3, 13.1):
        _box_bm(bm_fix, 0.22, 0.08, 0.42, (sx_sc, -11.334, 2.55), mat_idx=3)
        _box_bm(bm_fix, 0.14, 0.10, 0.28, (sx_sc, -11.25, 2.60), mat_idx=1)
    # 4 large wall-mounted widescreen summit broadcast displays (West & East walls) + 2 truss-hung repeater screens
    uv_fix = bm_fix.loops.layers.uv.new("UVMap")
    def _add_screen_panel(cx_s: float, cy_s: float, cz_s: float, w_s: float, h_s: float, facing: str) -> None:
        hw, hh = w_s * 0.5, h_s * 0.5
        if facing in ("+X", "-X"):
            sgn = 1.0 if facing == "+X" else -1.0
            _box_bm(bm_fix, 0.10, w_s + 0.14, h_s + 0.14, (cx_s - sgn * 0.05, cy_s, cz_s), mat_idx=0)
            fx = cx_s + sgn * 0.015
            pts_q = [(fx, cy_s - hw, cz_s - hh), (fx, cy_s + hw, cz_s - hh), (fx, cy_s + hw, cz_s + hh), (fx, cy_s - hw, cz_s + hh)]
            if facing == "-X":
                pts_q = [pts_q[1], pts_q[0], pts_q[3], pts_q[2]]
        else:
            sgn = 1.0 if facing == "+Y" else -1.0
            _box_bm(bm_fix, w_s + 0.14, 0.10, h_s + 0.14, (cx_s, cy_s - sgn * 0.05, cz_s), mat_idx=0)
            fy = cy_s + sgn * 0.015
            pts_q = [(cx_s - hw, fy, cz_s - hh), (cx_s + hw, fy, cz_s - hh), (cx_s + hw, fy, cz_s + hh), (cx_s - hw, fy, cz_s + hh)]
            if facing == "+Y":
                pts_q = [pts_q[1], pts_q[0], pts_q[3], pts_q[2]]
        vs = [bm_fix.verts.new(p) for p in pts_q]
        f = bm_fix.faces.new(vs)
        f.material_index = 4
        for lp, uv in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
            lp[uv_fix].uv = uv
    _add_screen_panel(-18.08, -4.8, 3.25, 3.80, 2.14, "+X")
    _add_screen_panel(-18.08,  4.8, 3.25, 3.80, 2.14, "+X")
    _add_screen_panel( 18.08, -4.8, 3.25, 3.80, 2.14, "-X")
    _add_screen_panel( 18.08,  4.8, 3.25, 3.80, 2.14, "-X")
    # Two pairs hang back to back from the south truss
    for sx_p in (-8.4, 8.4):
        _add_screen_panel(sx_p, -2.26, 3.80, 2.50, 1.40, "-Y")
        _add_screen_panel(sx_p, -2.05, 3.80, 2.50, 1.40, "+Y")

    fmesh_fix = bpy.data.meshes.new("Plenary_Ballroom_Fixtures")
    bm_fix.to_mesh(fmesh_fix)
    bm_fix.free()
    for _m in [mats["truss_dark"], mats["ceil_lamp"], mats["crystal_glow"], mats["gold_band"], mats["summit_screen"]]:
        fmesh_fix.materials.append(_m)
    _link(bpy.data.objects.new("Plenary_Ballroom_Fixtures", fmesh_fix), col)

    # 2. Curved Warm-Ivory G20 MIAMI 2026 Stage Wall (x = -5.85 .. +2.35, right seam lands cleanly behind seat 0)
    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    segs = 36
    w_stage = 8.20
    h_stage = 4.80
    x_center_stage = -1.75
    y_stage = 9.05

    def stage_xy(u_frac: float) -> tuple[float, float, float]:
        t = (u_frac - 0.5) * 2.0
        x = x_center_stage + t * (w_stage * 0.5)
        y = y_stage - 0.42 * (t ** 2)
        yaw = math.atan2(-0.84 * t, w_stage * 0.5)
        return x, y, yaw

    cols_v = []
    for i in range(segs + 1):
        uf = i / segs
        x, y, _ = stage_xy(uf)
        cols_v.append((bm_s.verts.new((x, y, 0.0)), bm_s.verts.new((x, y, h_stage)), uf))
    for i in range(segs):
        v0b, v0t, u0 = cols_v[i]
        v1b, v1t, u1 = cols_v[i + 1]
        f = bm_s.faces.new((v0b, v1b, v1t, v0t))
        f.material_index = 0
        f.smooth = True
        for loop, uv in zip(f.loops, [(u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0)]):
            loop[uv_s].uv = uv
    smesh = bpy.data.meshes.new("Plenary_Stage_Wall")
    bm_s.to_mesh(smesh)
    bm_s.free()
    smesh.materials.append(mats["stage_mat"])
    _link(bpy.data.objects.new("Plenary_Stage_Wall", smesh), col)

    def wall_y(x: float) -> float:
        return y_stage - 0.42 * ((x - x_center_stage) / (w_stage * 0.5)) ** 2

    def wall_yaw(x: float) -> float:
        return math.atan2(-0.84 * (x - x_center_stage) / (w_stage * 0.5), w_stage * 0.5)

    # 3. Ten raised stars on the lower band, 42 cm apart, lowest near the middle of the wall
    for i in range(10):
        x = 1.87 + (i - 9) * 0.4189
        z_star = 1.440 + 0.092 * (x + 0.03) ** 2
        _build_3d_faceted_star(col, f"Stage_Star_{i}", Vector((x, wall_y(x) - 0.028, z_star)), wall_yaw(x), 0.112, mats["star_pearl"], mats["star_shade"], mats["white_letters"])

    # 4. Raised letters and the G20 sign above them, both bent to the wall
    _add_3d_text(
        col, "Stage_Text_MIAMI2026", "MIAMI 2026", Vector((-1.259, 0.0, 2.727)),
        0.430, 0.022, mats["white_letters"], side_mat=mats["letters_side"], space_char=1.34, width=1.91,
    )
    text_obj = bpy.data.objects["Stage_Text_MIAMI2026"]
    to_world = text_obj.matrix_world.copy()
    for v in text_obj.data.vertices:
        q = to_world @ v.co
        q.y += wall_y(q.x) - 0.026
        v.co = to_world.inverted() @ q
    add_g20_sign(col, "Stage_Sign_G20", (-1.662, 3.124), 0.003166, wall_y, 0.045,
                 {"gold": mats["sign_gold"], "red": mats["sign_red"], "line": mats["sign_line"]}, FONT_SANS)

    # Plain oak base under the painted wall, white posts at both ends, and the two grooved columns with a grey sign
    bm_b = bmesh.new()
    for i in range(12):
        x0, x1 = (x_center_stage + w_stage * (q / 12.0 - 0.5) for q in (i, i + 1))
        pts_b = [(x0, wall_y(x0) - 0.030, 0.0), (x1, wall_y(x1) - 0.030, 0.0), (x1, wall_y(x1) - 0.030, 0.40), (x0, wall_y(x0) - 0.030, 0.40)]
        bm_b.faces.new([bm_b.verts.new(q) for q in pts_b]).material_index = 0
        lid = [(x0, wall_y(x0) - 0.030, 0.40), (x1, wall_y(x1) - 0.030, 0.40), (x1, wall_y(x1), 0.40), (x0, wall_y(x0), 0.40)]
        bm_b.faces.new([bm_b.verts.new(q) for q in lid]).material_index = 0
    col_w, col_y = 1.40, 8.57
    for side, cx in ((1.0, 3.045), (-1.0, -6.545)):
        _box_bm(bm_b, 0.205, 0.55, h_stage, (cx - side * 0.803, col_y + 0.205, h_stage * 0.5), mat_idx=1, bevel=0.006)
        grooves = (cx - 0.228, cx + 0.196)
        _box_bm(bm_b, col_w - 0.01, 0.30, h_stage, (cx, col_y + 0.162, h_stage * 0.5), mat_idx=3)
        _box_bm(bm_b, col_w, 0.012, h_stage - 2.548, (cx, col_y + 0.006, (h_stage + 2.548) * 0.5), mat_idx=2)
        edges = (cx - col_w * 0.5, grooves[0] - 0.022, grooves[0] + 0.022, grooves[1] - 0.022, grooves[1] + 0.022, cx + col_w * 0.5)
        for x0, x1 in zip(edges[::2], edges[1::2]):
            _box_bm(bm_b, x1 - x0, 0.012, 2.548, ((x0 + x1) * 0.5, col_y + 0.006, 1.274), mat_idx=2)
        add_g20_sign(col, f"Stage_Column_Sign_{'R' if side > 0 else 'L'}", (cx - 0.166, 2.852), 0.00104, lambda _x: col_y, 0.016,
                     {"gold": mats["sign_grey"], "red": mats["sign_grey"], "line": mats["sign_grey_line"]}, FONT_SANS)
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    uv_b = bm_b.loops.layers.uv.new("UVMap")
    for f in bm_b.faces:
        for lp in f.loops:
            lp[uv_b].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.5, lp.vert.co.z / h_stage)
    bmesh_b = bpy.data.meshes.new("Stage_G20_Column")
    bm_b.to_mesh(bmesh_b)
    bm_b.free()
    for _m in (mats["base_oak"], mats["ivory_wall"], mats["column_mat"], mats["sign_grey"]):
        bmesh_b.materials.append(_m)
    _link(bpy.data.objects.new("Stage_G20_Column", bmesh_b), col)

    # The same grey sign on the plain wall behind the south-east seats
    add_g20_sign(col, "Stage_Column_Sign_South", (4.10, 1.22), 0.00104, lambda _x: -11.374, 0.016,
                 {"gold": mats["sign_grey"], "red": mats["sign_grey"], "line": mats["sign_grey_line"]}, FONT_SANS, facing=1.0)

    # 6. Warm Medium-Grey Deeply Pleated Ballroom Curtains behind the flags (clear vertical light-and-shadow pleats.)
    def add_pleated_curtain(name: str, x0: float, x1: float, y_base: float) -> None:
        bm_c = bmesh.new()
        uv_c = bm_c.loops.layers.uv.new("UVMap")
        run = x1 - x0
        n_x = int(run / 0.018)
        n_z = 3
        grid = []
        for iz in range(n_z + 1):
            v = iz / n_z
            z = v * 5.05
            row = []
            for ix in range(n_x + 1):
                t = ix / n_x
                x = x0 + t * run
                # Soft pleats 16 cm apart, never quite even, a little deeper toward the floor
                pleat = x / 0.16 + (1.6 * math.sin(x * 2.3) + 1.1 * math.sin(x * 5.1 + 0.25 * z)) / TAU
                s1 = math.sin(pleat * TAU)
                y = y_base + (0.040 + 0.010 * math.sin(x * 3.7)) * (1.12 - 0.12 * v) * s1 + 0.02 * math.sin(x * 1.3)
                row.append((bm_c.verts.new((x, y, z)), pleat, z / 0.64))
            grid.append(row)
        for iz in range(n_z):
            for ix in range(n_x):
                v00, u00, w00 = grid[iz][ix]
                v10, u10, w10 = grid[iz][ix + 1]
                v11, u11, w11 = grid[iz + 1][ix + 1]
                v01, u01, w01 = grid[iz + 1][ix]
                f = bm_c.faces.new((v00, v10, v11, v01))
                f.material_index = 0
                f.smooth = True
                for loop, uv in zip(f.loops, [(u00, w00), (u10, w10), (u11, w11), (u01, w01)]):
                    loop[uv_c].uv = uv
        mesh_c = bpy.data.meshes.new(name)
        bm_c.to_mesh(mesh_c)
        bm_c.free()
        mesh_c.materials.append(mats["curtain_taupe"])
        _link(bpy.data.objects.new(name, mesh_c), col)

    add_pleated_curtain("Curtain_Right_Bay", 3.72, 17.8, 9.35)
    add_pleated_curtain("Curtain_Left_Bay", -17.8, -7.22, 9.35)

    # 7. 23 Organic Gravity-Draped National Flags with deep natural cloth creases on gold-tipped brass poles.
    def add_draped_flag(name: str, x: float, y: float, code: str) -> None:
        bm_f = bmesh.new()
        uv_f = bm_f.loops.layers.uv.new("UVMap")
        pole_h = 2.80
        _lathe_bm(bm_f, [
            (0.16, 0.0), (0.15, 0.045), (0.10, 0.09), (0.020, 0.13),
            (0.014, pole_h), (0.019, pole_h + 0.03), (0.010, pole_h + 0.07),
            (0.021, pole_h + 0.13), (0.011, pole_h + 0.21), (0.002, pole_h + 0.30),
        ], sides=12, mat_idx=0, cap_bottom=True, cap_top=True)

        # The cloth hangs from its upper hoist corner and wraps the pole as a cone. a is the angle between the fly
        # (0) and the hoist (90 degrees), r the distance from that corner, 32 degrees faces the room
        nx, nz = 52, 22
        hoist, fly = FLAG_HOIST, FLAG_FLY
        grid = []
        for iz in range(nz + 1):
            row = []
            for ix in range(nx + 1):
                a = math.radians(90.0 * ix / nx)
                r = iz / nz * min(fly / max(math.cos(a), 1e-6), hoist / max(math.sin(a), 1e-6))
                turn = (math.radians(32.0) - a) * 6.3
                wide = 0.030 + 0.195 * math.tanh(1.02 * r)
                wide *= 1.0 - 0.35 * max(0.0, abs(turn) - math.pi) / math.pi
                crease = float(_flag_crease(a, r, FLAG_PHASE[code]))
                fx = wide * math.sin(turn) * (1.0 - 0.14 * crease)
                fy = -(0.62 * wide * math.cos(turn)) * (1.0 - 0.62 * crease)
                row.append((bm_f.verts.new((fx, fy, pole_h - 0.01 - 0.985 * r)), r * math.cos(a) / fly, 1.0 - r * math.sin(a) / hoist))
            grid.append(row)
        for iz in range(nz):
            for ix in range(nx):
                ring = [grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]]
                f = bm_f.faces.new([q[0] for q in ring])
                f.material_index = 1
                f.smooth = True
                for loop, q in zip(f.loops, ring):
                    loop[uv_f].uv = (q[1], q[2])

        fmesh = bpy.data.meshes.new(name)
        bm_f.to_mesh(fmesh)
        bm_f.free()
        fmesh.materials.append(mats["brass_pole"])
        fmesh.materials.append(mats.get(f"flag_{code}", mats["curtain_taupe"]))
        obj = bpy.data.objects.new(name, fmesh)
        obj.location = (x, y, 0.0)
        _link(obj, col)

    for i, code in enumerate(RIGHT_FLAG_CODES):
        add_draped_flag(f"Flag_Right_{i}_{code}", 4.07 + i * FLAG_STEP, 8.78 - i * 0.02, code)
    for i, code in enumerate(LEFT_FLAG_CODES):
        add_draped_flag(f"Flag_Left_{i}_{code}", -7.57 - i * FLAG_STEP, 8.78 - i * 0.02, code)


def _populate_seating_and_props(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[tuple[Vector, float, int]]:
    """Place all 39 smooth cream leather armchairs, aides' chairs, and tabletop summit stations along the oval."""
    chair_mesh = _create_cream_armchair_mesh(mats)
    rx, ry = 12.0, 5.8
    angles = _seat_angles(rx, ry, 39, SEAT_START_ANGLE)
    seat_records: list[tuple[Vector, float, int]] = []

    for k, a in enumerate(angles):
        ca, sa = math.cos(a), math.sin(a)
        nx, ny = ca / rx, sa / ry
        nl = math.hypot(nx, ny)
        nx /= nl
        ny /= nl
        # No second row where the press riser starts right behind the leaders
        aide = 4 <= k <= 37 and not behind_riser(HALL_SCALE * (rx * ca + nx * 2.15), HALL_SCALE * (ry * sa + ny * 2.15), 0.45)
        yaw_in = math.atan2(-ny, -nx) - math.pi / 2.0
        ox, oy = rx * ca, ry * sa

        # Leader's smooth cream leather executive armchair
        ch = bpy.data.objects.new(f"Chair_Leader_{k}", chair_mesh)
        ch.location = (ox + nx * 0.54, oy + ny * 0.54, 0.0)
        ch.rotation_euler = (0.0, 0.0, yaw_in)
        _link(ch, col)

        # Second-row aide chair + slim walnut briefing console behind side/south delegates (north stage aisle stays clear)
        if aide:
            ach = bpy.data.objects.new(f"Chair_Aide_{k}", chair_mesh)
            ach.location = (ox + nx * 2.15, oy + ny * 2.15, 0.0)
            ach.rotation_euler = (0.0, 0.0, yaw_in)
            ach.scale = (0.86, 0.86, 0.88)
            _link(ach, col)
            bm_ad = bmesh.new()
            _box_bm(bm_ad, 0.78, 0.34, 0.04, (0.0, 0.0, 0.70), mat_idx=0, bevel=0.008)
            _box_bm(bm_ad, 0.05, 0.28, 0.68, (-0.34, 0.0, 0.34), mat_idx=1)
            _box_bm(bm_ad, 0.05, 0.28, 0.68, ( 0.34, 0.0, 0.34), mat_idx=1)
            _box_bm(bm_ad, 0.26, 0.20, 0.012, (0.0, -0.02, 0.726), mat_idx=2)
            am = bpy.data.meshes.new(f"AideDesk_{k}")
            bm_ad.to_mesh(am)
            bm_ad.free()
            for _m in (mats["walnut"], mats["walnut_dark"], mats["paper_white"]):
                am.materials.append(_m)
            ado = bpy.data.objects.new(f"AideDesk_{k}", am)
            ado.location = (ox + nx * 1.56, oy + ny * 1.56, 0.0)
            ado.rotation_euler = (0.0, 0.0, yaw_in)
            _link(ado, col)

        plate_idx = SEAT_PLATE_INDICES[k % len(SEAT_PLATE_INDICES)]
        # Authentic per-seat props: UK/China/US/Turkiye (hero broadcast row) match the main TV view (seat 1 has the white tumbler,
        # clean walnut tabletop without cobalt bottles blocking faces); Italy & delegate seats match the TV pictures (2 cobalt bottles + cup).
        is_hero_north = plate_idx in (0, 1, 2, 3)
        pmesh = _create_seat_props_mesh(
            f"SeatProps_{k}",
            plate_idx,
            mats,
            with_white_tumbler=(plate_idx == 1),
            with_bottles_and_cup=(not is_hero_north),
        )
        po = bpy.data.objects.new(f"SeatProps_{k}", pmesh)
        po.location = (ox - nx * 0.54, oy - ny * 0.54, 0.75)
        po.rotation_euler = (0.0, 0.0, yaw_in)
        _link(po, col)
        seat_records.append((Vector((ox, oy, 0.75)), yaw_in, plate_idx))
    return seat_records


def _setup_warm_ballroom_lighting(scene: bpy.types.Scene) -> None:
    """Calibrated physical summit broadcast ballroom lighting (SHARED by Cycles GT & GI lightmap bake!):
      - Focused warm blush-pink overhead pool on MIAMI 2026 logo ([224,195,191] -> gentle falloff to [193,161,158] at seam!)
      - Warm rosy column wash ([192,164,159]), rich taupe pleated curtain (~106), vivid full-color KR/MX/NL flags,
        crisp white MIAMI 2026 letters, royal sapphire readable plates (~58), cream chairs (~190), dark glossy walnut (~72).
    """
    world = bpy.data.worlds.new("Plenary_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.95, 0.90, 1.0)
    bg.inputs["Strength"].default_value = 0.08

    def add_spot(name: str, loc: tuple[float, float, float], tgt: tuple[float, float, float], energy: float, rgb: tuple[float, float, float], deg: float, blend: float, rad: float = 0.65) -> None:
        ld = bpy.data.lights.new(name, type="SPOT")
        ld.energy = energy
        ld.color = rgb
        ld.spot_size = math.radians(deg)
        ld.spot_blend = blend
        ld.shadow_soft_size = rad
        lo = bpy.data.objects.new(name, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    def add_area(name: str, loc: tuple[float, float, float], tgt: tuple[float, float, float], sx: float, sy: float, energy: float, rgb: tuple[float, float, float]) -> None:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = sx, sy
        ld.energy = energy
        ld.color = rgb
        lo = bpy.data.objects.new(name, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    # 1. Wide warm blush-pink stage wash peaking at MIAMI 2026 logo (~200) and falling softly (~15%) across right half (~174).
    add_spot("GI_Logo_Spot", (-1.40, 4.45, 3.95), (-1.40, 9.00, 2.05), 1400.0, (1.0, 0.72, 0.70), 102.0, 0.92, rad=0.95)
    # 2. Gentle right-stage blush wash so wall_midR (~182) & wall_farR (~172) stay luminous pink-cream (NOT dark brown.)
    add_spot("GI_Stage_Right", (1.25, 4.55, 3.95), (1.30, 9.00, 2.05), 620.0, (1.0, 0.72, 0.70), 92.0, 0.92, rad=0.90)
    # 3. Left-wall blush fill keeping far-left bright (~192)
    add_spot("GI_Left_Wash", (-4.40, 4.65, 3.95), (-4.10, 9.00, 1.75), 760.0, (1.0, 0.74, 0.72), 86.0, 0.90, rad=0.85)
    # 4. Wide vertical G20 pillar wash (top ~170 -> mid ~162, even warm rose-cream.)
    add_spot("GI_Pillar_Spot", (3.10, 5.20, 4.15), (3.08, 8.75, 2.15), 345.0, (1.0, 0.72, 0.69), 64.0, 0.84, rad=0.60)
    # 5. Overhead delegate-row warm broadcast lights -> warm cream chairs (~190), vivid blue plates (~62) & bright walnut lip.
    for sx_s in (-1.3, 0.35, 2.0):
        add_spot(f"GI_Seat_Spot_{sx_s}", (sx_s, 5.10, 3.65), (sx_s, 6.00, 0.74), 280.0, (1.0, 0.91, 0.86), 78.0, 0.88, rad=0.65)
    # 6. Wide front press fill illuminating walnut apron (~68 with clear wood grain!), bullnose edge (~110) & crisp blue plates.
    add_area("GI_Front_Press_Fill", (0.35, 1.65, 1.48), (0.35, 5.35, 0.52), 7.2, 1.4, 150.0, (1.0, 0.88, 0.83))
    # 7. Dedicated flags & pleated taupe curtain overhead/front wash (curtain ~106 with crisp folds + vivid KR/MX/NL flags.)
    add_spot("GI_Flags_Front", (4.70, 4.65, 3.55), (4.65, 8.85, 1.85), 520.0, (1.0, 0.92, 0.89), 56.0, 0.82, rad=0.55)
    add_spot("GI_Curtain_Graze", (5.10, 7.65, 4.55), (5.10, 9.35, 2.25), 340.0, (1.0, 0.82, 0.78), 68.0, 0.84, rad=0.50)
    # 8. Soft ballroom ring fill for south/east/west delegate seats
    add_area("GI_Room_Fill", (0.0, -4.5, 4.5), (0.0, -5.0, 0.5), 14.0, 8.0, 420.0, (1.0, 0.95, 0.90))
    # 9. Key and wall wash for the south-west seats and the press riser behind them
    add_area("GI_Corner_Key", (-8.4, 0.5, 4.3), (-11.5, -2.3, 1.1), 2.6, 1.6, 55.0, (1.0, 0.90, 0.84))
    add_area("GI_Riser_Wash", (-9.6, -0.6, 4.5), (-12.8, -3.8, 1.2), 5.0, 0.8, 95.0, (1.0, 0.90, 0.84))
    # 10. The chandeliers and wall lamps light the white ceiling evenly from below
    add_area("GI_Ceiling_Up", (0.0, 0.0, 4.35), (0.0, 0.01, 5.35), 30.0, 20.0, 950.0, (1.0, 0.95, 0.89))


def _configure_cycles(scene: bpy.types.Scene, samples: int = 96) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.40


def _create_camera(scene: bpy.types.Scene, name: str, pos: tuple[float, float, float], target: tuple[float, float, float], lens_mm: float) -> bpy.types.Object:
    cd = bpy.data.cameras.new(name)
    cd.lens = lens_mm
    cd.sensor_width = 36.0
    cd.clip_start = 0.1
    cd.clip_end = 200.0
    co = bpy.data.objects.new(name, cd)
    co.location = hall_point(pos)
    co.rotation_euler = (hall_point(target) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    return co


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    mats = _build_plenary_materials()
    col = bpy.data.collections.new("Venue_PlenaryHall")
    scene.collection.children.link(col)

    _build_oval_tables(col, mats)
    _build_stage_wall_and_room(col, mats)
    seat_records = _populate_seating_and_props(col, mats)
    to_real_size(col)
    build_press_riser(col, mats)
    _setup_warm_ballroom_lighting(scene)
    lights_to_real_size(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT} | objects={len(bpy.data.objects)}")

    if os.environ.get("RENDER_CYCLES") != "1":
        return

    samples = int(os.environ.get("SAMPLES", "80"))
    _configure_cycles(scene, samples=samples)

    # Render 1: Exact Eye-Level summit Broadcast View (UK left, CHINA center, US right, G20 column + KR/MX/NL flags right.)
    cam_eye = _create_camera(scene, "Cam_Plenary_Eye", (0.4101, -2.7675, 1.4026), (0.8111, 7.2203, 1.1149), 52.0)
    scene.camera = cam_eye
    out_eye = os.path.join(RENDERS_DIR, "plenary-eye-cycles.png")
    scene.render.filepath = out_eye
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out_eye)

    if os.environ.get("RENDER_EYE_ONLY") == "1":
        return

    # Render 2: Delegate Seat Close-Up (ITALY plate, 2 cobalt Saratoga bottles, porcelain cup, red-LED mic, double gold-band wall.)
    italy_rec = next((r for r in seat_records if r[2] == 14), seat_records[13])
    it_pos, it_yaw, _ = italy_rec
    # Local +Y is inward direction toward table center
    in_dir = Vector((-math.sin(it_yaw), math.cos(it_yaw), 0.0))
    cam_it_pos = it_pos + in_dir * 3.1 + Vector((0.0, 0.0, 0.36))
    cam_it_tgt = it_pos - in_dir * 0.20 + Vector((0.0, 0.0, 0.20))
    cam_it = _create_camera(scene, "Cam_Plenary_Italy_Close", tuple(cam_it_pos), tuple(cam_it_tgt), 78.0)
    scene.camera = cam_it
    out_it = os.path.join(RENDERS_DIR, "plenary-italy-cycles.png")
    scene.render.filepath = out_it
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out_it)

    # Render 3: Wide Press-Riser Overview of the 39-seat Plenary Hall
    cam_wide = _create_camera(scene, "Cam_Plenary_Wide", (-7.8, -8.6, 2.35), (0.8, 3.2, 1.15), 28.0)
    scene.camera = cam_wide
    out_wide = os.path.join(RENDERS_DIR, "plenary-wide-cycles.png")
    scene.render.filepath = out_wide
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out_wide)


if __name__ == "__main__":
    main()
