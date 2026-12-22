"""Builds and Cycles-bakes Amsterdam Centraal Noordkap train hall GLB with 1024-sample OIDN dual GI lightmaps."""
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
    make_pbr_material,
    make_steel_maps,
    save_image,
)
from station_bake_utils import bake_station_dual_lightmaps, render_pathtraced_reference
from amsterdam_centraal_geo import (
    build_front_dutch_train,
    build_platforms,
    build_shed_and_hoarding,
    build_tracks,
    to_b,
)


def _make_ribbed_guide_maps(out_dir: str, name: str = "AmsRibbedGuide", size: int = 256):
    """Dutch pale grey-white longitudinal ribbed tactile guide tiles."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    rib = 0.5 + 0.5 * np.cos(yy * (2.0 * np.pi * 6.0 / size))
    joint = (xx % (size // 2)) < 2
    val = np.clip(0.68 + 0.14 * rib, 0.52, 0.84)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 0.99
    diff[:, :, 1] = val * 0.99
    diff[:, :, 2] = val * 0.96
    diff[joint, :3] *= 0.65
    h_field = np.clip(0.35 + 0.60 * rib, 0.0, 1.0)
    h_field[joint] = 0.12
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 3.2), out_dir, "Non-Color"),
    )


def _make_concrete_sleeper_maps(out_dir: str, name: str = "AmsConcreteSleeper", size: int = 256):
    """Weathered grey monoblock concrete sleepers with subtle aggregate speckle."""
    rng = np.random.default_rng(143)
    speck = rng.normal(0.0, 0.04, size=(size, size)).astype(np.float32)
    val = np.clip(0.68 + speck, 0.48, 0.84)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.00
    diff[:, :, 1] = val * 1.00
    diff[:, :, 2] = val * 0.98
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(np.clip(0.5 + speck * 3.0, 0.0, 1.0), 1.8), out_dir, "Non-Color"),
    )


def _make_low_boards_maps(out_dir: str, name: str = "AmsLowBoards", size: int = 512):
    """Dark weathered brown-charcoal horizontal eaves boarding low down on the steel arches."""
    yy, xx = np.mgrid[0:size, 0:size]
    pw = size // 14
    seam = (yy % pw) < 2
    rng = np.random.default_rng(167)
    pv = rng.uniform(0.92, 1.05, size=(14,)).astype(np.float32)[(yy // pw) % 14]
    grit = rng.normal(0.0, 0.02, size=(size, size)).astype(np.float32)
    val = np.clip(0.42 * pv + grit, 0.24, 0.54)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = val * 1.06
    diff[:, :, 1] = val * 0.99
    diff[:, :, 2] = val * 0.92
    diff[seam, :3] *= 0.55
    h_field = np.full((size, size), 0.85, dtype=np.float32)
    h_field[seam] = 0.20
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_N", height_to_normal(h_field, 2.0), out_dir, "Non-Color"),
    )


def _make_ams_dark_asphalt_maps(out_dir: str, name: str = "AmsDarkAsphalt", size: int = 512):
    """Dark worn charcoal Amsterdam Centraal asphalt with fine aggregate grit so white blocks & ribbed tiles pop."""
    yy, xx = np.mgrid[0:size, 0:size]
    rng = np.random.default_rng(53)
    grit = rng.normal(0.0, 0.042, size=(size, size)).astype(np.float32)
    pebbles = (rng.random((size, size)) > 0.92).astype(np.float32) * 0.08
    joint = (yy % (size // 2)) < 2
    base = np.clip(0.46 + grit * 1.3 + pebbles * 1.4, 0.24, 0.68)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0] = base * 1.00
    diff[:, :, 1] = base * 0.995
    diff[:, :, 2] = base * 0.98
    diff[joint, :3] *= 0.65
    r_val = np.clip(0.62 + grit * 0.6, 0.38, 0.86)
    rough = np.ones((size, size, 4), dtype=np.float32)
    rough[:, :, 0] = rough[:, :, 1] = rough[:, :, 2] = r_val
    h_field = np.clip(0.5 + grit * 2.0 + pebbles * 1.4, 0.0, 1.0)
    h_field[joint] = 0.18
    return (
        save_image(name + "_D", diff, out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(h_field, 2.5), out_dir, "Non-Color"),
    )


def _make_materials(tex_dir: str) -> dict[str, bpy.types.Material]:
    asph_d, asph_r, asph_n = _make_ams_dark_asphalt_maps(tex_dir, "AmsAsphalt", size=512)
    bal_d, bal_r, bal_n = make_ballast_maps(tex_dir, "AmsBallast", size=1024)
    cope_d, cope_n = make_limestone_maps(tex_dir, "AmsCoping", size=256)
    rib_d, rib_n = _make_ribbed_guide_maps(tex_dir, "AmsRibbedGuide", size=256)
    slp_d, slp_n = _make_concrete_sleeper_maps(tex_dir, "AmsConcreteSleeper", size=256)
    brd_d, brd_n = _make_low_boards_maps(tex_dir, "AmsLowBoards", size=512)
    sky_d = make_dusty_skylight_maps(tex_dir, "AmsFrostedGlass", size=512)
    st_d, st_r, st_n = make_steel_maps(tex_dir, "AmsSteelArch", (0.24, 0.21, 0.19), size=256, rough_base=0.52)
    dk_d, dk_r, dk_n = make_steel_maps(tex_dir, "AmsSteelDark", (0.16, 0.15, 0.14), size=256, rough_base=0.56)
    ap_d, ap_r, ap_n = make_steel_maps(tex_dir, "AmsApron", (0.48, 0.47, 0.45), size=256, rough_base=0.80)

    return {
        "asphalt": make_pbr_material("AmsAsphalt", asph_d, asph_r, asph_n, metallic=0.0, normal_strength=1.0),
        "coping": make_pbr_material("AmsCoping", cope_d, None, cope_n, roughness=0.68, normal_strength=0.8),
        "white_block": make_pbr_material("AmsWhiteBlock", base_color=(0.82, 0.81, 0.77), roughness=0.62),
        "ribbed_guide": make_pbr_material("AmsRibbedGuide", rib_d, None, rib_n, roughness=0.58, normal_strength=1.25),
        "apron": make_pbr_material("AmsApron", ap_d, ap_r, ap_n, roughness=0.82, normal_strength=0.8),
        "ballast": make_pbr_material("AmsBallast", bal_d, bal_r, bal_n, roughness=0.88, normal_strength=1.5),
        "concrete_sleeper": make_pbr_material("AmsConcreteSleeper", slp_d, None, slp_n, roughness=0.82, normal_strength=0.9),
        "rail_brown": make_pbr_material("AmsRailBrown", base_color=(0.30, 0.20, 0.14), metallic=0.35, roughness=0.76),
        "rail_top": make_pbr_material("AmsRailTop", base_color=(0.64, 0.64, 0.63), metallic=0.80, roughness=0.26),
        "steel_arch": make_pbr_material("AmsSteelArch", st_d, st_r, st_n, metallic=0.45, roughness=0.52, normal_strength=0.8),
        "steel_dark": make_pbr_material("AmsSteelDark", dk_d, dk_r, dk_n, metallic=0.45, roughness=0.56, normal_strength=0.7),
        "low_boards": make_pbr_material("AmsLowBoards", brd_d, None, brd_n, roughness=0.72, normal_strength=0.9),
        "frosted_glass": make_pbr_material(
            "DaylightGlass_AmsFrosted", sky_d, roughness=0.48, alpha=1.0,
            emission_color=(0.76, 0.80, 0.84), emission_strength=0.62,
        ),
        "hoarding": make_pbr_material("AmsHoarding", base_color=(0.24, 0.26, 0.30), roughness=0.62),
        "hoarding_stripe": make_pbr_material("AmsHoardingStripe", base_color=(0.14, 0.36, 0.62), roughness=0.45),
        "lamp_glow": make_pbr_material("AmsLamp_Glow", base_color=(1.0, 0.98, 0.93), emission_color=(1.0, 0.97, 0.92), emission_strength=2.4),
        # Yellow, blue and white modern Dutch commuter train (strictly NO NS logo!)
        "train_yellow": make_pbr_material("AmsTrainYellow", base_color=(0.86, 0.64, 0.08), metallic=0.14, roughness=0.28),
        "train_blue": make_pbr_material("AmsTrainBlue", base_color=(0.08, 0.18, 0.48), metallic=0.18, roughness=0.28),
        "train_white": make_pbr_material("AmsTrainWhite", base_color=(0.84, 0.85, 0.86), metallic=0.12, roughness=0.30),
        "train_dark": make_pbr_material("AmsTrainDark", base_color=(0.10, 0.11, 0.12), metallic=0.30, roughness=0.42),
        "train_glass": make_pbr_material("AmsTrainGlass", base_color=(0.06, 0.09, 0.12), metallic=0.35, roughness=0.08),
        "train_headlight": make_pbr_material("AmsTrainHeadlight_Glow", base_color=(1.0, 0.98, 0.92), emission_color=(1.0, 0.97, 0.90), emission_strength=3.6),
        "train_led": make_pbr_material("AmsTrainLed_Glow", base_color=(1.0, 0.66, 0.10), emission_color=(1.0, 0.64, 0.10), emission_strength=2.8),
    }


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tex_dir = "/tmp/ams_centraal_bake_tex"
    ref_dir = os.environ.get("STATION_REF_DIR", "")
    os.makedirs(tex_dir, exist_ok=True)
    if ref_dir:
        os.makedirs(ref_dir, exist_ok=True)

    mats = _make_materials(tex_dir)
    col = bpy.data.collections.new("Station_AmsterdamCentraal")
    bpy.context.scene.collection.children.link(col)

    build_platforms(col, mats)
    build_tracks(col, mats)
    lamp_specs = build_shed_and_hoarding(col, mats)
    build_front_dutch_train(col, mats)

    # 1. Optional path-traced Cycles reference from matched station camera when STATION_REF_DIR is set.
    if ref_dir:
        render_pathtraced_reference(
            cam_pos=tuple(to_b(-13.2, -1.05, 1.65)),
            cam_target=tuple(to_b(14.0, 3.30, 2.05)),
            fov_deg=52.0,
            out_png=os.path.join(ref_dir, "amsterdam-pathtraced-ref.png"),
            lamp_specs=lamp_specs,
            sky_strength=1.08,
            sky_tint=(1.0, 0.985, 0.97),
            samples=128,
        )

    # 2. 1024-sample 2048x2048 Cycles Metal GPU dual GI lightmaps + OIDN (Albedo + Normal) denoising.
    bake_station_dual_lightmaps(
        col=col,
        glass_mats=[mats["frosted_glass"]],
        lamp_specs=lamp_specs,
        out_dir=os.path.join(tex_dir, "lm"),
        prefix="AmsCentraal",
        res=2048,
        sky_strength=1.42,
        sky_tint=(1.0, 0.985, 0.97),
        samples=1024,
    )

    root = bpy.data.objects.new("Station_AmsterdamCentraal", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in list(col.objects):
        obj.parent = root
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(obj, do_unlink=True)

    raw_glb = os.path.join(tex_dir, "amsterdam-centraal-raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=raw_glb, export_format="GLB", export_image_format="WEBP", export_image_quality=86,
        export_yup=True, export_apply=True, export_normals=True, export_texcoords=True, export_materials="EXPORT",
    )
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"Exported raw GLB {raw_glb}: {os.path.getsize(raw_glb) / 1024:.1f} KB, {tris} faces")


if __name__ == "__main__":
    main()
