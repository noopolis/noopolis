"""Welcome garden geometry for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
from classical_parts import _box_bm, _link
from garden_plants import PlantMesh, mirrored, path_normals, smooth_path
from welcome_fittings import SUN_TO


def _build_welcome_garden(col, mats):
    # 8. REAL FORMAL COURTYARD GARDEN: limestone slab paving, scalloped fountain pool with a pale stone coping, clipped
    #    hedges on bark mulch, 4 cone trees and the pink, red and white bedding. All outlines are measured on the photo
    #    laid flat with the solved camera (metres, right half, mirrored at x = 0).
    hedge_front = mirrored([(0.0, -5.85), (1.5, -5.80), (2.6, -5.60), (3.2, -5.20), (3.55, -4.40), (3.75, -3.75), (4.4, -3.20), (5.2, -2.65), (5.75, -1.90), (6.1, -1.0), (6.25, -0.40)])
    hedge_pool = mirrored([(0.0, -3.25), (0.9, -3.0), (1.9, -2.8), (2.8, -2.8), (3.3, -2.6), (3.4, -2.2), (3.2, -1.7), (3.25, -1.0), (3.55, 0.0), (3.65, 0.8), (3.5, 1.7), (3.1, 2.3), (3.0, 3.2), (3.0, 3.9), (2.5, 4.4), (1.5, 4.45)])
    hedge_back = mirrored([(0.0, 6.35), (2.6, 6.35), (3.05, 6.1), (3.2, 5.5), (4.0, 5.1), (4.9, 4.5), (5.6, 3.5), (6.0, 2.95)])
    pool_edge = mirrored([(0.0, -2.60), (1.0, -2.45), (1.9, -2.20), (2.5, -1.90), (2.72, -1.35), (2.72, -0.6), (2.6, 0.2), (2.3, 1.0), (2.15, 1.6), (2.1, 2.25), (1.0, 2.30)])
    cones = [(sx * 6.6, 2.75, 1.78, 0.38) for sx in (-1.0, 1.0)] + [(sx * 6.95, 0.20, 1.82, 0.52) for sx in (-1.0, 1.0)]

    plants = PlantMesh(SUN_TO)
    plants.hedge(hedge_front, False, 0.42, 0.50)
    plants.hedge(hedge_pool, True, 0.35, 0.41)
    plants.hedge(hedge_back, False, 0.40, 0.45)
    for s in (-1.0, 1.0):
        plants.hedge([(s * 7.95, 9.20), (s * 15.0, 9.20), (s * 23.4, 9.20)], False, 0.70, 0.96, z0=0.32, density=190.0)
        plants.hedge([(s * 24.68, -14.2), (s * 24.68, -2.0), (s * 24.68, 11.4)], False, 0.44, 0.52, density=150.0)
        plants.hedge([(s * 10.2, -15.17), (s * 17.0, -15.17), (s * 24.0, -15.17)], False, 0.44, 0.52, density=150.0)
    for cx_t, cy_t, h_t, r_t in cones:
        plants.cone(cx_t, cy_t, h_t, r_t)
    keep_out = [(cx_t, cy_t, r_t + 0.10) for cx_t, cy_t, _, r_t in cones]
    rim = smooth_path(hedge_front, False, 0.16)
    rim_n = path_normals(rim, False)
    bed_in = [(x + nx * 0.36, y + ny * 0.36) for (x, y), (nx, ny) in zip(rim, rim_n)]
    bed_out = [(-7.3 * math.cos(a), -8.9 * math.sin(a)) for a in (math.radians(5.0 + 170.0 * i / (len(rim) - 1)) for i in range(len(rim)))]
    plants.bed(bed_in, bed_out, (0.70, 1.45), 170.0, 330.0, keep_out)
    for s in (-1.0, 1.0):
        back = smooth_path([(s * x, y) for x, y in ((3.2, 5.5), (4.0, 5.1), (4.9, 4.5), (5.6, 3.5), (5.95, 3.1))], False, 0.16)
        back_n = path_normals(back, False)
        plants.bed([(x - s * nx * 0.32, y - s * ny * 0.32) for (x, y), (nx, ny) in zip(back, back_n)],
                   [(x - s * nx * 1.25, y - s * ny * 1.25) for (x, y), (nx, ny) in zip(back, back_n)], (0.0, 0.25), 170.0, 330.0, keep_out)
    _link(plants.build("Welcome_Quatrefoil_Garden_Plants", [mats["card_plants"], mats["hedge_tile"], mats["bed_tile"]]), col)

    # Ground that carries the baked sun and shade: 0=garden_stone, 1=pool_coping, 2=mulch
    bm_f = bmesh.new()
    f = bm_f.faces.new([bm_f.verts.new(p) for p in ((-13.0, -12.0, 0.0), (13.0, -12.0, 0.0), (13.0, 9.7, 0.0), (-13.0, 9.7, 0.0))])
    f.material_index = 0

    def _add_ribbon(path: list[tuple[float, float]], closed: bool, o_in: float, o_out: float, z_in: float, z_out: float, m_i: int, uniform: bool = False) -> None:
        nrm = path_normals(path, closed)
        wob = [0.0 if uniform else 0.012 * math.sin(i * 1.7) + 0.02 * math.sin(i * 0.61) for i in range(len(path))]
        va = [bm_f.verts.new((x + nx * (o_in - w), y + ny * (o_in - w), z_in)) for (x, y), (nx, ny), w in zip(path, nrm, wob)]
        vb = [bm_f.verts.new((x + nx * (o_out + w), y + ny * (o_out + w), z_out)) for (x, y), (nx, ny), w in zip(path, nrm, wob)]
        for i in range(len(path) if closed else len(path) - 1):
            j = (i + 1) % len(path)
            fr = bm_f.faces.new((va[i], vb[i], vb[j], va[j]))
            fr.material_index = m_i

    for pts_h, closed, half_t in ((hedge_front, False, 0.21), (hedge_pool, True, 0.175), (hedge_back, False, 0.20)):
        _add_ribbon(smooth_path(pts_h, closed, 0.16), closed, -half_t - 0.17, half_t + 0.17, 0.012, 0.012, 2)
    # Bark under the bedding and around the rim
    for a_in, a_out in zip(zip(bed_in, bed_in[1:]), zip(bed_out, bed_out[1:])):
        grow = 1.035
        fr = bm_f.faces.new([bm_f.verts.new((x, y, 0.010)) for x, y in (a_in[0], (a_out[0][0] * grow, a_out[0][1] * grow), (a_out[1][0] * grow, a_out[1][1] * grow), a_in[1])])
        fr.material_index = 2
    edge = smooth_path(pool_edge, True, 0.16)
    _add_ribbon(edge, True, 0.0, 0.22, 0.35, 0.35, 1, True)
    _add_ribbon(edge, True, 0.22, 0.22, 0.35, 0.0, 1, True)
    _add_ribbon(edge, True, 0.0, 0.0, 0.05, 0.35, 1, True)
    for fc in bm_f.faces:
        fc.normal_update()
        if fc.normal.z < -0.5 and min(v.co.z for v in fc.verts) > 0.005:
            fc.normal_flip()
    f_mesh = bpy.data.meshes.new("Welcome_Garden_Ground")
    bm_f.to_mesh(f_mesh)
    bm_f.free()
    for _m in (mats["garden_stone"], mats["pool_coping"], mats["mulch"]):
        f_mesh.materials.append(_m)
    _link(bpy.data.objects.new("Welcome_Garden_Ground", f_mesh), col)

    # Paving beyond the baked ground, the event runner on the arrival edge and the pool water
    bm_g = bmesh.new()
    for bw, bd, bx, by in ((48.0, 2.5, 0.0, -13.25), (11.0, 23.5, -18.5, -0.25), (11.0, 23.5, 18.5, -0.25), (26.0, 1.8, 0.0, 10.6)):
        _box_bm(bm_g, bw, bd, 0.08, (bx, by, -0.04), mat_idx=0)
    # Event carpet: laid by hand, so its outline and its surface are never quite straight, with a folded edge
    nx_r, ny_r = 90, 18
    rows = []
    for iy in range(ny_r + 1):
        row = []
        for ix in range(nx_r + 1):
            x, y = -9.0 + 18.0 * ix / nx_r, -14.45 + 3.2 * iy / ny_r
            rim = min(ix, nx_r - ix, iy, ny_r - iy)
            sway = 0.012 * math.sin(x * 1.9 + 0.7) + 0.007 * math.sin(x * 4.3)
            lift = 0.004 if rim == 0 else 0.016 + 0.0035 * math.sin(x * 2.3 + y * 1.7) + 0.003 * math.sin(x * 0.9 - y * 3.1)
            row.append(bm_g.verts.new((x + 0.012 * math.sin(y * 3.3), y + sway, lift)))
        rows.append(row)
    for low_r, up_r in zip(rows, rows[1:]):
        for ix in range(nx_r):
            fr = bm_g.faces.new((low_r[ix], low_r[ix + 1], up_r[ix + 1], up_r[ix]))
            fr.material_index, fr.smooth = 2, True
    # Stone kerb round the terrace with a strip of bark outside it, so the paving never ends on bare lawn
    for bw, bd, bx, by in ((48.6, 0.30, 0.0, -14.65), (0.30, 26.3, -24.15, -1.35), (0.30, 26.3, 24.15, -1.35)):
        _box_bm(bm_g, bw, bd, 0.30, (bx, by, -0.11), mat_idx=3, bevel=0.015)
    for bw, bd, bx, by in ((0.70, 26.3, -24.65, -1.35), (0.70, 26.3, 24.65, -1.35), (14.4, 0.70, -17.1, -15.15), (14.4, 0.70, 17.1, -15.15)):
        _box_bm(bm_g, bw, bd, 0.16, (bx, by, -0.06), mat_idx=4)
    fan = [bm_g.verts.new((x, y, 0.15)) for x, y in edge]
    vc_w = bm_g.verts.new((0.0, 0.0, 0.15))
    for i in range(len(fan)):
        fw = bm_g.faces.new((vc_w, fan[i], fan[(i + 1) % len(fan)]))
        fw.material_index = 1
        fw.normal_update()
        if fw.normal.z < 0:
            fw.normal_flip()
    g_mesh = bpy.data.meshes.new("Welcome_Quatrefoil_Garden")
    bm_g.to_mesh(g_mesh)
    bm_g.free()
    for _m in (mats["garden_stone_far"], mats["pool_water"], mats["event_runner"], mats["kerb_far"], mats["mulch_far"]):
        g_mesh.materials.append(_m)
    _link(bpy.data.objects.new("Welcome_Quatrefoil_Garden", g_mesh), col)
