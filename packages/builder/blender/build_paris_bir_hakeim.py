"""Builds and Cycles-bakes Paris Metro Line 6 Bir-Hakeim station GLB with 1024-sample OIDN dual GI lightmaps."""
import os
import sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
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
    make_wood_plank_maps,
    save_image,
)
from station_bake_utils import bake_station_dual_lightmaps, render_pathtraced_reference
from paris_bir_hakeim_geo import (
    build_platforms_and_stairs,
    build_roof_and_structure,
    build_tracks,
    to_b,
)
from paris_bir_hakeim_ext import build_viaduct_supports, build_walls_posters_and_furniture


def _make_poster_texture(out_dir: str, idx: int) -> bpy.types.Image:
    """Generates brand-free Parisian cultural exhibition poster art (warm photographic tones)."""
    w, h = 384, 224
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = xx / float(w), yy / float(h)
    palettes = [
        ((0.66, 0.30, 0.20), (0.90, 0.64, 0.34), (0.16, 0.17, 0.20), (0.94, 0.91, 0.86)),
        ((0.24, 0.36, 0.50), (0.86, 0.52, 0.30), (0.14, 0.16, 0.20), (0.94, 0.92, 0.88)),
        ((0.26, 0.46, 0.36), (0.88, 0.72, 0.36), (0.15, 0.18, 0.17), (0.94, 0.92, 0.88)),
        ((0.54, 0.26, 0.32), (0.90, 0.64, 0.38), (0.16, 0.15, 0.18), (0.94, 0.91, 0.86)),
    ]
    c_bg, c_acc, c_dark, c_lit = palettes[idx % len(palettes)]
    rng = np.random.default_rng(200 + idx * 19)
    paper = rng.normal(0.0, 0.014, size=(h, w)).astype(np.float32)
    img = np.ones((h, w, 4), dtype=np.float32)
    split = u > 0.60
    grad = 0.72 + 0.36 * (1.0 - np.hypot(u - 0.30, v - 0.52))
    for c in range(3):
        img[:, :, c] = np.where(split, c_dark[c], c_bg[c] * grad) + paper
    cx, cy = 0.28 + (idx % 2) * 0.05, 0.54
    disc = np.hypot((u - cx) * 1.45, (v - cy)) < 0.24
    ring = (np.hypot((u - cx) * 1.45, (v - cy)) < 0.33) & (~disc) & (v > 0.30)
    horizon = (u < 0.60) & (v < 0.26)
    for c in range(3):
        img[:, :, c] = np.where(disc, c_lit[c] * (0.82 + 0.18 * v), img[:, :, c])
        img[:, :, c] = np.where(ring, c_acc[c], img[:, :, c])
        img[:, :, c] = np.where(horizon, c_dark[c] * 1.35, img[:, :, c])
    for row_v, w_bar, col_bar in ((0.76, 0.24, c_acc), (0.64, 0.28, c_lit), (0.55, 0.22, c_lit), (0.42, 0.26, c_acc), (0.28, 0.18, c_lit)):
        bar = (u > 0.65) & (u < 0.65 + w_bar) & (np.abs(v - row_v) < 0.022)
        for c in range(3):
            img[:, :, c] = np.where(bar, col_bar[c], img[:, :, c])
    margin = (u < 0.025) | (u > 0.975) | (v < 0.035) | (v > 0.965)
    img[margin, :3] = 0.88
    return save_image(f"ParisPoster_{idx}", np.clip(img, 0.02, 0.96), out_dir, "sRGB")


def _make_brick_maps(out_dir: str, size: int = 512):
    """Buff facing brick in running bond, 25 by 6 cm courses on a 2 m square, with grey joints."""
    yy, xx = np.mgrid[0:size, 0:size]
    rows, cols = 32, 8
    rh, cw = size // rows, size // cols
    row = yy // rh
    shifted = (xx + (row % 2) * (cw // 2)) % size
    joint = (shifted % cw < 2) | (yy % rh < 2)
    rng = np.random.default_rng(53)
    tone = rng.uniform(0.93, 1.05, size=(rows, cols)).astype(np.float32)[row, shifted // cw]
    grain = rng.normal(0.0, 0.018, size=(size, size)).astype(np.float32)
    diff = np.ones((size, size, 4), dtype=np.float32)
    rough = np.ones((size, size, 4), dtype=np.float32)
    for c, (brick, mortar) in enumerate(((0.70, 0.50), (0.635, 0.48), (0.55, 0.45))):
        diff[:, :, c] = np.where(joint, mortar, brick * tone) + grain
    rough[:, :, :3] = np.where(joint, 0.92, 0.80)[:, :, None]
    return (
        save_image("ParisExteriorBrick_D", np.clip(diff, 0.05, 0.92), out_dir, "sRGB"),
        save_image("ParisExteriorBrick_R", rough, out_dir, "Non-Color"),
        save_image("ParisExteriorBrick_N", height_to_normal(np.where(joint, 0.35, 0.85).astype(np.float32) + grain, 1.6), out_dir, "Non-Color"),
    )


def _make_materials(tex_dir: str) -> dict[str, bpy.types.Material]:
    asph_d, asph_r, asph_n = make_asphalt_maps(tex_dir, "ParisAsphalt", size=512)
    bal_d, bal_r, bal_n = make_ballast_maps(tex_dir, "ParisBallast", size=1024)
    tile_d, tile_r, tile_n = make_metro_tile_maps(tex_dir, "ParisMetroTile", size=512)
    wood_d, wood_r, wood_n = make_wood_plank_maps(tex_dir, "ParisWoodEaves", size=512)
    sky_d = make_dusty_skylight_maps(tex_dir, "ParisDustyGlass", size=512)
    tact_d, tact_n = make_tactile_stud_maps(tex_dir, "ParisTactile", size=256)
    lime_d, lime_n = make_limestone_maps(tex_dir, "ParisLimestone", size=256)
    steel_d, steel_r, steel_n = make_steel_maps(tex_dir, "ParisSteel", (0.54, 0.54, 0.53), size=256, rough_base=0.46)
    steel_dk_d, steel_dk_r, steel_dk_n = make_steel_maps(tex_dir, "ParisSteelDark", (0.38, 0.39, 0.40), size=256, rough_base=0.50)
    zinc_d, zinc_r, zinc_n = make_steel_maps(tex_dir, "ParisRoofZinc", (0.54, 0.56, 0.59), size=256, rough_base=0.42)
    ext_d, ext_r, ext_n = make_steel_maps(tex_dir, "ParisExteriorStone", (0.64, 0.62, 0.58), size=256, rough_base=0.76)
    brick_d, brick_r, brick_n = _make_brick_maps(tex_dir)
    slp_d, slp_n = make_timber_sleeper_maps(tex_dir, "ParisSleeper", size=256)
    apron_d, apron_r, apron_n = make_steel_maps(tex_dir, "ParisApron", (0.50, 0.49, 0.47), size=256, rough_base=0.78)

    mats = {
        "asphalt": make_pbr_material("ParisAsphalt", asph_d, asph_r, asph_n, metallic=0.0, normal_strength=1.0),
        "limestone": make_pbr_material("ParisLimestone", lime_d, None, lime_n, roughness=0.66, normal_strength=0.8),
        "tactile": make_pbr_material("ParisTactile", tact_d, None, tact_n, roughness=0.60, normal_strength=1.25),
        "apron": make_pbr_material("ParisApron", apron_d, apron_r, apron_n, roughness=0.82, normal_strength=0.85),
        "ballast": make_pbr_material("ParisBallast", bal_d, bal_r, bal_n, roughness=0.88, normal_strength=1.5),
        "sleeper": make_pbr_material("ParisSleeper", slp_d, None, slp_n, roughness=0.80, normal_strength=1.0),
        "rail_top": make_pbr_material("ParisRailTop", base_color=(0.62, 0.62, 0.61), metallic=0.78, roughness=0.28),
        "rail_side": make_pbr_material("ParisRailSide", base_color=(0.30, 0.27, 0.25), metallic=0.35, roughness=0.72),
        "tire_track": make_pbr_material("ParisTireTrack", base_color=(0.44, 0.44, 0.43), metallic=0.52, roughness=0.40),
        "metro_tile": make_pbr_material("ParisMetroTile", tile_d, tile_r, tile_n, roughness=0.16, normal_strength=0.70),
        "exterior_stone": make_pbr_material("ParisExteriorStone", ext_d, ext_r, ext_n, roughness=0.78, normal_strength=0.85),
        "exterior_brick": make_pbr_material("ParisExteriorBrick", brick_d, brick_r, brick_n, roughness=0.80, normal_strength=0.8),
        "wall_skirt": make_pbr_material("ParisWallSkirt", base_color=(0.18, 0.18, 0.18), roughness=0.58),
        "wood_eaves": make_pbr_material("ParisWoodEaves", wood_d, wood_r, wood_n, roughness=0.50, normal_strength=0.65),
        "roof_zinc": make_pbr_material("ParisExteriorZinc", zinc_d, zinc_r, zinc_n, metallic=0.34, roughness=0.42, normal_strength=0.75),
        "steel": make_pbr_material("ParisSteel", steel_d, steel_r, steel_n, metallic=0.40, roughness=0.46, normal_strength=0.75),
        "steel_dark": make_pbr_material("ParisSteelDark", steel_dk_d, steel_dk_r, steel_dk_n, metallic=0.42, roughness=0.50, normal_strength=0.70),
        "exterior_steel": make_pbr_material("ParisExteriorSteel", steel_d, steel_r, steel_n, metallic=0.20, roughness=0.56, normal_strength=0.70),
        "railing": make_pbr_material("ParisRailing", base_color=(0.20, 0.21, 0.22), metallic=0.58, roughness=0.38),
        "enamel_blue": make_pbr_material("ParisEnamelBlue", base_color=(0.12, 0.27, 0.48), metallic=0.28, roughness=0.24),
        "enamel_white": make_pbr_material("ParisEnamelWhite", base_color=(0.92, 0.91, 0.88), roughness=0.22),
        "lamp_bulb": make_pbr_material("ParisLampBulb_Glow", base_color=(1.0, 0.97, 0.90), emission_color=(1.0, 0.96, 0.88), emission_strength=3.0),
        "tube_glow": make_pbr_material("ParisTube_Glow", base_color=(1.0, 0.98, 0.94), emission_color=(1.0, 0.97, 0.92), emission_strength=2.6),
        # Ribbed pale grey-blue overcast glass (reads as real glass from outside, never burnt pure white).
        "skylight_glass": make_pbr_material(
            "DaylightGlass_Skylight", sky_d, roughness=0.32, metallic=0.10, alpha=0.88,
            emission_color=(0.76, 0.80, 0.84), emission_strength=0.32,
        ),
        "yellow_gable": make_pbr_material(
            "YellowGable_Glass", base_color=(0.88, 0.76, 0.24), roughness=0.26, alpha=0.86,
            emission_color=(0.86, 0.76, 0.28), emission_strength=0.52,
        ),
        "sign_navy": make_pbr_material("ParisSignNavy", base_color=(0.08, 0.14, 0.28), roughness=0.26),
        "sign_brown": make_pbr_material("ParisSignBrown", base_color=(0.34, 0.20, 0.10), roughness=0.30),
        "sign_white": make_pbr_material("ParisSignWhite", base_color=(0.94, 0.94, 0.92), emission_color=(0.95, 0.95, 0.93), emission_strength=0.45),
        "shell_seat": make_pbr_material("ParisShellSeat", base_color=(0.88, 0.87, 0.84), roughness=0.28),
        "warn_yellow": make_pbr_material("ParisWarnYellow", base_color=(0.84, 0.68, 0.16), roughness=0.45),
    }
    for i in range(4):
        mats[f"poster_{i}"] = make_pbr_material(f"ParisPoster_{i}", _make_poster_texture(tex_dir, i), roughness=0.26)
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

    build_platforms_and_stairs(col, mats)
    build_tracks(col, mats)
    lamp_specs = build_roof_and_structure(col, mats)
    build_viaduct_supports(col, mats, lamp_specs)
    build_walls_posters_and_furniture(col, mats, lamp_specs)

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
        glass_mats=[mats["skylight_glass"], mats["yellow_gable"]],
        lamp_specs=lamp_specs,
        out_dir=os.path.join(tex_dir, "lm"),
        prefix="ParisBH",
        res=2048,
        sky_strength=1.02,
        sky_tint=(1.0, 0.985, 0.965),
        samples=1024,
        night_sky_strength=0.18,
        night_sky_tint=(0.78, 0.84, 0.96),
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
