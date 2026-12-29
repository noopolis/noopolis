"""Builds the inside of Berlin Alexanderplatz station from its measured shapes and bakes its sky light and lamp light."""
import os
import sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from berlin_alexanderplatz_base import build_base
from berlin_alexanderplatz_fittings import build_furniture, build_lamps, build_mast_lamps, build_signs, build_wires
from berlin_alexanderplatz_hall import build_canopies, build_ends, build_ribs, build_roof, build_walls, stair
from berlin_alexanderplatz_plan import EAST, PLATFORMS, TRACK_EAST, WEST, alexanderplatz_kit, track_lines
from station_bake_utils import bake_station_dual_lightmaps
from station_pbr_maps import make_pbr_material
from station_platforms import BED, build_platforms, build_stairs, build_tracks
from station_surfaces import Surfaces, glowing, noise

OUT = os.environ.get("STATION_OUT", "/tmp/berlin_alexanderplatz_bake")
TEX = os.path.join(OUT, "tex")
# How strongly the light from the lit floors counts by day beside the sky.
DAY_LAMP_SHARE = 0.5
# How far the bed reaches to either side of tracks 4, 3, 2 and 1, up to the wall, a platform or the next track.
BEDS = ((-4.6, 1.65), (-1.6, 2.05), (-2.05, 1.65), (-1.6, 3.9))
# The conductor rails of the two S-Bahn tracks.
HOODS = {0: -1.45, 1: 1.45}


def board_maps(look: Surfaces) -> bpy.types.Image:
    """The tan underside of the roof, one bay long: courses along the hall every 60 cm, and five pale rafters across them with their shade."""
    h, w = 512, 1024
    yy, xx = np.mgrid[0:h, 0:w]
    wear = noise(w, 42, ((4, 0.5), (24, 0.5)))[:h, :]
    tone = np.random.default_rng(41).uniform(-0.03, 0.03, (4, 5))[yy * 4 // h, xx * 5 // w]
    val = 0.70 + tone + (wear - 0.5) * 0.14
    course = (yy * 4 / h) % 1.0
    val = np.where(course < 0.07, val * 0.62, np.where(course < 0.12, val * 1.16, val))
    rafter = (xx * 5 / w) % 1.0
    val = np.where(rafter < 0.075, 0.78, np.where(rafter < 0.12, val * 0.65, val))
    return look.picture("Boards_D", np.dstack([val, val * 0.97, val * 0.91]))


def step_map(look: Surfaces) -> bpy.types.Image:
    """The treads of a moving stair: dark ribs with a pale edge."""
    n = 256
    yy, xx = np.mgrid[0:n, 0:n]
    val = np.where((yy * 40 % n) < n // 2, 0.20, 0.27)
    val = np.where(xx < 26, 0.46, val)
    return look.picture("Moving_D", np.dstack([val, val, val * 1.02]).astype(np.float32))


def brick_map(look: Surfaces) -> bpy.types.Image:
    """Yellow brick of the entrances: 3 by 3 m."""
    n = 1024
    yy, xx = np.mgrid[0:n, 0:n]
    row = yy * 40 // n
    col = xx * 24 // n
    tone = np.random.default_rng(17).uniform(-0.05, 0.05, (40, 24))[row, col]
    val = 0.55 + tone + (noise(n, 18, ((6, 0.5), (48, 0.5))) - 0.5) * 0.14
    shifted = (xx * 24 + (row % 2) * n // 2) % n
    val = np.where(((yy * 40 % n) < 110) | (shifted < 60), val * 0.72, val)
    return look.picture("Brick_D", np.dstack([val, val * 0.80, val * 0.56]))


def porch_map(look: Surfaces) -> bpy.types.Image:
    """The way into the station behind an entrance: glass doors with the lit passage behind them."""
    n = 256
    yy, xx = np.mgrid[0:n, 0:n]
    f, s = yy / n, xx / n
    light = 0.35 + 0.65 * np.clip(1.0 - np.abs(f - 0.55) * 1.6, 0.0, 1.0)
    bar = (np.abs((s * 4 + 0.5) % 1.0 - 0.5) < 0.035) | (np.abs(f - 0.5) < 0.012) | (f < 0.02)
    return look.picture("Porch_E", np.where(bar, 0.04, light)[..., None] * np.array([1.0, 0.92, 0.76]))


def materials() -> dict[str, bpy.types.Material]:
    look = Surfaces("Alex", TEX)
    plain = look.plain
    clear = lambda name, colour, alpha, rough=0.4, **more: plain(name + "_led", colour, rough, alpha=alpha, **more)
    out = {
        **look.floors(0.8),
        **look.signs(),
        "signblue": plain("SignBlue_led", (0.016, 0.026, 0.09), 0.4, emission_color=(0.026, 0.042, 0.20), emission_strength=0.75),
        "boards": make_pbr_material("AlexBoards", board_maps(look), roughness=0.82),
        "steel": plain("Steel", (0.185, 0.200, 0.198), 0.55, 0.1),
        "iron": plain("Iron_dark", (0.075, 0.082, 0.080), 0.55, 0.1),
        "purlin": plain("Purlin", (0.27, 0.27, 0.235), 0.6),
        "skin": plain("Skin_Exterior", (0.40, 0.42, 0.42), 0.55, 0.3),
        "white": plain("White_Exterior", (0.66, 0.67, 0.65), 0.6),
        "inox": plain("Inox", (0.17, 0.18, 0.18), 0.34, 0.5),
        "mast": plain("Mast", (0.27, 0.285, 0.29), 0.5, 0.2),
        "seat": plain("Seat", (0.42, 0.43, 0.43), 0.45, 0.4),
        "tread": plain("Tread", (0.36, 0.33, 0.28), 0.7),
        "nosing": plain("Nosing", (0.66, 0.63, 0.55), 0.6),
        "well": plain("Well", (0.34, 0.39, 0.34), 0.45, 0.1),
        "moving": make_pbr_material("AlexMoving", step_map(look), roughness=0.45, metallic=0.3),
        "rubber": plain("Rubber", (0.035, 0.036, 0.038), 0.5),
        # The sky itself shows through the clear glass of this hall.
        "skylight": clear("Ridge_Clear", (0.62, 0.70, 0.74), 0.16),
        "skylight_out": plain("Ridge_Glass_Oneway", (0.10, 0.13, 0.15), 0.2, alpha=0.82),
        "slot": plain("DaylightGlass_Slot", (0.05, 0.05, 0.05), 0.4, emission_color=(0.80, 0.91, 1.0), emission_strength=1.0),
        "sideglass": clear("Side_Clear", (0.62, 0.70, 0.70), 0.10),
        "endglass": clear("End_Clear", (0.56, 0.68, 0.72), 0.13),
        "outglass": plain("Hall_Glass_Oneway", (0.13, 0.16, 0.18), 0.22, alpha=0.6, emission_color=(1.0, 0.90, 0.72), emission_strength=0.05),
        "canopy": clear("Canopy_Clear", (0.42, 0.52, 0.48), 0.42),
        "balustrade": clear("Balustrade_Clear", (0.16, 0.30, 0.23), 0.40),
        "liftglass": clear("Lift_Clear", (0.16, 0.24, 0.21), 0.34),
        "kioskglass": clear("Kiosk_Clear", (0.12, 0.14, 0.14), 0.45),
        "base": plain("Base_Exterior", (0.50, 0.48, 0.43), 0.8),
        "darkstone": plain("DarkStone_Exterior", (0.13, 0.13, 0.135), 0.5),
        "panel_grey": plain("Panel_Exterior", (0.30, 0.31, 0.31), 0.6),
        "brick": make_pbr_material("AlexBrick_Exterior", brick_map(look), roughness=0.85),
        "shopwindow": glowing(make_pbr_material("AlexBaseWindow", look.window_map(False), roughness=0.3, emission_color=(1, 1, 1), emission_strength=0.16), look.window_map(True)),
        "porch": glowing(plain("Porch", (0.08, 0.08, 0.08), 0.5, emission_color=(1, 1, 1), emission_strength=0.4), porch_map(look)),
        "red": plain("Letters_Oneway_led", (0.62, 0.035, 0.03), 0.5, emission_color=(1.0, 0.06, 0.04), emission_strength=0.7),
    }
    for one_way in ("outglass", "skylight_out", "red"):
        out[one_way].use_backface_culling = True
    return out


def build_floor(kit) -> None:
    """The floor under and between the tracks, parted at the platforms with their stairs."""
    tracks = track_lines()
    beside = lambda line, u, d: float(np.interp(u, *np.array(line).T)) + d
    us = np.linspace(WEST, EAST, 60)
    for a, b in zip(us, us[1:]):
        edges = [lambda u: beside(tracks[0], u, -1.7), lambda u: beside(tracks[-1], u, 1.7)]
        for p in PLATFORMS:
            if p.west + 1 < a and b < p.east - 1:
                edges[-1:-1] = [lambda u, p=p: p.edge(0, u, 0.3), lambda u, p=p: p.edge(1, u, 0.3)]
        for north, south in zip(edges[::2], edges[1::2]):
            kit["concrete"].face([(u, side(u), BED - 0.012) for u, side in ((a, north), (b, north), (b, south), (a, south))], toward=(0, 0, 1))


def build(kit, lamps: list[dict], night_lamps: list[dict]) -> None:
    build_ribs(kit)
    build_roof(kit)
    build_walls(kit)
    build_ends(kit)
    build_platforms(kit, PLATFORMS)
    build_tracks(kit, track_lines(), BEDS, HOODS, WEST, TRACK_EAST)
    build_floor(kit)
    build_wires(kit)
    build_stairs(kit, PLATFORMS, lamps, stair=stair)
    build_canopies(kit)
    build_base(kit)
    build_signs(kit)
    build_furniture(kit)
    # The lights of the stairs are not seen, only what they light.
    del kit["tube"]
    night_lamps += lamps
    build_lamps(kit, lamps, night_lamps)
    build_mast_lamps(kit, night_lamps)


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(TEX, exist_ok=True)
    col = bpy.data.collections.new("Station_BerlinAlexanderplatz")
    bpy.context.scene.collection.children.link(col)
    kit, lamps, night_lamps = alexanderplatz_kit(), [], []
    build(kit, lamps, night_lamps)
    mats = materials()
    kit.link(col, mats)
    clear = [mats[k] for k in ("skylight", "skylight_out", "slot", "sideglass", "endglass", "outglass", "canopy", "balustrade", "liftglass", "kioskglass")]
    bake_station_dual_lightmaps(
        col=col, glass_mats=clear, lamp_specs=night_lamps, out_dir=os.path.join(OUT, "lm"), prefix="Alex",
        res=int(os.environ.get("STATION_RES", "2048")), samples=int(os.environ.get("STATION_SAMPLES", "512")),
        sky_strength=1.15, sky_tint=(1.0, 0.985, 0.955), night_sky_strength=0.05, night_sky_tint=(0.78, 0.84, 0.96), lift=(1.85, 2.0), day_lamps=(lamps, DAY_LAMP_SHARE),
    )
    root = bpy.data.objects.new("Station_BerlinAlexanderplatz", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in list(col.objects):
        obj.parent = root
    raw = os.path.join(OUT, "berlin-alexanderplatz-raw.glb")
    bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", export_image_format="WEBP", export_image_quality=86, export_yup=True,
                              export_apply=True, export_normals=True, export_texcoords=True, export_materials="EXPORT")
    print(f"Exported {raw}: {os.path.getsize(raw) / 1e6:.2f} MB, {sum(len(o.data.polygons) for o in col.objects if o.type == 'MESH')} faces")


if __name__ == "__main__":
    main()
