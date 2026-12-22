"""Viaduct supports, exterior stone/iron walls, interior tiled walls, posters, benches and enamel signs for Paris Bir-Hakeim."""
import math
import bpy
import bmesh
from paris_bir_hakeim_geo import (
    BAY_COUNT, BAY_STEP, EAVE_OUT_Z, GROUND_DROP_Z, HALF_LEN, OUTER_HALF, STAIR_WELLS,
    add_box, add_strut, new_bm_obj, to_b,
)


def build_viaduct_supports(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], lamp_specs: list[dict]) -> None:
    """Paris Metro Line 6 steel under-deck girders, riveted cast-iron viaduct columns and limestone plinths down to street level."""
    bm_girder, bm_plinth = bmesh.new(), bmesh.new()
    add_box(bm_girder, -HALF_LEN, HALF_LEN, -5.72, 5.72, -1.68, -1.12)
    for side in (1, -1):
        ws0, ws1, wt0, wt1 = STAIR_WELLS[side]
        for sa, sb in ((-HALF_LEN, ws0), (ws1, HALF_LEN)):
            add_box(bm_girder, sa, sb, min(side * 5.72, side * OUTER_HALF), max(side * 5.72, side * OUTER_HALF), -1.68, -1.12)
        add_box(bm_girder, ws0 - 0.14, ws1 + 0.14, wt0 - 0.12, wt1 + 0.12, -2.62, -2.54)
        # Steel sides around the stairwell where it hangs below the deck, so no wall tile shows to the street.
        for t_side in (wt0 - 0.13, wt1 + 0.13):
            add_box(bm_girder, ws0 - 0.14, ws1 + 0.14, t_side - 0.03, t_side + 0.03, -2.62, -1.12)
        for s_side in (ws0 - 0.14, ws1 + 0.14):
            add_box(bm_girder, s_side - 0.03, s_side + 0.03, wt0 - 0.13, wt1 + 0.13, -2.62, -1.12)
        add_box(bm_girder, -HALF_LEN, HALF_LEN, side * (OUTER_HALF - 0.24), side * (OUTER_HALF + 0.08), -1.78, -0.18)
    for i in range(0, BAY_COUNT + 1, 2):
        s = -HALF_LEN + i * BAY_STEP
        t_lo = -5.65 if (-11.8 <= s <= -3.2) else -OUTER_HALF
        t_hi = 5.65 if (3.2 <= s <= 11.8) else OUTER_HALF
        add_box(bm_girder, s - 0.24, s + 0.24, t_lo, t_hi, -2.05, -1.55)
        for col_t in (-5.35, 0.0, 5.35):
            add_box(bm_plinth, s - 0.50, s + 0.50, col_t - 0.50, col_t + 0.50, GROUND_DROP_Z, GROUND_DROP_Z + 1.25)
            add_box(bm_plinth, s - 0.56, s + 0.56, col_t - 0.56, col_t + 0.56, GROUND_DROP_Z + 1.20, GROUND_DROP_Z + 1.38)
            add_box(bm_girder, s - 0.30, s + 0.30, col_t - 0.30, col_t + 0.30, GROUND_DROP_Z + 1.38, -1.95)
            add_box(bm_girder, s - 0.44, s + 0.44, col_t - 0.44, col_t + 0.44, -2.25, -1.85)
            for ds in (-1, 1):
                add_strut(bm_girder, to_b(s, col_t, -2.95), to_b(s + ds * 1.15, col_t, -1.90), 0.14, 0.18)
        if i < BAY_COUNT:
            for t_lamp in (-2.7, 2.7):
                lamp_specs.append({"type": "POINT", "pos": tuple(to_b(s + BAY_STEP, t_lamp, -3.2)), "energy": 90.0, "color": (1.0, 0.92, 0.80), "radius": 0.6})
    new_bm_obj(col, "BH_ViaductSteel", bm_girder, mats["exterior_steel"], uv_scale=0.45)
    new_bm_obj(col, "BH_ViaductPlinths", bm_plinth, mats["exterior_stone"], uv_scale=0.45)


def _add_wall_enamel_sign(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], s_pos: float, side: int, idx: int) -> None:
    wall_t, face_t = side * (OUTER_HALF - 0.14), side * (OUTER_HALF - 0.185)
    bm_navy, bm_brown, bm_w = bmesh.new(), bmesh.new(), bmesh.new()
    w = 1.56
    add_box(bm_navy, s_pos - w / 2, s_pos + w / 2, min(wall_t, face_t), max(wall_t, face_t), 2.38, 2.86)
    add_box(bm_brown, s_pos - w / 2 + 0.02, s_pos + w / 2 - 0.02, min(face_t, face_t - side * 0.008), max(face_t, face_t - side * 0.008), 2.18, 2.38)
    add_box(bm_w, s_pos - w / 2 + 0.02, s_pos + w / 2 - 0.02, min(face_t, face_t - side * 0.010), max(face_t, face_t - side * 0.010), 2.37, 2.39)
    new_bm_obj(col, f"BH_SignNavy_{idx}", bm_navy, mats["sign_navy"], uv_scale=1.0)
    new_bm_obj(col, f"BH_SignBrown_{idx}", bm_brown, mats["sign_brown"], uv_scale=1.0)
    new_bm_obj(col, f"BH_SignLine_{idx}", bm_w, mats["sign_white"], uv_scale=1.0)
    for text, size, z_c, tag in (("Bir-Hakeim", 0.24, 2.54, "Main"), ("Tour Eiffel", 0.115, 2.24, "Sub")):
        curve = bpy.data.curves.new(name=f"SignTxt_{tag}_{idx}", type="FONT")
        curve.body, curve.size, curve.align_x, curve.extrude = text, size, "CENTER", 0.004
        tobj = bpy.data.objects.new(f"BH_SignTxt_{tag}_{idx}", curve)
        col.objects.link(tobj)
        tobj.location = to_b(s_pos, face_t - side * 0.014, z_c)
        # side > 0 wall is at Blender -Y facing +Y (rot Z = pi); side < 0 wall is at +Y facing -Y (rot Z = 0).
        tobj.rotation_euler = (math.pi / 2.0, 0.0, math.pi if side > 0 else 0.0)
        bpy.ops.object.select_all(action="DESELECT")
        tobj.select_set(True)
        bpy.context.view_layer.objects.active = tobj
        bpy.ops.object.convert(target="MESH")
        tobj.data.materials.append(mats["sign_white"])


def build_walls_posters_and_furniture(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], lamp_specs: list[dict]) -> None:
    bm_tile, bm_ext, bm_ext_frame, bm_skirt, bm_frame, bm_tube, bm_seat = (bmesh.new() for _ in range(7))
    poster_bms = [bmesh.new() for _ in range(4)]

    for side in (1, -1):
        in_t, mid_t, out_t = side * (OUTER_HALF - 0.16), side * (OUTER_HALF - 0.06), side * (OUTER_HALF + 0.08)
        for i in range(BAY_COUNT):
            sa, sb = -HALF_LEN + i * BAY_STEP, -HALF_LEN + (i + 1) * BAY_STEP
            add_box(bm_skirt, sa, sb, min(in_t, mid_t), max(in_t, mid_t), -0.35, 0.24)
            add_box(bm_tile, sa, sb, min(in_t, mid_t), max(in_t, mid_t), 0.24, EAVE_OUT_Z + 0.04)
            add_box(bm_frame, sa + 0.35, sb - 0.35, min(in_t, in_t - side * 0.09), max(in_t, in_t - side * 0.09), 3.04, 3.52)
            # Outside: buff brick between riveted iron posts, under an iron eave band.
            add_box(bm_ext, sa, sb, min(mid_t, out_t), max(mid_t, out_t), -0.22, EAVE_OUT_Z + 0.12)
            add_box(bm_ext_frame, sa - 0.12, sa + 0.12, min(out_t, out_t + side * 0.08), max(out_t, out_t + side * 0.08), -0.22, EAVE_OUT_Z + 0.14)
            add_box(bm_ext_frame, sa, sb, min(out_t, out_t + side * 0.10), max(out_t, out_t + side * 0.10), EAVE_OUT_Z - 0.08, EAVE_OUT_Z + 0.16)

        for b in range(1, BAY_COUNT - 1, 2):
            sc = -HALF_LEN + (b + 0.5) * BAY_STEP
            if (side < 0 and b == 5) or (side > 0 and b == 7):
                continue
            pw, ph, py0, ft = 3.70, 2.02, 0.66, in_t - side * 0.03
            add_box(bm_frame, sc - pw / 2 - 0.07, sc + pw / 2 + 0.07, min(in_t, ft), max(in_t, ft), py0 - 0.07, py0 + ph + 0.07)
            p_bm = poster_bms[(b // 2 + (0 if side > 0 else 2)) % 4]
            uv_l = p_bm.loops.layers.uv.verify()
            pf = ft - side * 0.012
            v0, v1 = p_bm.verts.new(to_b(sc - pw / 2, pf, py0)), p_bm.verts.new(to_b(sc + pw / 2, pf, py0))
            v2, v3 = p_bm.verts.new(to_b(sc + pw / 2, pf, py0 + ph)), p_bm.verts.new(to_b(sc - pw / 2, pf, py0 + ph))
            face = p_bm.faces.new((v1, v0, v3, v2) if side > 0 else (v0, v1, v2, v3))
            for lp, uv in zip(face.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
                lp[uv_l].uv = uv
            lt = in_t - side * 0.24
            for ds_t in (-0.95, 0.95):
                add_box(bm_frame, sc + ds_t - 0.68, sc + ds_t + 0.68, lt - 0.06, lt + 0.06, py0 + ph + 0.24, py0 + ph + 0.30)
                add_box(bm_tube, sc + ds_t - 0.62, sc + ds_t + 0.62, lt - 0.035, lt + 0.035, py0 + ph + 0.20, py0 + ph + 0.24)
            lamp_specs.append({"type": "AREA", "pos": tuple(to_b(sc, in_t - side * 0.32, py0 + ph + 0.16)), "sx": 3.0, "sy": 0.25, "energy": 28.0, "color": (1.0, 0.97, 0.92), "rot": (0.35 * side, 0.0, 0.0)})

        for s_b in (-14.7, -1.75, 16.0):
            bt0 = in_t - side * 0.48
            add_box(bm_tile, s_b - 1.45, s_b + 1.45, min(in_t, bt0), max(in_t, bt0), 0.0, 0.40)
            for dx in (-0.92, 0.0, 0.92):
                st = in_t - side * 0.25
                add_box(bm_seat, s_b + dx - 0.22, s_b + dx + 0.22, st - 0.18, st + 0.18, 0.40, 0.45)
                add_box(bm_seat, s_b + dx - 0.22, s_b + dx + 0.22, min(in_t - side * 0.06, in_t - side * 0.11), max(in_t - side * 0.06, in_t - side * 0.11), 0.44, 0.80)

    new_bm_obj(col, "BH_MetroTileWalls", bm_tile, mats["metro_tile"], uv_scale=0.80)
    new_bm_obj(col, "BH_ExteriorWalls", bm_ext, mats["exterior_brick"], uv_scale=0.5)
    new_bm_obj(col, "BH_ExteriorFrames", bm_ext_frame, mats["exterior_steel"], uv_scale=0.6)
    new_bm_obj(col, "BH_WallSkirt", bm_skirt, mats["wall_skirt"], uv_scale=0.5)
    new_bm_obj(col, "BH_WallFrames", bm_frame, mats["steel_dark"], uv_scale=0.6)
    new_bm_obj(col, "BH_PosterTubes", bm_tube, mats["tube_glow"], uv_scale=1.0)
    new_bm_obj(col, "BH_ShellSeats", bm_seat, mats["shell_seat"], uv_scale=1.0)

    for i, p_bm in enumerate(poster_bms):
        if len(p_bm.faces):
            mesh = bpy.data.meshes.new(f"BH_Poster_{i}")
            p_bm.to_mesh(mesh)
            p_bm.free()
            mesh.materials.append(mats[f"poster_{i}"])
            col.objects.link(bpy.data.objects.new(f"BH_Poster_{i}", mesh))
        else:
            p_bm.free()
    # Each name stands in a bay without a poster.
    _add_wall_enamel_sign(col, mats, -14.7, -1, 0)
    _add_wall_enamel_sign(col, mats, 20.6, -1, 1)
    _add_wall_enamel_sign(col, mats, 20.6, 1, 2)
