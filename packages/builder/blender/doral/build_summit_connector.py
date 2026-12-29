"""Build, GI-bake (Cycles Metal GPU), and export the continuous architectural connectors for the uncut Doral G20 walk:
  1. Sunlit Palm-Lined Limestone & Red-Carpet Promenade (Porte-Cochere -> Welcome Spot)
  2. Grand Doral Interior Summit Corridor (Welcome Spot open double doors -> Plenary Hall South double doors):
       - Warm yellow-cream classically paneled gallery with solid raised mouldings, champagne-gold chair rail & cornice
       - Real PnP-rectified Doral patterned ballroom carpet + 5 wide red-carpeted transition steps down to Plenary level
       - Arched sunlit garden windows on West wall, framed G20 MIAMI 2026 banners on East wall, warm brass wall sconces
       - Open classical mahogany double ballroom doors framing Plenary Hall ahead (zero holes, zero black walls!)
  3. VIP Interior Vestibule (Plenary Hall West double doors -> Bilateral Room Left doorway)
  4. Sunlit Shaded Colonnade Bridge (Bilateral Room Right white door -> Family Terrace upper red-carpeted landing)

All placed in ENTRANCE_ORIGIN local meters (Blender Z-up; glTF export converts to Y-up automatically!).
Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_summit_connector.py
"""
from __future__ import annotations

import json
import math
import os
import sys
import bmesh
import bpy
from mathutils import Matrix, Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from materials import PBR_ROOT, make_emissive, make_metal
from classical_parts import TAU, _box_bm, _lathe_bm, _link, create_corinthian_column_mesh
from venue_lightmap import bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
BTEX_DIR = os.path.join(SOURCE_DIR, "bilateral-tex")
TEX_CACHE = os.path.join(SOURCE_DIR, "baked-tex-connector")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-summit-connector"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)


def _make_scan_mat(
    name: str,
    folder: str,
    tint: tuple[float, float, float],
    mix: float,
    rough: float,
    nor_str: float = 0.22,
    nor_folder: str | None = None,
) -> bpy.types.Material:
    os.makedirs(TEX_CACHE, exist_ok=True)
    src_diff = os.path.join(PBR_ROOT, folder, "diff.jpg")
    nf = nor_folder or folder
    src_nor = os.path.join(PBR_ROOT, nf, "nor_gl.jpg")
    dst_diff = os.path.join(TEX_CACHE, f"{name}_diff.png")
    img = bpy.data.images.load(src_diff, check_existing=False)
    img.scale(512, 512)
    px = list(img.pixels[:])
    tr, tg, tb = tint
    imix = 1.0 - mix
    for i in range(0, len(px), 4):
        px[i] = min(1.0, px[i] * imix + tr * mix)
        px[i + 1] = min(1.0, px[i + 1] * imix + tg * mix)
        px[i + 2] = min(1.0, px[i + 2] * imix + tb * mix)
    img.pixels.foreach_set(px)
    img.filepath_raw = dst_diff
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)

    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bs.inputs:
        bs.inputs["Sheen Weight"].default_value = 0.0
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = bpy.data.images.load(dst_diff, check_existing=True)
    td.image.colorspace_settings.name = "sRGB"
    nt.links.new(td.outputs["Color"], bs.inputs["Base Color"])
    if os.path.exists(src_nor) and nor_str > 0.0:
        dst_nor = os.path.join(TEX_CACHE, f"{name}_nor.png")
        if not os.path.exists(dst_nor):
            ni = bpy.data.images.load(src_nor, check_existing=False)
            ni.scale(512, 512)
            ni.filepath_raw = dst_nor
            ni.file_format = "PNG"
            ni.save()
            bpy.data.images.remove(ni)
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(dst_nor, check_existing=True)
        tn.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = nor_str
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"])
    return m


def _make_img_mat(name: str, path: str, rough: float = 0.88) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    if "Sheen Weight" in bs.inputs:
        bs.inputs["Sheen Weight"].default_value = 0.0
    if "Specular IOR Level" in bs.inputs:
        bs.inputs["Specular IOR Level"].default_value = 0.06
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = bpy.data.images.load(path, check_existing=True)
    td.image.colorspace_settings.name = "sRGB"
    nt.links.new(td.outputs["Color"], bs.inputs["Base Color"])
    return m


def _apply_box_uv(mesh: bpy.types.Mesh, density: float = 0.45, skip_mat_indices: set[int] | None = None) -> None:
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        if skip_mat_indices and f.material_index in skip_mat_indices:
            continue
        n = f.normal.normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            p = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv].uv = (p.x * density, p.y * density)
            elif ax >= ay:
                loop[uv].uv = (p.y * density, p.z * density)
            else:
                loop[uv].uv = (p.x * density, p.z * density)
    bm.to_mesh(mesh)
    bm.free()


def _build_connectors(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    """Note coordinate convention:
      glTF (gx, gy, gz) <-> Blender (bx = gx, by = -gz, bz = gy).
      Walk progression in glTF Z goes from Entrance (gz=0) -> South (+gz -> negative Blender Y):
        - Porte-Cochere apron ends around gx=-26..-14, gz=+16 (by=-16)
        - Welcome Spot placed at gx=-26, gy=0, gz=+48 (by=-48), yaw=PI:
            * Welcome foreground red carpet starts at gz=+34.6 (by=-34.6)
            * Welcome open French doors sit at gz=+60.4 (by=-60.4), floor bz=0.85
        - Grand Summit Corridor runs gx=-26 (width 6.4m: -29.2..-22.8), gz=+60.4..+82.0 (by=-60.4..-82.0):
            * Floor bz=0.85 from by=-60.4..-76.5, then 5 wide red-carpeted steps down to bz=0.0 at by=-79.5..-82.0!
            * Open grand mahogany double doors at by=-82.0 directly into Plenary Hall!
        - Plenary Hall placed at gx=-26, gy=0, gz=+93.5 (by=-93.5), yaw=PI:
            * South wall sits at by=-82.0 (gx=-26 -> flush with Corridor!)
            * West wall (local x=-18.5 rotated PI -> gx = -26 + 18.5 = -7.5) sits at gx=-7.5, by=-93.5!
        - VIP Vestibule connects Plenary East doorway (gx=-7.5, by=-93.5) -> Bilateral Left doorway (gx=-2.7, by=-93.5)!
        - Bilateral Room placed at gx=+1.5, gy=0, gz=+93.5 (by=-93.5), yaw=0:
            * Left wall at gx=-2.7, Right white door at gx=+4.06, by=-92.77!
        - Terrace Loggia Bridge connects Bilateral Right door (gx=+4.06, by=-92.77) -> Family Terrace colonnade (gx=+8.5, by=-94.5)!
    """
    # Mat list:
    # 0=cream_wall (bilateral damask!), 1=trim_white, 2=doral_carpet, 3=scarlet_carpet, 4=walnut_door,
    # 5=brass_gold, 6=limestone_pave, 7=warm_sconce, 8=garden_window, 9=plant_leaf, 10=bench_leather
    mat_list = [
        mats["cream_wall"], mats["trim_white"], mats["doral_carpet"], mats["scarlet_carpet"],
        mats["walnut_door"], mats["brass_gold"], mats["limestone_pave"], mats["warm_sconce"],
        mats["sky_window"], mats["plant_leaf"], mats["bench_leather"],
    ]

    # --- PART A: Sunlit Limestone & Red-Carpet Garden Promenade (Porte-Cochere z=0.0 -> Welcome Spot ground z=+0.30m!) ---
    bm_p = bmesh.new()
    # Broad travertine courtyard linking Porte-Cochere apron cleanly East & South to Welcome Spot carpet (no void.)
    _box_bm(bm_p, 28.0, 26.0, 0.14, (-1.0, -23.5, 0.05), mat_idx=6)
    # 2 gentle broad ceremonial travertine transition steps raising the promenade smoothly from z=0.06 to Welcome ground z=0.30m.
    _box_bm(bm_p, 22.0, 12.0, 0.16, (6.0, -30.5, 0.14), mat_idx=6)
    _box_bm(bm_p, 24.0, 6.0, 0.28, (6.0, -34.5, 0.16), mat_idx=6)
    # Ceremonial scarlet arrival carpet runner guiding leaders from Porte-Cochere South-East straight to Welcome Spot.
    _box_bm(bm_p, 16.0, 4.4, 0.03, (-2.0, -18.5, 0.135), mat_idx=3)
    _box_bm(bm_p, 4.8, 12.0, 0.03, (6.0, -24.0, 0.135), mat_idx=3)
    _box_bm(bm_p, 4.8, 7.5, 0.03, (6.0, -32.2, 0.315), mat_idx=3)
    # Low warm cream garden parapet kerbs framing the promenade
    for sx in (-13.2, 13.8):
        _box_bm(bm_p, 0.45, 22.0, 0.85, (sx, -25.0, 0.44), mat_idx=0, bevel=0.02)
        _box_bm(bm_p, 0.54, 22.2, 0.10, (sx, -25.0, 0.90), mat_idx=1, bevel=0.015)
    # Low sunlit cream garden screen walls flanking Promenade (capped at z=4.35m so Welcome's oval 2nd floor rises into open sky.)
    _box_bm(bm_p, 3.6, 48.0, 4.25, (19.6, -39.0, 2.12), mat_idx=0)
    _box_bm(bm_p, 4.2, 48.4, 0.32, (19.4, -39.0, 4.35), mat_idx=1, bevel=0.02)
    _box_bm(bm_p, 4.8, 42.0, 4.25, (-9.2, -43.0, 2.12), mat_idx=0)
    _box_bm(bm_p, 5.4, 42.4, 0.32, (-9.0, -43.0, 4.35), mat_idx=1, bevel=0.02)
    pm = bpy.data.meshes.new("Summit_Promenade")
    bm_p.to_mesh(pm)
    bm_p.free()
    for _m in mat_list:
        pm.materials.append(_m)
    _apply_box_uv(pm, 0.40)
    p_obj = bpy.data.objects.new("Summit_Promenade", pm)
    _link(p_obj, col)

    # Fluted columns along East garden promenade colonnade
    col_m = create_corinthian_column_mesh("Promenade_Col", 5.6, 0.30, mats["trim_white"], mats["limestone_pave"], with_pedestal=False, flutes=12)
    col_objs = []
    for k in range(5):
        co = bpy.data.objects.new(f"Promenade_Col_{k}", col_m)
        co.location = (16.4, -16.0 - k * 5.0, 0.08)
        _link(co, col)
        col_objs.append(co)

    # --- PART B: Grand Doral Interior Summit Corridor (LEVEL floor z=+1.15m from Welcome open doors by=-60.5 -> Plenary by=-82.0!) ---
    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    cx, w_c = 6.0, 7.8
    y0, y1 = -60.5, -82.0
    z_fl = 1.15
    z_ceil = z_fl + 5.42  # 6.57m -> flush with Plenary Hall ceiling (1.15 + 5.45 = 6.60m).

    # Solid structural subfloor slab under entire corridor + level top Doral patterned carpet quad with VERIFIED +Z normal.
    _box_bm(bm_c, w_c + 0.8, abs(y1 - y0) + 1.0, z_fl - 0.01, (cx, 0.5 * (y0 + y1), (z_fl - 0.01) * 0.5), mat_idx=6)
    v0 = bm_c.verts.new((cx - w_c * 0.5, y1 - 0.4, z_fl + 0.01))
    v1 = bm_c.verts.new((cx + w_c * 0.5, y1 - 0.4, z_fl + 0.01))
    v2 = bm_c.verts.new((cx + w_c * 0.5, y0 + 0.3, z_fl + 0.01))
    v3 = bm_c.verts.new((cx - w_c * 0.5, y0 + 0.3, z_fl + 0.01))
    fc = bm_c.faces.new((v0, v1, v2, v3))
    fc.material_index = 2
    fc.normal_update()
    if fc.normal.z < 0.0:
        fc.normal_flip()
    for lp, uv in zip(fc.loops, [(0, 0), (9.5, 0), (9.5, 27.0), (0, 27.0)]):
        lp[uv_c].uv = uv
    # Ceremonial scarlet carpet runner extending flush into Welcome open doorway (by=-59.8..-82.2 -> no black crack at Stop 5.)
    _box_bm(bm_c, 2.4, abs(y1 - y0) + 1.0, 0.018, (cx, 0.5 * (y0 + y1) + 0.35, z_fl + 0.018), mat_idx=3)

    # Coffered warm cream ceiling (z = 6.57m)
    _box_bm(bm_c, w_c + 0.8, abs(y1 - y0) + 1.0, 0.26, (cx, 0.5 * (y0 + y1), z_ceil + 0.13), mat_idx=0)
    for k in range(7):
        by_b = y0 - 1.5 - k * 3.1
        _box_bm(bm_c, w_c + 0.2, 0.32, 0.26, (cx, by_b, z_ceil - 0.12), mat_idx=1, bevel=0.015)

    # Left (West) & Right (East) corridor walls with thick classical mouldings, gold chair rail, sunlit windows & warm brass sconces.
    len_c = abs(y1 - y0) + 0.8
    h_wall = z_ceil - z_fl
    for s in (-1.0, 1.0):
        wx = cx + s * (w_c * 0.5 + 0.15)
        _box_bm(bm_c, 0.30, len_c, z_ceil, (wx, 0.5 * (y0 + y1), z_ceil * 0.5), mat_idx=0)
        ix = cx + s * (w_c * 0.5 - 0.02)
        _box_bm(bm_c, 0.08, len_c, 0.22, (ix, 0.5 * (y0 + y1), z_fl + 0.11), mat_idx=1, bevel=0.01)
        _box_bm(bm_c, 0.07, len_c, 0.12, (ix, 0.5 * (y0 + y1), z_fl + 1.15), mat_idx=5, bevel=0.01)
        _box_bm(bm_c, 0.14, len_c, 0.22, (ix, 0.5 * (y0 + y1), z_ceil - 0.14), mat_idx=1, bevel=0.015)
        for k in range(6):
            by_k = y0 - 2.0 - k * 3.35
            _box_bm(bm_c, 0.055, 2.35, 0.06, (ix, by_k, z_fl + 1.45), mat_idx=1, bevel=0.008)
            _box_bm(bm_c, 0.055, 2.35, 0.06, (ix, by_k, z_ceil - 0.55), mat_idx=1, bevel=0.008)
            _box_bm(bm_c, 0.055, 0.06, h_wall - 2.0, (ix, by_k - 1.15, 0.5 * (z_fl + 1.45 + z_ceil - 0.55)), mat_idx=1, bevel=0.008)
            _box_bm(bm_c, 0.055, 0.06, h_wall - 2.0, (ix, by_k + 1.15, 0.5 * (z_fl + 1.45 + z_ceil - 0.55)), mat_idx=1, bevel=0.008)
            sy_s = by_k - 1.68
            if sy_s > y1 + 0.8:
                _box_bm(bm_c, 0.10, 0.14, 0.34, (ix - s * 0.05, sy_s, z_fl + 2.45), mat_idx=5, bevel=0.01)
                _box_bm(bm_c, 0.14, 0.18, 0.22, (ix - s * 0.10, sy_s, z_fl + 2.66), mat_idx=7, bevel=0.02)
            if s < 0 and k % 2 == 1:
                # Soft sunlit garden-vista window with mapped palm/sky/lawn texture (UV0 0..1, no burnt white.)
                w_y0, w_y1 = by_k - 0.92, by_k + 0.92
                w_z0, w_z1 = z_fl + 1.54, z_fl + 4.16
                wv0 = bm_c.verts.new((ix + 0.04, w_y0, w_z0))
                wv1 = bm_c.verts.new((ix + 0.04, w_y1, w_z0))
                wv2 = bm_c.verts.new((ix + 0.04, w_y1, w_z1))
                wv3 = bm_c.verts.new((ix + 0.04, w_y0, w_z1))
                fw = bm_c.faces.new((wv0, wv1, wv2, wv3))
                fw.material_index = 8
                fw.normal_update()
                if fw.normal.x < 0.0:
                    fw.normal_flip()
                for lp, uv in zip(fw.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                    lp[uv_c].uv = uv
                _box_bm(bm_c, 0.08, 1.96, 0.08, (ix + 0.05, by_k, z_fl + 1.52), mat_idx=1)
                _box_bm(bm_c, 0.08, 1.96, 0.08, (ix + 0.05, by_k, z_fl + 4.18), mat_idx=1)
                _box_bm(bm_c, 0.08, 0.07, 2.66, (ix + 0.05, by_k, z_fl + 2.85), mat_idx=1)
                _box_bm(bm_c, 0.08, 1.92, 0.06, (ix + 0.05, by_k, z_fl + 2.85), mat_idx=1)

    # Bilateral-style Corridor & Vestibule dressing: TWO lush potted resort palms in classical urns + TWO tufted cream leather benches.
    def _add_potted_palm(px: float, py: float, pz: float) -> None:
        before_p = set(bm_c.verts)
        _lathe_bm(bm_c, [
            (0.24, pz), (0.22, pz + 0.08), (0.14, pz + 0.22),
            (0.30, pz + 0.50), (0.34, pz + 0.64), (0.28, pz + 0.68), (0.24, pz + 0.56),
        ], sides=14, mat_idx=1, cap_bottom=True)
        for v in (set(bm_c.verts) - before_p):
            v.co.x += px
            v.co.y += py
        # 14 gracefully arched indoor parlor palm fronds rising naturally from urn
        for k in range(14):
            ang = k * TAU / 14.0 + 0.2
            pitch = math.radians(22.0 + (k % 3) * 16.0)
            flen = 0.72 + (k % 2) * 0.18
            rot = Matrix.Rotation(ang, 4, "Z") @ Matrix.Rotation(pitch, 4, "Y")
            orig = Vector((px, py, pz + 0.62))
            pts = [
                Vector((0.0, 0.0, 0.0)),
                Vector((flen * 0.45, -0.11, flen * 0.34)),
                Vector((flen * 0.45, 0.11, flen * 0.34)),
                Vector((flen, 0.0, flen * 0.08)),
                Vector((flen * 0.48, 0.0, flen * 0.40)),
            ]
            vs = [bm_c.verts.new(orig + (rot @ pt)) for pt in pts]
            for tri in ((vs[0], vs[1], vs[4]), (vs[0], vs[4], vs[2]), (vs[1], vs[3], vs[4]), (vs[4], vs[3], vs[2])):
                fp = bm_c.faces.new(tri)
                fp.material_index = 9
                fp.smooth = True

    def _add_corridor_bench(bx: float, by: float, bz: float) -> None:
        # Classical dark walnut framed tufted cream leather corridor bench (recessed cleanly along wall.)
        _box_bm(bm_c, 0.54, 1.85, 0.14, (bx, by, bz + 0.44), mat_idx=10, bevel=0.025)
        _box_bm(bm_c, 0.58, 1.92, 0.07, (bx, by, bz + 0.35), mat_idx=4, bevel=0.01)
        for sx in (-0.23, 0.23):
            for sy in (-0.86, 0.86):
                _box_bm(bm_c, 0.06, 0.06, 0.36, (bx + sx, by + sy, bz + 0.18), mat_idx=4)
        for sy in (-0.92, 0.92):
            _box_bm(bm_c, 0.54, 0.08, 0.20, (bx, by + sy, bz + 0.56), mat_idx=10, bevel=0.02)

    # Two classical potted palms flanking the Plenary portal inside the Grand Corridor + two tufted cream benches.
    _add_potted_palm(cx - 2.35, y1 + 0.95, z_fl)
    _add_potted_palm(cx + 2.35, y1 + 0.95, z_fl)
    _add_corridor_bench(cx + 3.22, -68.5, z_fl)
    _add_corridor_bench(cx + 3.22, -74.5, z_fl)
    # Two potted palms framing the Bilateral VIP Vestibule corners (Stop 8.)
    _add_potted_palm(25.2, -91.85, z_fl)
    _add_potted_palm(28.5, -95.15, z_fl)

    # North header cleanly sealing above Welcome porch roof
    _box_bm(bm_c, w_c, 0.32, z_ceil - (z_fl + 3.25), (cx, y0, 0.5 * (z_ceil + z_fl + 3.25)), mat_idx=0)

    # South grand portal framing Plenary Hall (3.2m x 3.4m OPEN doorway + swung-open mahogany double doors + sealed ceiling header.)
    for sx in (-2.85, 2.85):
        _box_bm(bm_c, 2.5, 0.44, z_ceil + 0.4, (cx + sx, y1, (z_ceil + 0.4) * 0.5), mat_idx=0)
    _box_bm(bm_c, w_c + 0.8, 0.44, z_ceil - (z_fl + 3.40) + 0.55, (cx, y1, 0.5 * (z_ceil + z_fl + 3.40) + 0.25), mat_idx=0)
    _box_bm(bm_c, w_c + 0.8, 0.50, 0.34, (cx, y1 + 0.22, z_ceil - 0.10), mat_idx=1, bevel=0.015)
    _box_bm(bm_c, 3.48, 0.44, 0.16, (cx, y1, z_fl + 3.44), mat_idx=1, bevel=0.015)
    for s in (-1.0, 1.0):
        _box_bm(bm_c, 0.16, 0.44, 3.45, (cx + s * 1.66, y1, z_fl + 1.72), mat_idx=1, bevel=0.015)
        ang_d = s * math.radians(72.0)
        dm = Matrix.Translation((cx + s * 1.56, y1 - 0.10, z_fl + 1.65)) @ Matrix.Rotation(ang_d, 4, "Z") @ Matrix.Translation((-s * 0.72, 0.0, 0.0)) @ Matrix.Diagonal((1.44, 0.08, 3.25, 1.0))
        ret = bmesh.ops.create_cube(bm_c, size=1.0, matrix=dm)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 4

    # --- PART C: VIP Interior Vestibule (LEVEL z=+1.15m, Plenary East wall gx=+24.5 -> Bilateral Left wall gx=+29.3, by=-93.5) ---
    vx0, vx1, vy_c = 24.3, 29.5, -93.5
    vw_y, vh_z = 4.4, 4.15
    _box_bm(bm_c, abs(vx1 - vx0) + 0.6, vw_y + 0.6, z_fl - 0.01, (0.5 * (vx0 + vx1), vy_c, (z_fl - 0.01) * 0.5), mat_idx=6)
    vv0 = bm_c.verts.new((vx0, vy_c - vw_y * 0.5, z_fl + 0.01))
    vv1 = bm_c.verts.new((vx1, vy_c - vw_y * 0.5, z_fl + 0.01))
    vv2 = bm_c.verts.new((vx1, vy_c + vw_y * 0.5, z_fl + 0.01))
    vv3 = bm_c.verts.new((vx0, vy_c + vw_y * 0.5, z_fl + 0.01))
    fv = bm_c.faces.new((vv0, vv1, vv2, vv3))
    fv.material_index = 2
    fv.normal_update()
    if fv.normal.z < 0.0:
        fv.normal_flip()
    for lp, uv in zip(fv.loops, [(0, 0), (6.8, 0), (6.8, 5.5), (0, 5.5)]):
        lp[uv_c].uv = uv
    _box_bm(bm_c, abs(vx1 - vx0) + 0.4, vw_y + 0.6, 0.22, (0.5 * (vx0 + vx1), vy_c, z_fl + vh_z + 0.11), mat_idx=0)
    for sy in (-1.0, 1.0):
        wy = vy_c + sy * (vw_y * 0.5 + 0.14)
        _box_bm(bm_c, abs(vx1 - vx0) + 0.4, 0.28, vh_z + z_fl, (0.5 * (vx0 + vx1), wy, (vh_z + z_fl) * 0.5), mat_idx=0)
        iy = vy_c + sy * (vw_y * 0.5 - 0.02)
        _box_bm(bm_c, abs(vx1 - vx0), 0.06, 0.20, (0.5 * (vx0 + vx1), iy, z_fl + 0.10), mat_idx=1, bevel=0.01)
        _box_bm(bm_c, abs(vx1 - vx0), 0.06, 0.12, (0.5 * (vx0 + vx1), iy, z_fl + 1.10), mat_idx=5, bevel=0.01)
        _box_bm(bm_c, 0.18, 0.14, 0.22, (0.5 * (vx0 + vx1), iy - sy * 0.08, z_fl + 2.55), mat_idx=7, bevel=0.02)
    for dx in (vx0 + 0.15, vx1 - 0.15):
        _box_bm(bm_c, 0.26, 2.50, 0.16, (dx, vy_c, z_fl + 2.95), mat_idx=1, bevel=0.012)
        for sy in (-1.22, 1.22):
            _box_bm(bm_c, 0.26, 0.14, 2.95, (dx, vy_c + sy, z_fl + 1.47), mat_idx=1, bevel=0.012)

    # --- PART D: Sunlit Terrace Colonnade Bridge (LEVEL z=+1.15m, Bilateral Right door gx=+36.06 -> Terrace upper landing gx=+58!) ---
    _box_bm(bm_c, 26.0, 12.0, z_fl + 0.04, (48.0, -96.5, (z_fl + 0.04) * 0.5 - 0.04), mat_idx=6)
    _box_bm(bm_c, 22.0, 4.4, 0.03, (46.8, -94.0, z_fl + 0.015), mat_idx=3)
    # Warm sunlit cream colonnade ceiling & open classical cornice linking Bilateral exit smoothly under Terrace gallery.
    _box_bm(bm_c, 16.0, 7.5, 0.32, (44.0, -93.5, z_fl + 4.45), mat_idx=0)
    _box_bm(bm_c, 0.30, 1.45, 0.16, (36.15, -92.77, z_fl + 2.38), mat_idx=1, bevel=0.01)

    cm = bpy.data.meshes.new("Summit_Corridor_Connectors")
    bm_c.to_mesh(cm)
    bm_c.free()
    for _m in mat_list:
        cm.materials.append(_m)
    _apply_box_uv(cm, 0.42, skip_mat_indices={2, 8})
    c_obj = bpy.data.objects.new("Summit_Corridor_Connectors", cm)
    _link(c_obj, col)

    # Join Promenade + columns into one exterior mesh, keep Corridor_Connectors as interior mesh for clean 2-tile GI bake.
    bpy.ops.object.select_all(action="DESELECT")
    for o in [p_obj] + col_objs:
        o.data = o.data.copy()
        o.select_set(True)
    bpy.context.view_layer.objects.active = p_obj
    bpy.ops.object.join()
    prom_merged = bpy.context.view_layer.objects.active
    prom_merged.name = "Summit_Promenade_Ext"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return [prom_merged, c_obj]


def _setup_connector_lights(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new("Connector_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.96, 0.88, 1.0)
    bg.inputs["Strength"].default_value = 0.72

    sun = bpy.data.lights.new("Conn_Sun", type="SUN")
    sun.energy = 3.6
    sun.color = (1.0, 0.94, 0.82)
    so = bpy.data.objects.new("Conn_Sun", sun)
    so.rotation_euler = Vector((0.42, 0.56, -0.71)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(so)

    # Warm chandelier & sconce interior pools along the Grand Corridor & VIP Vestibule.
    def add_pt(name: str, loc: tuple[float, float, float], energy: float) -> None:
        ld = bpy.data.lights.new(name, type="POINT")
        ld.energy = energy
        ld.color = (1.0, 0.91, 0.78)
        ld.shadow_soft_size = 0.55
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        scene.collection.objects.link(lo)

    for k in range(6):
        add_pt(f"Corr_Lamp_{k}", (6.0, -62.2 - k * 3.55, 5.45), 185.0)
    add_pt("Vest_Lamp_0", (26.9, -93.5, 4.45), 145.0)
    add_pt("Loggia_Lamp_0", (42.0, -93.5, 4.85), 190.0)


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(PART_DIR, exist_ok=True)

    carpet_p = os.path.join(BTEX_DIR, "bilateral-carpet-photo.png")
    if not os.path.exists(carpet_p):
        carpet_p = os.path.join(BTEX_DIR, "bilateral-carpet.png")
    damask_p = os.path.join(BTEX_DIR, "bilateral-damask-wall.png")
    window_p = os.path.join(BTEX_DIR, "corridor-garden-window.png")

    mats = {
        "cream_wall": _make_img_mat("Conn_Cream_Wall", damask_p, rough=0.84),
        "trim_white": _make_scan_mat("Conn_Trim_White", "white_plaster_02", (0.90, 0.89, 0.85), 0.92, 0.42, 0.06),
        "doral_carpet": _make_img_mat("Conn_Doral_Carpet", carpet_p, rough=0.92),
        "scarlet_carpet": _make_scan_mat("Conn_Scarlet_Carpet", "white_plaster_02", (0.50, 0.006, 0.008), 0.94, 0.94, 0.45, nor_folder="fabric_pattern_07"),
        "walnut_door": _make_scan_mat("Conn_Walnut_Door", "wood_table_worn", (0.20, 0.10, 0.05), 0.74, 0.34, 0.25),
        "brass_gold": make_metal("Conn_Brass_Gold", (0.85, 0.67, 0.26), metallic=0.88, roughness=0.26),
        "limestone_pave": _make_scan_mat("Conn_Limestone", "pavement_02", (0.84, 0.78, 0.68), 0.76, 0.78, 0.24),
        "warm_sconce": make_emissive("Conn_Warm_Sconce", (1.0, 0.88, 0.68), strength=2.2),
        "sky_window": _make_img_mat("Conn_Garden_Window", window_p, rough=0.14),
        "plant_leaf": _make_scan_mat("Conn_Plant_Leaf", "white_plaster_02", (0.045, 0.125, 0.032), 0.90, 0.64, 0.18, nor_folder="fabric_pattern_07"),
        "bench_leather": _make_scan_mat("Conn_Bench_Leather", "leather_white", (0.78, 0.74, 0.67), 0.84, 0.48, 0.20),
    }
    bs_gw = mats["sky_window"].node_tree.nodes["Principled BSDF"]
    td_gw = next(n for n in mats["sky_window"].node_tree.nodes if n.type == "TEX_IMAGE")
    if "Emission Color" in bs_gw.inputs:
        mats["sky_window"].node_tree.links.new(td_gw.outputs["Color"], bs_gw.inputs["Emission Color"])
        bs_gw.inputs["Emission Strength"].default_value = 0.55

    col = bpy.data.collections.new("Venue_SummitConnector")
    scene.collection.children.link(col)
    objs = _build_connectors(col, mats)
    _setup_connector_lights(scene)

    lm_carrier = bake_venue_gi_lightmap(
        objs,
        os.path.join(TEX_CACHE, "connector_lm_gi.png"),
        scene.collection,
        res=2048,
        samples=2048,
        margin=8,
        img_name="ConnectorLmGi",
    )

    info = {"part": PART_ID, "origin_gltf": [0.0, 0.0, 0.0], "lods": {}}
    for lod_name in ("near", "mid", "far"):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs + [lm_carrier]:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=78,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"file": os.path.basename(glb_path), "size_kb": size_kb}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | {size_kb} KB")

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)


if __name__ == "__main__":
    main()
