"""Builds the inside of Berlin Friedrichstraße station from its measured shapes and bakes its sky light and lamp light."""
import os
import sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from berlin_friedrichstrasse_base import build_base
from berlin_friedrichstrasse_fittings import build_banners, build_furniture, build_islands, build_lamps
from berlin_friedrichstrasse_hall import BEDS, HOODS, build_shed, build_wires, shaft
from berlin_friedrichstrasse_plan import EAST, PLATFORMS, WEST, friedrichstrasse_kit, track_lines
from station_bake_utils import bake_station_dual_lightmaps
from station_pbr_maps import make_pbr_material, save_image
from station_platforms import build_platforms, build_stairs, build_tracks
from station_surfaces import Surfaces, glowing, noise

OUT = os.environ.get("STATION_OUT", "/tmp/berlin_friedrichstrasse_bake")
TEX = os.path.join(OUT, "tex")
# How strongly the lamps count by day beside the sky.
DAY_LAMP_SHARE = 0.71


def board_maps(look: Surfaces):
    """Grey painted roof boards, 15 cm wide, that run along the hall."""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n]
    tone = np.random.default_rng(41).uniform(-0.03, 0.03, 16)[yy * 16 // n]
    wear = noise(n, 42, ((4, 0.5), (24, 0.5)))
    val = 0.63 + tone + (wear - 0.5) * 0.12
    val = np.where((yy * 16 % n) < 40, val * 0.72, val)
    return look.picture("Boards_D", np.dstack([val, val * 0.995, val * 0.98]))


def pane_map(look: Surfaces, name: str, warm: bool):
    """Four bays of roof lights, 26 wired panes each: from the edge (below) to the ridge. The old panes went amber."""
    w, h = 1024, 256
    yy, xx = np.mgrid[0:h, 0:w]
    f, pane = yy / h, xx * 104 // w
    rng = np.random.default_rng(51)
    row = np.minimum((f * 2.98).astype(int), 2)
    old = rng.uniform(-0.05, 0.05, (3, 104))[row, pane] + rng.uniform(-0.26, 0.26, (3, 16))[row, pane * 2 // 13]
    amber = np.clip(0.78 - f * 0.72 + old * 1.5, 0.05, 0.95) if warm else np.clip(0.10 + old * 0.3, 0.0, 0.2)
    dirt = noise(1024, 52, ((12, 0.5), (48, 0.5)))[:h, :]
    light = (0.90 + (dirt - 0.5) * 0.16) * (1.0 - 0.14 * amber)
    cold, gold = np.array([0.90, 0.96, 1.0]), np.array([1.0, 0.85, 0.62])
    rgb = (cold[None, None] * (1 - amber[..., None]) + gold[None, None] * amber[..., None]) * light[..., None]
    # The bars are soft at their sides, so that they stay lines far off.
    bar = np.abs((xx * 104 / w + 0.5) % 1.0 - 0.5)
    rgb *= 1.0 - 0.55 * np.clip(1.6 - bar / 0.09, 0.0, 1.0)[..., None]
    for cut in (0.47, 0.98):
        rgb[np.abs(f - cut) < 0.012] *= 0.2
    return look.picture(name, rgb)


def hall_glow(look: Surfaces) -> bpy.types.Image:
    """The light of the hall in its panes, as the street sees it after dark: 24 by 5 of them, warmer near the platform."""
    h, w = 128, 512
    yy, xx = np.mgrid[0:h, 0:w]
    pane = np.random.default_rng(91).uniform(0.75, 1.0, (5, 24))[yy * 5 // h, xx * 24 // w]
    bar = (np.abs((xx * 24 / w + 0.5) % 1.0 - 0.5) < 0.05) | (np.abs((yy * 5 / h + 0.5) % 1.0 - 0.5) < 0.04)
    return look.picture("NetOut_E", np.where(bar, 0.12, pane)[..., None] * np.array([1.0, 0.84, 0.60]))


def pane_net(mat: bpy.types.Material, name: str, glass, bars, clear: tuple[float, float]) -> bpy.types.Material:
    """The net of small panes of the glazed walls, 24 by 5, whose thin bars stay whole far off. `clear`: how much glass and bars cover."""
    h, w = 512, 1024
    yy, xx = np.mgrid[0:h, 0:w]
    dirt = noise(w, 61, ((12, 0.5), (64, 0.5)))[:h, :]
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
    look = Surfaces("Fried", TEX)
    plain = look.plain
    return {
        **look.floors(),
        **look.signs(),
        "boards": make_pbr_material("FriedBoards", board_maps(look), roughness=0.8),
        "steel": plain("Steel", (0.085, 0.088, 0.088), 0.55, 0.1),
        "iron": plain("Iron_dark", (0.064, 0.066, 0.066), 0.55, 0.1),
        "inox": plain("Inox", (0.27, 0.27, 0.265), 0.36, 0.55),
        "mast": plain("Mast", (0.21, 0.22, 0.225), 0.5, 0.2),
        "seat": plain("Seat", (0.16, 0.17, 0.18), 0.5, 0.3),
        "tread": plain("Tread", (0.36, 0.33, 0.28), 0.7),
        "nosing": plain("Nosing", (0.66, 0.63, 0.55), 0.6),
        "well": plain("Well", (0.40, 0.375, 0.32), 0.45, 0.15),
        "tube": plain("Tube_Glow", (1.0, 0.9, 0.7), 0.4, emission_color=(1.0, 0.86, 0.55), emission_strength=2.8),
        "warmroof": glowing(plain("DaylightGlass_Warm", (0.05, 0.05, 0.05), 0.4, emission_color=(1, 1, 1), emission_strength=1.0), pane_map(look, "WarmPanes", True)),
        "coolroof": glowing(plain("DaylightGlass_Cool", (0.05, 0.05, 0.05), 0.4, emission_color=(1, 1, 1), emission_strength=1.0), pane_map(look, "CoolPanes", False)),
        "sideglass": pane_net(plain("Side_Glass", (0.6, 0.64, 0.67), 0.12, alpha=0.8), "FriedNet_D", (0.76, 0.79, 0.80), (0.10, 0.10, 0.10), (0.34, 1.0)),
        # From the street the glass is dark: only its outer side shows this one.
        "outglass": glowing(pane_net(plain("Side_Glass_Oneway", (0.2, 0.2, 0.2), 0.62, alpha=0.8, emission_color=(1, 1, 1), emission_strength=0.12), "FriedNetOut_D", (0.13, 0.14, 0.13), (0.24, 0.26, 0.25), (0.86, 1.0)), hall_glow(look)),
        "stone": make_pbr_material("FriedStone_Exterior", look.stone_maps(), roughness=0.85),
        "basewindow": glowing(make_pbr_material("FriedBaseWindow", look.window_map(False), roughness=0.3, emission_color=(1, 1, 1), emission_strength=0.16), look.window_map(True)),
        "balustrade": plain("Balustrade_Clear_led", (0.24, 0.32, 0.27), 0.4, alpha=0.26),
        "liftglass": plain("Lift_Clear_led", (0.10, 0.14, 0.12), 0.4, alpha=0.36),
    }


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(TEX, exist_ok=True)
    col = bpy.data.collections.new("Station_BerlinFriedrichstrasse")
    bpy.context.scene.collection.children.link(col)
    kit, lamps = friedrichstrasse_kit(), []
    build_shed(kit)
    build_platforms(kit, PLATFORMS)
    build_tracks(kit, track_lines(), BEDS, HOODS, WEST, EAST)
    build_wires(kit)
    build_stairs(kit, PLATFORMS, lamps, shaft)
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
