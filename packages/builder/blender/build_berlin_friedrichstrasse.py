"""Builds the inside of Berlin Friedrichstraße station from its measured shapes and bakes its sky light and lamp light."""
import os
import sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from berlin_friedrichstrasse_base import build_base
from berlin_friedrichstrasse_fittings import build_banners, build_furniture, build_islands, build_lamps
from berlin_friedrichstrasse_hall import SWATCHES, build_platforms, build_shed, build_stairs, build_tracks, build_wires
from berlin_friedrichstrasse_plan import Kit
from station_bake_utils import bake_station_dual_lightmaps
from station_pbr_maps import _fbm as smooth_noise, height_to_normal, make_pbr_material, save_image

OUT = os.environ.get("STATION_OUT", "/tmp/berlin_friedrichstrasse_bake")
TEX = os.path.join(OUT, "tex")
# How strongly the lamps count by day beside the sky.
DAY_LAMP_SHARE = 0.71


def _fbm(size: int, seed: int, octaves) -> np.ndarray:
    """Smooth noise around a half."""
    return np.clip(0.5 + 0.36 * smooth_noise(size, seed, octaves), 0.0, 1.0)


def picture(name: str, rgb: np.ndarray) -> bpy.types.Image:
    out = np.ones((*rgb.shape[:2], 4), dtype=np.float32)
    out[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    return save_image(name, out, TEX, "sRGB")


def grey(name: str, value: np.ndarray) -> bpy.types.Image:
    return save_image(name, np.dstack([np.clip(value, 0.0, 1.0)] * 3 + [np.ones_like(value)]).astype(np.float32), TEX, "Non-Color")


def slab_field(h: int, w: int, rows: int, cols: int, seed: int):
    """Tone of each slab, joint lines and a height field for a floor of `rows` by `cols` slabs."""
    yy, xx = np.mgrid[0:h, 0:w]
    tone = np.random.default_rng(seed).uniform(-0.022, 0.022, size=(rows, cols))[yy * rows // h, xx * cols // w]
    joint = ((yy * rows % h) < rows * 1.6) | ((xx * cols % w) < cols * 1.6)
    return tone.astype(np.float32), joint


def slab_maps():
    """Pale sandstone-coloured slabs of 50 by 60 cm, worn, with dark joints: 3 by 3 m."""
    n = 1024
    tone, joint = slab_field(n, n, 5, 6, 3)
    wear = _fbm(n, 5, ((4, 0.4), (12, 0.3), (64, 0.3)))
    grain = np.random.default_rng(6).normal(0, 0.012, (n, n)).astype(np.float32)
    base = 0.58 + tone + (wear - 0.5) * 0.10 + grain
    rgb = np.dstack([base, base * 0.975, base * 0.93])
    rgb[joint] *= 0.70
    return picture("FriedSlabs_D", rgb), grey("FriedSlabs_R", np.where(joint, 0.85, 0.46 + (wear - 0.5) * 0.25)), save_image("FriedSlabs_N", height_to_normal(np.where(joint, 0.3, 0.8).astype(np.float32), 0.8), TEX, "Non-Color")


def edge_maps():
    """The outer metre of a platform, 4.5 m long: pale and dark blocks in turn, slabs, and the dark band to walk behind."""
    h, w = 1024, 1024
    yy, xx = np.mgrid[0:h, 0:w]
    d, along = yy / h * 1.13, xx / w * 4.5
    wear = _fbm(1024, 8, ((6, 0.5), (48, 0.5)))
    base = 0.57 + (wear - 0.5) * 0.12
    rgb = np.dstack([base, base * 0.975, base * 0.93])
    dark = np.dstack([base * 0.76, base * 0.74, base * 0.71])
    blocks = (d < 0.30) & ((along % 2.25) < 1.12)
    band = d > 0.83
    rgb[blocks | band] = dark[blocks | band]
    rgb[band] *= 1.12
    joint = (np.abs(d - 0.30) < 0.005) | (np.abs(d - 0.83) < 0.005) | ((d < 0.30) & (((along % 1.125) < 0.012))) | ((d >= 0.30) & (d < 0.83) & ((along % 0.5) < 0.011))
    rgb[joint] *= 0.62
    return picture("FriedEdge_D", rgb), grey("FriedEdge_R", np.where(joint, 0.85, 0.5))


def concrete_maps():
    """Old dark cast concrete in blocks of 60 cm, with soot running down."""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n]
    wear = _fbm(n, 21, ((4, 0.4), (16, 0.35), (64, 0.25)))
    val = 0.48 + (wear - 0.5) * 0.18
    joint = (xx * 4 % n) < 8
    val = np.where(joint, val * 0.7, val)
    return picture("FriedConcrete_D", np.dstack([val, val * 0.99, val * 0.97])), save_image("FriedConcrete_N", height_to_normal(np.where(joint, 0.4, 0.75).astype(np.float32) + (wear - 0.5) * 0.4, 1.0), TEX, "Non-Color")


def bed_maps():
    """The track between its rails: dark sleepers every 60 cm in dark, oiled stones."""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n]
    stones = _fbm(n, 31, ((48, 0.5), (96, 0.5)))
    val = 0.17 + (stones - 0.5) * 0.16
    sleeper = ((xx * 4 / n) % 1.0) < 0.42
    val = np.where(sleeper, 0.21 + (_fbm(n, 32, ((8, 0.5), (64, 0.5))) - 0.5) * 0.08, val)
    return picture("FriedBed_D", np.dstack([val, val * 0.92, val * 0.84])), save_image("FriedBed_N", height_to_normal(np.where(sleeper, 0.7, stones * 0.7).astype(np.float32), 1.6), TEX, "Non-Color")


def board_maps():
    """Grey painted roof boards, 15 cm wide, that run along the hall."""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n]
    tone = np.random.default_rng(41).uniform(-0.03, 0.03, 16)[yy * 16 // n]
    wear = _fbm(n, 42, ((4, 0.5), (24, 0.5)))
    val = 0.63 + tone + (wear - 0.5) * 0.12
    val = np.where((yy * 16 % n) < 40, val * 0.72, val)
    return picture("FriedBoards_D", np.dstack([val, val * 0.995, val * 0.98]))


def pane_map(name: str, warm: bool):
    """Four bays of roof lights, 26 wired panes each: from the edge (below) to the ridge. The old panes went amber."""
    w, h = 1024, 256
    yy, xx = np.mgrid[0:h, 0:w]
    f, pane = yy / h, xx * 104 // w
    rng = np.random.default_rng(51)
    row = np.minimum((f * 2.98).astype(int), 2)
    old = rng.uniform(-0.05, 0.05, (3, 104))[row, pane] + rng.uniform(-0.26, 0.26, (3, 16))[row, pane * 2 // 13]
    amber = np.clip(0.78 - f * 0.72 + old * 1.5, 0.05, 0.95) if warm else np.clip(0.10 + old * 0.3, 0.0, 0.2)
    dirt = _fbm(1024, 52, ((12, 0.5), (48, 0.5)))[:h, :]
    light = (0.90 + (dirt - 0.5) * 0.16) * (1.0 - 0.14 * amber)
    cold, gold = np.array([0.90, 0.96, 1.0]), np.array([1.0, 0.85, 0.62])
    rgb = (cold[None, None] * (1 - amber[..., None]) + gold[None, None] * amber[..., None]) * light[..., None]
    # The bars are soft at their sides, so that they stay lines far off.
    bar = np.abs((xx * 104 / w + 0.5) % 1.0 - 0.5)
    rgb *= 1.0 - 0.55 * np.clip(1.6 - bar / 0.09, 0.0, 1.0)[..., None]
    for cut in (0.47, 0.98):
        rgb[np.abs(f - cut) < 0.012] *= 0.2
    return picture(name, rgb)


def glowing(mat: bpy.types.Material, img: bpy.types.Image) -> bpy.types.Material:
    nt = mat.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Emission Color"])
    return mat


def stone_maps():
    """The brown stone of the ground floor, in courses of half a metre: 3 by 3 m."""
    n = 512
    tone, joint = slab_field(n, n, 6, 3, 71)
    wear = _fbm(n, 72, ((4, 0.5), (32, 0.5)))
    val = 0.40 + tone * 0.6 + (wear - 0.5) * 0.10
    val = np.where(joint, val * 0.85, val)
    return picture("FriedStone_D", np.dstack([val, val * 0.90, val * 0.87]))


def window_map(lit: bool):
    """Four tall windows of the ground floor side by side: dark glass, a pale rail at a third of the height, a door leaf."""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n]
    f, s = yy / n, (xx * 4 / n) % 1.0
    tone = np.random.default_rng(81).uniform(0.5, 1.0, 4)[xx * 4 // n]
    bar = (s < 0.05) | (s > 0.95) | (np.abs(f - 0.36) < 0.012) | (np.abs(f - 0.68) < 0.008) | (np.abs(s - 0.5) < 0.02)
    rail = (np.abs(f - 0.42) < 0.045) & ~bar
    if lit:
        warm = tone * (0.35 + 0.65 * np.clip(1.4 - np.abs(f - 0.55) * 2.0, 0.0, 1.0)) * np.where(f > 0.36, 1.0, 0.7)
        return picture("FriedBaseWindow_E", np.where(bar, 0.0, warm)[..., None] * np.array([1.0, 0.86, 0.62]))
    val = np.where(bar, 0.17, np.where(rail, 0.52, 0.07 + 0.05 * tone))
    return picture("FriedBaseWindow_D", np.dstack([val, val, val]))


def hall_glow() -> bpy.types.Image:
    """The light of the hall in its panes, as the street sees it after dark: 24 by 5 of them, warmer near the platform."""
    h, w = 128, 512
    yy, xx = np.mgrid[0:h, 0:w]
    pane = np.random.default_rng(91).uniform(0.75, 1.0, (5, 24))[yy * 5 // h, xx * 24 // w]
    bar = (np.abs((xx * 24 / w + 0.5) % 1.0 - 0.5) < 0.05) | (np.abs((yy * 5 / h + 0.5) % 1.0 - 0.5) < 0.04)
    return picture("FriedNetOut_E", np.where(bar, 0.12, pane)[..., None] * np.array([1.0, 0.84, 0.60]))


def pane_net(mat: bpy.types.Material, name: str, glass, bars, clear: tuple[float, float]) -> bpy.types.Material:
    """The net of small panes of the glazed walls, 24 by 5, whose thin bars stay whole far off. `clear`: how much glass and bars cover."""
    h, w = 512, 1024
    yy, xx = np.mgrid[0:h, 0:w]
    dirt = _fbm(w, 61, ((12, 0.5), (64, 0.5)))[:h, :]
    pane = np.random.default_rng(62).uniform(-0.06, 0.06, (5, 24))[yy * 5 // h, xx * 24 // w]
    bar = (np.abs((xx * 24 / w + 0.5) % 1.0 - 0.5) < 0.045) | (np.abs((yy * 5 / h + 0.5) % 1.0 - 0.5) < 0.026)
    out = np.ones((h, w, 4), dtype=np.float32)
    shade = 1.0 + pane + (dirt - 0.5) * 0.25
    out[:, :, :3] = np.where(bar[..., None], np.array(bars), shade[..., None] * np.array(glass))
    out[:, :, 3] = np.where(bar, clear[1], clear[0] * shade)
    nt, bsdf = mat.node_tree, mat.node_tree.nodes["Principled BSDF"]
    tex, part = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeMath")
    tex.image = save_image(name, np.clip(out, 0.0, 1.0), TEX, "sRGB")
    part.operation, part.inputs[1].default_value = "MULTIPLY", 0.8
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], part.inputs[0])
    nt.links.new(part.outputs["Value"], bsdf.inputs["Alpha"])
    return mat


def materials() -> dict[str, bpy.types.Material]:
    plain = lambda name, colour, rough, metal=0.0, **more: make_pbr_material("Fried" + name, base_color=colour, roughness=rough, metallic=metal, **more)
    slabs, edge, concrete, bed = slab_maps(), edge_maps(), concrete_maps(), bed_maps()
    swatch = np.full((256, 256, 3), 0.5, dtype=np.float32)  # No black: the bake divides the light by the colour that it meets.
    for i, paint in enumerate(SWATCHES):
        swatch[:, i * 8:i * 8 + 8] = [int(paint[k:k + 2], 16) / 255 for k in (0, 2, 4)]
    return {
        "slabs": make_pbr_material("FriedSlabs", *slabs, normal_strength=0.5),
        "edge": make_pbr_material("FriedEdge", *edge),
        "concrete": make_pbr_material("FriedConcrete", concrete[0], None, concrete[1], roughness=0.86),
        "bed": make_pbr_material("FriedBed", bed[0], None, bed[1], roughness=0.92),
        "boards": make_pbr_material("FriedBoards", board_maps(), roughness=0.8),
        "steel": plain("Steel", (0.085, 0.088, 0.088), 0.55, 0.1),
        "iron": plain("Iron_dark", (0.064, 0.066, 0.066), 0.55, 0.1),
        "rail": plain("Rail", (0.075, 0.060, 0.050), 0.8, 0.1),
        "hood": plain("Hood", (0.36, 0.31, 0.24), 0.7),
        "railtop": plain("RailTop", (0.27, 0.27, 0.28), 0.32, 0.7),
        "inox": plain("Inox", (0.27, 0.27, 0.265), 0.36, 0.55),
        "mast": plain("Mast", (0.21, 0.22, 0.225), 0.5, 0.2),
        "seat": plain("Seat", (0.16, 0.17, 0.18), 0.5, 0.3),
        "tread": plain("Tread", (0.36, 0.33, 0.28), 0.7),
        "nosing": plain("Nosing", (0.66, 0.63, 0.55), 0.6),
        "well": plain("Well", (0.40, 0.375, 0.32), 0.45, 0.15),
        "paint": make_pbr_material("FriedPaint", picture("FriedPaint_D", swatch), roughness=0.45),
        "clothwhite": plain("Cloth_led", (0.62, 0.63, 0.64), 0.8),
        "signink": plain("SignInk_led", (0.02, 0.035, 0.09), 0.6),
        "signblue": plain("SignBlue_led", (0.012, 0.020, 0.12), 0.4, emission_color=(0.030, 0.045, 0.36), emission_strength=0.75),
        "signwhite": plain("SignWhite", (0.9, 0.9, 0.9), 0.4, emission_color=(0.95, 0.96, 1.0), emission_strength=0.9),
        "panel": plain("Panel_led", (0.9, 0.9, 0.88), 0.4, emission_color=(1.0, 0.99, 0.96), emission_strength=0.9),
        "lamp": plain("Lamp_Glow", (1.0, 0.94, 0.8), 0.4, emission_color=(1.0, 0.9, 0.7), emission_strength=2.4),
        "tube": plain("Tube_Glow", (1.0, 0.9, 0.7), 0.4, emission_color=(1.0, 0.86, 0.55), emission_strength=2.8),
        "warmroof": glowing(plain("DaylightGlass_Warm", (0.05, 0.05, 0.05), 0.4, emission_color=(1, 1, 1), emission_strength=1.0), pane_map("FriedWarmPanes", True)),
        "coolroof": glowing(plain("DaylightGlass_Cool", (0.05, 0.05, 0.05), 0.4, emission_color=(1, 1, 1), emission_strength=1.0), pane_map("FriedCoolPanes", False)),
        "sideglass": pane_net(plain("Side_Glass", (0.6, 0.64, 0.67), 0.12, alpha=0.8), "FriedNet_D", (0.76, 0.79, 0.80), (0.10, 0.10, 0.10), (0.34, 1.0)),
        # From the street the glass is dark: only its outer side shows this one.
        "outglass": glowing(pane_net(plain("Side_Glass_Oneway", (0.2, 0.2, 0.2), 0.62, alpha=0.8, emission_color=(1, 1, 1), emission_strength=0.12), "FriedNetOut_D", (0.13, 0.14, 0.13), (0.24, 0.26, 0.25), (0.86, 1.0)), hall_glow()),
        "stone": make_pbr_material("FriedStone_Exterior", stone_maps(), roughness=0.85),
        "basewindow": glowing(make_pbr_material("FriedBaseWindow", window_map(False), roughness=0.3, emission_color=(1, 1, 1), emission_strength=0.16), window_map(True)),
        "balustrade": plain("Balustrade_Clear_led", (0.24, 0.32, 0.27), 0.4, alpha=0.26),
        "liftglass": plain("Lift_Clear_led", (0.10, 0.14, 0.12), 0.4, alpha=0.36),
    }


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(TEX, exist_ok=True)
    col = bpy.data.collections.new("Station_BerlinFriedrichstrasse")
    bpy.context.scene.collection.children.link(col)
    kit, lamps = Kit(), []
    build_shed(kit)
    build_platforms(kit)
    build_tracks(kit)
    build_wires(kit)
    build_stairs(kit, lamps)
    build_base(kit)
    build_islands(kit)
    build_furniture(kit)
    build_banners(kit)
    night_lamps = list(lamps)
    build_lamps(kit, lamps, night_lamps)
    mats = materials()
    mats["outglass"].use_backface_culling = True
    kit.link(col, mats)
    clear = [mats[k] for k in ("warmroof", "coolroof", "sideglass", "outglass", "balustrade", "liftglass")]
    bake_station_dual_lightmaps(
        col=col, glass_mats=clear, lamp_specs=night_lamps, out_dir=os.path.join(OUT, "lm"), prefix="Fried",
        res=int(os.environ.get("STATION_RES", "2048")), samples=int(os.environ.get("STATION_SAMPLES", "512")),
        sky_strength=1.15, sky_tint=(1.0, 0.985, 0.955), night_sky_strength=0.05, night_sky_tint=(0.78, 0.84, 0.96), lift=(1.45, 2.0), day_lamps=(lamps, DAY_LAMP_SHARE),
    )
    root = bpy.data.objects.new("Station_BerlinFriedrichstrasse", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in list(col.objects):
        obj.parent = root
    raw = os.path.join(OUT, "berlin-friedrichstrasse-raw.glb")
    bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", export_image_format="WEBP", export_image_quality=86, export_yup=True,
                              export_apply=True, export_normals=True, export_texcoords=True, export_materials="EXPORT")
    print(f"Exported {raw}: {os.path.getsize(raw) / 1e6:.2f} MB, {sum(len(o.data.polygons) for o in col.objects if o.type == 'MESH')} faces")


if __name__ == "__main__":
    main()
