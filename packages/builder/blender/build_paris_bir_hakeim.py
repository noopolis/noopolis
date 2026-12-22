"""Builds and Cycles-bakes Paris Metro Line 6 Bir-Hakeim station GLB with 1024-sample OIDN dual GI lightmaps."""
import os
import sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from station_iron_maps import make_boarded_maps, make_riveted_maps
from station_pbr_maps import (
    height_to_normal,
    make_asphalt_maps,
    make_ballast_maps,
    make_dusty_skylight_maps,
    make_limestone_maps,
    make_metro_tile_maps,
    make_pbr_material,
    make_steel_maps,
    make_tactile_stud_maps,
    make_timber_sleeper_maps,
    save_image,
)
from station_bake_utils import bake_station_dual_lightmaps, render_pathtraced_reference
from paris_bir_hakeim_ext import build_inside, build_outside
from paris_bir_hakeim_geo import build_benches, build_flights, build_platforms, build_tracks
from paris_bir_hakeim_plan import to_b
from paris_bir_hakeim_posters import make_posters
from paris_bir_hakeim_roof import build_roof
from paris_bir_hakeim_under import build_under


def _make_brick_maps(out_dir: str, size: int = 1024):
    """Buff bricks with a red stepped border round every wall panel: two panels of a third of a bay to the tile."""
    yy, xx = np.mgrid[0:size, 0:size]
    rows, cols = 64, 16
    rh, cw = size // rows, size // cols
    row = yy // rh
    shifted = (xx + (row % 2) * (cw // 2)) % size
    joint = (shifted % cw < 3) | (yy % rh < 3)
    rng = np.random.default_rng(53)
    pick = rng.random((rows, cols))
    # A panel's middle lies on u = 0 and 0.5; the border steps in towards mid height and out again.
    u = (np.arange(cols) + 0.5) / cols
    v = (np.arange(rows) + 0.5) / rows
    across = np.abs((u * 2.0 + 0.5) % 1.0 - 0.5) * 2.0
    up = np.abs((v - 0.63 + 0.5) % 1.0 - 0.5) * 2.0
    edge = across[None, :] + 0.95 * np.abs((up[:, None] * 2.0) % 1.0 - 0.5)
    red = (edge + (pick - 0.5) * 0.55 > 0.98)[row, shifted // cw]
    tone = rng.uniform(0.88, 1.10, size=(rows, cols)).astype(np.float32)[row, shifted // cw]
    grain = rng.normal(0.0, 0.018, size=(size, size)).astype(np.float32)
    diff = np.ones((size, size, 4), dtype=np.float32)
    rough = np.ones((size, size, 4), dtype=np.float32)
    for c, (buff, brick, mortar) in enumerate(((0.700, 0.655, 0.610), (0.610, 0.510, 0.565), (0.520, 0.425, 0.530))):
        diff[:, :, c] = np.where(joint, mortar, np.where(red, brick, buff) * tone) + grain
    rough[:, :, :3] = np.where(joint, 0.92, 0.80)[:, :, None]
    return (
        save_image("ParisExteriorBrick_D", np.clip(diff, 0.05, 0.92), out_dir, "sRGB"),
        save_image("ParisExteriorBrick_R", rough, out_dir, "Non-Color"),
        save_image("ParisExteriorBrick_N", height_to_normal(np.where(joint, 0.35, 0.85).astype(np.float32) + grain, 1.6), out_dir, "Non-Color"),
    )


def _make_materials(tex_dir: str) -> dict[str, bpy.types.Material]:
    mats: dict[str, bpy.types.Material] = {}

    def plain(key: str, name: str, colour: tuple[float, float, float], rough: float, metal: float = 0.0, **more) -> None:
        mats[key] = make_pbr_material(name, base_color=colour, roughness=rough, metallic=metal, **more)

    def mapped(key: str, name: str, maps, metal: float = 0.0, bump: float = 0.8, rough: float = 0.6) -> None:
        d, r, n = maps if len(maps) == 3 else (maps[0], None, maps[1])
        mats[key] = make_pbr_material(name, d, r, n, metallic=metal, roughness=rough, normal_strength=bump)

    grey = (0.52, 0.535, 0.55)
    # Inside: worn dark asphalt, pale stone and studs at the edge, dark coarse ballast, mid grey riveted iron.
    mapped("asphalt", "ParisAsphalt", make_asphalt_maps(tex_dir, "ParisAsphalt", size=512, tone=(0.50, 0.51, 0.53)), bump=0.7)
    mapped("limestone", "ParisLimestone", make_limestone_maps(tex_dir, "ParisLimestone", size=256, grain=0.012))
    mapped("tactile", "ParisTactile", make_tactile_stud_maps(tex_dir, "ParisTactile", size=256), bump=1.25)
    mapped("ballast", "ParisBallast", make_ballast_maps(tex_dir, "ParisBallast", size=1024, tone=(0.50, 0.46, 0.43)), bump=1.6)
    mapped("sleeper", "ParisSleeper", make_timber_sleeper_maps(tex_dir, "ParisSleeper", size=256), rough=0.82)
    mapped("metro_tile", "ParisMetroTile", make_metro_tile_maps(tex_dir, "ParisMetroTile", size=512), bump=0.7)
    mapped("steel", "ParisSteel", make_steel_maps(tex_dir, "ParisSteel", grey, size=256, rough_base=0.50), metal=0.15)
    mapped("riveted", "ParisRiveted", make_riveted_maps(tex_dir, "ParisRiveted", grey), metal=0.15, bump=1.1)
    mapped("track_plate", "ParisTrackPlate", make_steel_maps(tex_dir, "ParisTrackPlate", (0.21, 0.22, 0.23), size=256, rough_base=0.62), metal=0.15)
    mapped("roof_boards", "ParisRoofBoards", make_boarded_maps(tex_dir, "ParisRoofBoards"), bump=0.6, rough=0.62)
    plain("steel_bars", "ParisSteelBars", (0.232, 0.246, 0.262), 0.52, 0.15)
    plain("beam_mesh", "ParisBeamMesh", (0.022, 0.024, 0.027), 0.72, 0.1)
    plain("rail_top", "ParisRailTop", (0.50, 0.50, 0.49), 0.28, 0.78)
    plain("rail_side", "ParisRailSide", (0.085, 0.066, 0.052), 0.76, 0.25)
    plain("tire_track", "ParisTireTrack", (0.30, 0.295, 0.285), 0.36, 0.6)
    plain("wall_skirt", "ParisWallSkirt", (0.020, 0.021, 0.024), 0.50)
    plain("railing", "ParisRailing", (0.205, 0.215, 0.215), 0.42, 0.35)
    plain("escalator", "ParisEscalator", (0.20, 0.20, 0.21), 0.38, 0.7)
    plain("enamel_blue", "ParisEnamelBlue", (0.030, 0.090, 0.240), 0.22, 0.1)
    plain("enamel_white", "ParisEnamelWhite", (0.84, 0.83, 0.79), 0.24)
    plain("shell_seat", "ParisShellSeat", (0.82, 0.82, 0.80), 0.24)
    plain("warn_yellow", "ParisWarnYellow", (0.72, 0.50, 0.07), 0.45)
    plain("sign_navy", "ParisSignNavy", (0.025, 0.045, 0.150), 0.24)
    plain("sign_brown", "ParisSignBrown", (0.105, 0.046, 0.022), 0.30)
    plain("sign_white", "ParisSignWhite", (0.90, 0.90, 0.88), 0.4, emission_color=(0.95, 0.95, 0.93), emission_strength=0.40)
    plain("lamp_bulb", "ParisLampBulb_Glow", (1.0, 0.94, 0.80), 0.4, emission_color=(1.0, 0.88, 0.66), emission_strength=3.2)
    plain("tube_glow", "ParisTube_Glow", (1.0, 0.98, 0.94), 0.4, emission_color=(1.0, 0.95, 0.87), emission_strength=2.6)
    plain("balustrade_glass", "ParisBalustrade_Glass", (0.60, 0.68, 0.68), 0.08, 0.0, alpha=0.24)
    plain("gallery_glass", "ParisGallery_Glass", (0.012, 0.013, 0.014), 0.12, 0.0, alpha=0.86)
    # The roof: ribbed milky glass, and the coloured panes of both ends.
    mats["skylight_glass"] = make_pbr_material(
        "DaylightGlass_Skylight", make_dusty_skylight_maps(tex_dir, "ParisDustyGlass", size=512), roughness=0.32, metallic=0.0, alpha=0.96,
        emission_color=(1.0, 1.0, 0.98), emission_strength=0.8)
    plain("yellow_gable", "YellowGable_Glass", (0.80, 0.66, 0.10), 0.26, alpha=0.90, emission_color=(0.86, 0.72, 0.16), emission_strength=0.55)
    plain("blue_gable", "BlueGable_Glass", (0.014, 0.042, 0.125), 0.24, alpha=0.92, emission_color=(0.04, 0.11, 0.30), emission_strength=0.25)
    # Outside: these names hold "Exterior", which lights them by the open sky.
    mapped("exterior_stone", "ParisExteriorStone", make_steel_maps(tex_dir, "ParisExteriorStone", (0.665, 0.650, 0.620), size=256, rough_base=0.80, wear=0.022, seams=False), bump=0.5)
    mapped("exterior_brick", "ParisExteriorBrick", _make_brick_maps(tex_dir))
    mapped("exterior_steel", "ParisExteriorSteel", make_steel_maps(tex_dir, "ParisExteriorSteel", (0.56, 0.575, 0.59), size=256, rough_base=0.56, wear=0.012, seams=False), metal=0.1)
    mapped("exterior_riveted", "ParisExteriorRiveted", make_riveted_maps(tex_dir, "ParisExteriorRiveted", (0.60, 0.61, 0.62), 0.55), metal=0.1)
    mapped("roof_zinc", "ParisExteriorZinc", make_steel_maps(tex_dir, "ParisRoofZinc", (0.50, 0.52, 0.55), size=256, rough_base=0.42), metal=0.34)
    plain("exterior_bars", "ParisExteriorBars", (0.30, 0.315, 0.33), 0.5, 0.1)
    plain("exterior_cream", "ParisExteriorCream", (0.52, 0.505, 0.45), 0.62)
    plain("exterior_iron", "ParisExteriorIron", (0.255, 0.250, 0.230), 0.60)
    plain("exterior_dark", "ParisExteriorDark", (0.075, 0.080, 0.085), 0.5, 0.2)
    plain("exterior_vault", "ParisExteriorVault", (0.060, 0.046, 0.040), 0.85)
    plain("exterior_step", "ParisExteriorStep", (0.34, 0.325, 0.30), 0.75)
    for i, picture in enumerate(make_posters(tex_dir)):
        mats[f"poster_{i}"] = make_pbr_material(f"ParisPoster_{i}", picture, roughness=0.30)
    return mats


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tex_dir = "/tmp/paris_bh_bake_tex"
    ref_dir = os.environ.get("STATION_REF_DIR", "")
    os.makedirs(tex_dir, exist_ok=True)
    if ref_dir:
        os.makedirs(ref_dir, exist_ok=True)

    mats = _make_materials(tex_dir)
    col = bpy.data.collections.new("Station_ParisBirHakeim")
    bpy.context.scene.collection.children.link(col)

    lamp_specs: list[dict] = []
    build_platforms(col, mats)
    build_flights(col, mats)
    build_tracks(col, mats)
    build_benches(col, mats)
    build_roof(col, mats, lamp_specs)
    build_inside(col, mats)
    build_outside(col, mats)
    build_under(col, mats, lamp_specs)

    if ref_dir:
        render_pathtraced_reference(
            cam_pos=tuple(to_b(-21.2, 3.68, 1.65)),
            cam_target=tuple(to_b(14.0, 0.78, 2.75)),
            fov_deg=58.0,
            out_png=os.path.join(ref_dir, "paris-pathtraced-ref.png"),
            lamp_specs=lamp_specs,
            sky_strength=1.15,
            sky_tint=(1.0, 0.985, 0.965),
            samples=128,
        )

    # 1024-sample 2048x2048 Cycles Metal GPU dual GI lightmaps + OIDN Albedo+Normal denoising,
    # including subtle Parisian night ambient fill so exterior stone/zinc and eaves never black out at 22:10.
    bake_station_dual_lightmaps(
        col=col,
        glass_mats=[mats[k] for k in ("skylight_glass", "yellow_gable", "blue_gable", "balustrade_glass", "gallery_glass")],
        lamp_specs=lamp_specs,
        out_dir=os.path.join(tex_dir, "lm"),
        prefix="ParisBH",
        res=2048,
        sky_strength=1.02,
        sky_tint=(1.0, 0.985, 0.965),
        samples=1024,
        night_sky_strength=0.18,
        night_sky_tint=(0.78, 0.84, 0.96),
        lift=(1.9, 2.4),
    )

    root = bpy.data.objects.new("Station_ParisBirHakeim", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in list(col.objects):
        obj.parent = root
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(obj, do_unlink=True)

    raw_glb = os.path.join(tex_dir, "paris-bir-hakeim-raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=raw_glb, export_format="GLB", export_image_format="WEBP", export_image_quality=86,
        export_yup=True, export_apply=True, export_normals=True, export_texcoords=True, export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"Exported raw GLB {raw_glb}: {os.path.getsize(raw_glb) / 1024:.1f} KB, {tris} faces")


if __name__ == "__main__":
    main()
