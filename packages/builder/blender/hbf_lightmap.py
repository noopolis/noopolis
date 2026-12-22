"""Cycles GPU 1024-sample OIDN (Albedo+Normal) dual-GI lightmap baker for all three Berlin Hbf halls."""
import math
import os
import bpy
from hbf_lightmap_ops import (
    ENV_RANGE, LM_RANGE, add_carrier_quad, area_light, bake_raw_float,
    bake_site_envmaps as _bake_site_envmaps, oidn_denoise_lightmap,
    set_world_sky, setup_cycles_gpu, unwrap_lightmap_uv1,
)

__all__ = ["ENV_RANGE", "LM_RANGE", "bake_all_hall_lightmaps", "bake_site_envmaps"]

# Whitelist architectural surfaces so 100% of the 2048px lightmap goes to floors, walls, columns, ceilings & platforms (~5 cm texels).
_ARCH_LM_TOKENS = (
    "granitehall", "granitelight", "granitedark", "granitecream",
    "concretesmooth", "concretecolumn", "warmwellwall",
    "ceilingdark", "ceilingcoffer", "ceilingslat",
    "alumfascia", "slabtrack", "ballast", "tactilewhite", "safetydark", "tunneldark",
)


def _is_lightmap_target(obj: bpy.types.Object, upper: bool = False) -> bool:
    if obj.type != "MESH" or not obj.data.polygons:
        return False
    mat = obj.data.materials[0] if obj.data.materials else None
    if mat is None:
        return False
    low = mat.name.lower()
    if upper and "alumfascia" in low:
        return False
    return any(tok in low for tok in _ARCH_LM_TOKENS)


def _set_emissive_scale(mats: dict[str, bpy.types.Material], factor: float, saved: dict[str, float]) -> None:
    for key, mat in mats.items():
        if not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        inp = bsdf.inputs.get("Emission Strength")
        if inp is None:
            continue
        if key not in saved:
            saved[key] = float(inp.default_value)
        inp.default_value = saved[key] * factor


# Rooms of the hall that no sky reaches, as (name, west, east, north, south, height, watts per m2 by day, at night, warmth).
_HALL_ROOMS = (
    ("UnderDeck", -13.0, 13.0, -38.0, 24.0, 8.45, 3.4, 8.0, 0.35), ("SouthHall", -13.0, 13.0, 24.0, 74.0, 8.45, 0.0, 8.0, 0.5),
    ("NorthHall", -13.0, 15.0, -80.0, -46.0, 8.45, 0.0, 8.0, 0.5),
    ("GalWest", -19.2, -13.9, -14.0, 62.0, 3.55, 5.0, 8.6, 0.7), ("GalEast", 13.9, 19.2, -14.0, 62.0, 3.55, 5.0, 8.6, 0.7),
    ("GalNorth", -17.0, 17.0, -43.0, -22.5, 3.45, 3.0, 7.0, 0.7),
    ("AisleWest", -26.5, -16.6, -67.0, -14.5, -3.3, 5.0, 8.0, 1.0), ("AisleEast", 17.2, 29.0, -67.0, -14.5, -3.3, 5.0, 8.0, 1.0),
    ("ShopLevel", -26.5, 29.0, 2.6, 8.8, -3.2, 6.0, 8.0, 1.0), ("WellSides", -26.5, -17.0, -13.5, 2.0, -3.2, 5.0, 7.0, 1.0),
    ("WellMid", -3.0, 3.0, -13.5, 2.0, -3.2, 5.0, 7.0, 1.0), ("WellEast", 17.0, 29.0, -13.5, 2.0, -3.2, 5.0, 7.0, 1.0),
    ("TracksNorth", -26.0, 28.5, -111.0, -69.0, -4.6, 4.2, 4.2, 1.0), ("TracksMid", -15.0, 15.6, -47.0, -37.2, -8.75, 4.2, 4.2, 1.0),
    ("TracksWalk", -8.8, -0.9, -36.8, -15.0, -8.75, 4.2, 4.2, 1.0),
)


# Light that the pale upper gallery floors throw back at the ceiling, as (west, east, north, south).
_GALLERY_BOUNCE = ((-20.0, -13.5, -38.0, 62.0), (13.5, 20.0, -38.0, 62.0))


def _gallery_bounce(col: bpy.types.Collection, density: float, scale: float) -> None:
    for west, east, north, south in _GALLERY_BOUNCE:
        area_light(col, f"LmBounce_{west}", (0.5 * (west + east), -0.5 * (north + south), 4.8), east - west, south - north,
                   density * (east - west) * (south - north) * scale, (1.0, 0.96, 0.90), rot_x=math.pi)


def _hall_room_lamps(col: bpy.types.Collection, scale: float, night: bool) -> None:
    for name, west, east, north, south, z, day, late, warm in _HALL_ROOMS:
        density = late if night else day
        if density > 0.0:
            tint = max(warm, 0.6) if night else warm
            area_light(col, f"Lm{name}", (0.5 * (west + east), -0.5 * (north + south), z), east - west, south - north,
                       density * (east - west) * (south - north) * scale, (1.0, 1.0 - 0.09 * tint, 1.0 - 0.25 * tint))


def _add_hall_sky_portals(col: bpy.types.Collection, scale: float) -> None:
    """Fill light by day: the sky itself lights the two glass roofed halls, lamps light the rooms below them."""
    _hall_room_lamps(col, scale, night=False)
    _gallery_bounce(col, 1.4, scale)
    area_light(col, "SkyUp_Main", (0.0, -14.0, 1.40), 24.0, 76.0, 2200.0 * scale, (0.94, 0.96, 0.99), rot_x=math.pi)


def _add_hall_bake_lamps(col: bpy.types.Collection, scale: float = 1.0) -> None:
    """The warm hall, gallery and basement lamps at 22:00."""
    _hall_room_lamps(col, scale, night=True)
    _gallery_bounce(col, 1.6, scale)
    area_light(col, "LmUp_Main", (0.0, -14.0, 1.40), 24.0, 76.0, 3000.0 * scale, (1.0, 0.93, 0.84), rot_x=math.pi)
    area_light(col, "LmUp_North", (0.0, 64.0, 5.2), 30.0, 32.0, 2600.0 * scale, (1.0, 0.93, 0.84), rot_x=math.pi)


def _add_upper_bake_lamps(col: bpy.types.Collection, scale: float = 1.0) -> None:
    """Continuous warm-white canopy strip luminaires along all three curved Stadtbahn platforms."""
    from hbf_mesh import curve_frame
    for s_pos in (-64.0, 0.0, 64.0):
        tc, _, across, _ = curve_frame(s_pos)
        for off in (-21.0, -1.6, 18.2):
            sx, ty = s_pos + across[0] * off, tc + across[1] * off
            area_light(col, f"LmUp_{s_pos}_{off}", (sx, -ty, 16.2), 62.0, 8.5, 5800.0 * scale, (1.0, 0.95, 0.88))
    # Dim yard light over the open deck past both roof ends, so the approaches are not black at night
    for s_pos, length in ((-196.0, 70.0), (181.0, 40.0)):
        area_light(col, f"LmYard_{s_pos}", (s_pos, -curve_frame(s_pos)[0], 24.0), length, 66.0, 1.6 * length * 66.0 * scale, (1.0, 0.95, 0.88))


def _add_tief_bake_lamps(col: bpy.types.Collection, scale: float = 1.0) -> None:
    """Warm lamps under the platform ceiling, in the storey above it and high over the open well."""
    warm = (1.0, 0.89, 0.72)
    for mid in (-29.85, -9.75, 10.8, 31.45):
        for north, south, z, density in ((-70.0, -9.0, 6.2, 17.0), (26.0, 70.0, 6.2, 17.0), (-7.0, 24.5, 11.8, 21.0)):
            area_light(col, f"LmTief_{mid}_{north}", (mid, -0.5 * (north + south), z), 8.0, south - north, density * 8.0 * (south - north) * scale, warm)
    for north, south in ((-71.0, -9.0), (26.0, 71.0)):
        area_light(col, f"LmStorey_{north}", (0.7, -0.5 * (north + south), 11.85), 70.0, south - north, 6.0 * 70.0 * (south - north) * scale, warm)


def _hide_all_glass(cols: dict[str, bpy.types.Collection]) -> list[tuple[bpy.types.Object, bool]]:
    hidden: list[tuple[bpy.types.Object, bool]] = []
    for col in cols.values():
        for o in col.objects:
            if o.type == "MESH" and o.data.materials:
                if any(m and "glass" in m.name.lower() for m in o.data.materials):
                    hidden.append((o, o.hide_render))
                    o.hide_render = True
    return hidden


def bake_all_hall_lightmaps(
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    phone: bool = False,
    samples: int | None = None,
) -> None:
    """Bakes 1024-sample OIDN (Albedo+Normal) Cycles GI lightmaps with all glass hidden so sky light pours cleanly."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    saved_emissive: dict[str, float] = {}
    inv_range = 1.0 / LM_RANGE
    sky_baked = 0.65 * inv_range
    hi_samples = samples or (128 if phone else 1024)

    def _clear_col(c: bpy.types.Collection) -> None:
        for lo in list(c.objects):
            bpy.data.objects.remove(lo, do_unlink=True)
        bpy.data.collections.remove(c)

    hidden_glass = _hide_all_glass(cols)
    try:
        # 1. Hbf_MainHall (2048 desktop / 512 phone, 1024s OIDN Albedo+Normal)
        hall_targets = [o for o in cols["Hbf_MainHall"].objects if _is_lightmap_target(o)]
        if hall_targets:
            hall_targets = unwrap_lightmap_uv1(hall_targets, island_margin=0.002)
            res_h = 512 if phone else 2048
            setup_cycles_gpu(hi_samples)
            cols["Hbf_Tiefbahnhof"].hide_render = True
            sky_col = bpy.data.collections.new("BakeSkyHall")
            lamp_col = bpy.data.collections.new("BakeLampsHall")
            scene.collection.children.link(sky_col)
            scene.collection.children.link(lamp_col)
            _add_hall_sky_portals(sky_col, inv_range)
            _add_hall_bake_lamps(lamp_col, inv_range)

            set_world_sky(0.0)
            sky_col.hide_render = True
            lamp_col.hide_render = True
            _set_emissive_scale(mats, 0.0, saved_emissive)
            alb_h = bake_raw_float(hall_targets, "HallAlb", res_h, "DIFFUSE", {"COLOR"}, 4)
            nrm_h = bake_raw_float(hall_targets, "HallNrm", res_h, "NORMAL", set(), 4)

            set_world_sky(sky_baked, sun_disc=False)  # The live sun shines through the roof in the shader
            sky_col.hide_render = False
            lamp_col.hide_render = True
            sky_raw = bake_raw_float(hall_targets, "HallSkyRaw", res_h, "DIFFUSE", {"DIRECT", "INDIRECT"}, hi_samples)
            img_sky = oidn_denoise_lightmap(sky_raw, alb_h, nrm_h, os.path.join(out_dir, f"HbfHallLmSky_{res_h}.png"), res_h, "HbfHallLmSky")

            set_world_sky(0.0)
            sky_col.hide_render = True
            lamp_col.hide_render = False
            _set_emissive_scale(mats, inv_range, saved_emissive)
            lamp_raw = bake_raw_float(hall_targets, "HallLampRaw", res_h, "DIFFUSE", {"DIRECT", "INDIRECT"}, hi_samples)
            img_lamp = oidn_denoise_lightmap(lamp_raw, alb_h, nrm_h, os.path.join(out_dir, f"HbfHallLmLamp_{res_h}.png"), res_h, "HbfHallLmLamp")

            for raw in (alb_h, nrm_h, sky_raw, lamp_raw):
                bpy.data.images.remove(raw)
            _clear_col(sky_col)
            _clear_col(lamp_col)
            for o in hall_targets:
                o.data.uv_layers.active_index = 0
            add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmSky", img_sky)
            add_carrier_quad(cols["Hbf_MainHall"], "__HbfLmLamp", img_lamp)

        # 2. Hbf_UpperStadtbahn (2048 desktop / 512 phone, 1024s OIDN, platforms+tracks only)
        upper_targets = [o for o in cols["Hbf_UpperStadtbahn"].objects if _is_lightmap_target(o, upper=True)]
        if upper_targets:
            upper_targets = unwrap_lightmap_uv1(upper_targets, island_margin=0.002)
            res_u = 512 if phone else 2048
            setup_cycles_gpu(hi_samples)
            cols["Hbf_Tiefbahnhof"].hide_render = True
            lamp_col = bpy.data.collections.new("BakeLampsUpper")
            scene.collection.children.link(lamp_col)
            _add_upper_bake_lamps(lamp_col, inv_range)

            set_world_sky(0.0)
            lamp_col.hide_render = True
            _set_emissive_scale(mats, 0.0, saved_emissive)
            alb_u = bake_raw_float(upper_targets, "UpAlb", res_u, "DIFFUSE", {"COLOR"}, 4)
            nrm_u = bake_raw_float(upper_targets, "UpNrm", res_u, "NORMAL", set(), 4)

            set_world_sky(0.54 * inv_range, sun_disc=False)
            sky_raw = bake_raw_float(upper_targets, "UpSkyRaw", res_u, "DIFFUSE", {"DIRECT", "INDIRECT"}, hi_samples)
            img_usky = oidn_denoise_lightmap(sky_raw, alb_u, nrm_u, os.path.join(out_dir, f"HbfUpperLmSky_{res_u}.png"), res_u, "HbfUpperLmSky")

            set_world_sky(0.0)
            lamp_col.hide_render = False
            _set_emissive_scale(mats, inv_range, saved_emissive)
            lamp_raw = bake_raw_float(upper_targets, "UpLampRaw", res_u, "DIFFUSE", {"DIRECT", "INDIRECT"}, hi_samples)
            img_ulamp = oidn_denoise_lightmap(lamp_raw, alb_u, nrm_u, os.path.join(out_dir, f"HbfUpperLmLamp_{res_u}.png"), res_u, "HbfUpperLmLamp")

            for raw in (alb_u, nrm_u, sky_raw, lamp_raw):
                bpy.data.images.remove(raw)
            _clear_col(lamp_col)
            for o in upper_targets:
                o.data.uv_layers.active_index = 0
            add_carrier_quad(cols["Hbf_UpperStadtbahn"], "__HbfUpperLmSky", img_usky)
            add_carrier_quad(cols["Hbf_UpperStadtbahn"], "__HbfUpperLmLamp", img_ulamp)

        # 3. Hbf_Tiefbahnhof (1024 desktop / 512 phone, 512s OIDN, ZERO sky)
        tief_targets = [o for o in cols["Hbf_Tiefbahnhof"].objects if _is_lightmap_target(o)]
        if tief_targets:
            tief_targets = unwrap_lightmap_uv1(tief_targets, island_margin=0.004)
            res_t = 512 if phone else 1024
            t_samples = samples or (96 if phone else 512)
            setup_cycles_gpu(t_samples)
            cols["Hbf_Exterior"].hide_render = True
            cols["Hbf_UpperStadtbahn"].hide_render = True
            cols["Hbf_MainHall"].hide_render = True
            cols["Hbf_Tiefbahnhof"].hide_render = False
            lamp_col = bpy.data.collections.new("BakeLampsTief")
            scene.collection.children.link(lamp_col)
            _add_tief_bake_lamps(lamp_col, inv_range)

            set_world_sky(0.0)
            lamp_col.hide_render = True
            _set_emissive_scale(mats, 0.0, saved_emissive)
            alb_t = bake_raw_float(tief_targets, "TiefAlb", res_t, "DIFFUSE", {"COLOR"}, 4)
            nrm_t = bake_raw_float(tief_targets, "TiefNrm", res_t, "NORMAL", set(), 4)

            lamp_col.hide_render = False
            _set_emissive_scale(mats, inv_range, saved_emissive)
            tief_raw = bake_raw_float(tief_targets, "TiefRaw", res_t, "DIFFUSE", {"DIRECT", "INDIRECT"}, t_samples)
            img_tief = oidn_denoise_lightmap(tief_raw, alb_t, nrm_t, os.path.join(out_dir, f"HbfTiefLm_{res_t}.png"), res_t, "HbfTiefLm")

            for raw in (alb_t, nrm_t, tief_raw):
                bpy.data.images.remove(raw)
            _clear_col(lamp_col)
            for o in tief_targets:
                o.data.uv_layers.active_index = 0
            add_carrier_quad(cols["Hbf_Tiefbahnhof"], "__HbfTiefLm", img_tief)
    finally:
        for o, prev_hide in hidden_glass:
            o.hide_render = prev_hide
        _set_emissive_scale(mats, 1.0, saved_emissive)
        for c in cols.values():
            c.hide_render = False


def bake_site_envmaps(
    cols: dict[str, bpy.types.Collection],
    mats: dict[str, bpy.types.Material],
    out_dir: str,
    phone: bool = False,
) -> None:
    _bake_site_envmaps(cols, mats, out_dir, _add_hall_bake_lamps, phone=phone)
