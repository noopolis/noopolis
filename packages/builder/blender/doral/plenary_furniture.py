"""Plenary furniture for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
from classical_parts import TAU, _box_bm, _lathe_bm, _link
from mathutils import Matrix, Vector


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
