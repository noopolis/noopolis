"""Build the photorealistic Trump National Doral Main Entrance architectural venue in Blender.

Run headless:
  blender --background --python packages/builder/blender/doral/build_entrance_venue.py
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

from materials import build_doral_materials, make_cloth_color
from classical_parts import (
    TAU,
    _box_bm,
    _lathe_bm,
    _link,
    add_balustrade_run,
    add_pleated_flag,
    create_baluster_mesh,
    create_corinthian_column_mesh,
    create_hanging_lantern_mesh,
    create_parapet_statue_mesh,
    create_urn_planter_mesh,
    create_wrought_iron_railing_mesh,
)
from facade_builder import (
    add_facade_openings_and_balconies,
    add_molded_cornice,
    add_recessed_window_bay,
    build_extruded_shell,
    build_terracotta_hip_roof,
    ensure_ccw,
)

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
FOOTPRINTS_JSON = os.path.join(SOURCE_DIR, "entrance-footprints.json")
BLEND_OUT = os.path.join(SOURCE_DIR, "doral-entrance-venue.blend")
PARTS_OUT = os.environ.get("DORAL_PARTS", "")

# 20 real G20 + guest national flag tricolors along the Crystal Ballroom terrace
G20_FLAGS = [
    ((0.10, 0.22, 0.52), (0.95, 0.94, 0.92), (0.72, 0.11, 0.16)),  # US / FR
    ((0.06, 0.42, 0.20), (0.95, 0.94, 0.92), (0.74, 0.14, 0.18)),  # IT / MX
    ((0.05, 0.05, 0.06), (0.78, 0.10, 0.12), (0.94, 0.76, 0.10)),  # DE
    ((0.86, 0.12, 0.14), (0.96, 0.95, 0.93), (0.86, 0.12, 0.14)),  # CA / AT
    ((0.95, 0.94, 0.92), (0.78, 0.08, 0.14), (0.95, 0.94, 0.92)),  # JP
    ((0.08, 0.44, 0.18), (0.94, 0.78, 0.12), (0.10, 0.22, 0.56)),  # BR
    ((0.94, 0.44, 0.10), (0.96, 0.95, 0.93), (0.08, 0.46, 0.20)),  # IN
    ((0.78, 0.10, 0.12), (0.94, 0.78, 0.12), (0.78, 0.10, 0.12)),  # ES / CN
    ((0.36, 0.64, 0.88), (0.96, 0.95, 0.93), (0.36, 0.64, 0.88)),  # AR
    ((0.10, 0.24, 0.58), (0.94, 0.78, 0.14), (0.10, 0.24, 0.58)),  # EU
]


def _make_collection(name: str) -> bpy.types.Collection:
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def build_porte_cochere(
    col: bpy.types.Collection,
    fp_pts: list[tuple[float, float]],
    mats: dict[str, bpy.types.Material],
    baluster_mesh: bpy.types.Mesh,
) -> None:
    """Build the Main Entrance Porte-Cochere (OSM way 1061778142) matching the photo."""
    pts = ensure_ccw(fp_pts)
    # Exact OSM axis: back edge flush with clubhouse (-28.32,-17.46)->(-39.97,1.74), front (-12.03,-7.61)->(-23.69,11.59)
    p_back_s = Vector((-28.316, -17.464, 0.0))
    p_back_n = Vector((-39.970, 1.740, 0.0))
    p_front_s = Vector((-12.032, -7.606, 0.0))
    p_front_n = Vector((-23.686, 11.586, 0.0))

    u_along = (p_back_n - p_back_s).normalized()   # along lobby facade (NNW)
    v_out = (p_front_s - p_back_s).normalized()    # projecting out toward Lion Fountain (ENE)
    span_w = (p_back_n - p_back_s).length          # 22.46 m wide
    span_d = (p_front_s - p_back_s).length         # 19.04 m deep
    yaw = math.atan2(v_out.y, v_out.x)
    center = (p_back_s + p_back_n + p_front_s + p_front_n) * 0.25

    z_soffit = 5.15
    z_roof = 6.25

    # 1. Monumental 24-Flute Corinthian Columns (10 columns around outer 3 edges + lobby pair)
    col_mesh = create_corinthian_column_mesh(
        "Doral_Porte_Corinthian_Col", z_soffit, 0.42, mats["trim"], mats["travertine"], with_pedestal=True, flutes=24,
    )
    urn_mesh = create_urn_planter_mesh("Doral_Stone_Urn", mats["trim"], mats["foliage_dark"], mats["flower_red"])

    def pt_uv(u_frac: float, v_frac: float) -> Vector:
        # u_frac in [-0.5..0.5] along facade width, v_frac in [0..1] from clubhouse wall to front edge
        return (p_back_s + p_back_n) * 0.5 + u_along * (u_frac * span_w) + v_out * (v_frac * span_d)

    # Outer front colonnade (4 grand columns with wide central motorcade arrival span)
    # Plus side return columns leaving clear central drive-through lane for The Beast.
    col_specs = [
        (-0.46, 0.96), (-0.18, 0.96), (0.18, 0.96), (0.46, 0.96),
        (-0.46, 0.52), (0.46, 0.52),
        (-0.46, 0.12), (-0.18, 0.12), (0.18, 0.12), (0.46, 0.12),
    ]
    for idx, (uf, vf) in enumerate(col_specs):
        pos = pt_uv(uf, vf)
        co = bpy.data.objects.new(f"Porte_Column_{idx}", col_mesh)
        co.location = (pos.x, pos.y, 0.0)
        co.rotation_euler = (0, 0, yaw)
        _link(co, col)
        # Fluted classical stone urn planters beside key arrival columns
        if idx in (1, 2, 7, 8):
            up = pos + u_along * (1.25 if uf < 0 else -1.25) - v_out * 0.25
            uo = bpy.data.objects.new(f"Porte_Urn_{idx}", urn_mesh)
            uo.location = (up.x, up.y, 0.12 if vf < 0.3 else 0.0)
            _link(uo, col)

    # 2. Deep Coffered Ceiling Slab & Stepped Classical Entablature
    bm = bmesh.new()
    # Solid upper roof slab
    _box_bm(bm, span_d + 0.5, span_w + 0.5, 0.55, (0, 0, z_roof - 0.275), mat_idx=0, bevel=0.025)
    # Coffered underside beam grid (3x4 deep recessed ceiling coffers like the photo.)
    for i in range(4):
        lx = -span_d * 0.46 + i * (span_d * 0.92 / 3.0)
        _box_bm(bm, 0.65, span_w + 0.1, 0.58, (lx, 0, z_soffit + 0.29), mat_idx=1, bevel=0.02)
    for j in range(5):
        ly = -span_w * 0.46 + j * (span_w * 0.92 / 4.0)
        _box_bm(bm, span_d + 0.1, 0.65, 0.58, (0, ly, z_soffit + 0.29), mat_idx=1, bevel=0.02)
    # Warm recessed ceiling coffer panels + tiny glowing recessed downlights
    _box_bm(bm, span_d - 0.4, span_w - 0.4, 0.12, (0, 0, z_soffit + 0.54), mat_idx=1)
    for lx in (-span_d * 0.22, 0.0, span_d * 0.22):
        for ly in (-span_w * 0.30, 0.0, span_w * 0.30):
            _lathe_bm(bm, [(0.11, z_soffit + 0.47), (0.09, z_soffit + 0.46)], sides=10, mat_idx=2, cap_bottom=True)
            for v in bm.verts[-20:]:
                v.co.x += lx
                v.co.y += ly

    # Raised travertine lobby arrival porch & 2 wide steps flush with clubhouse doors
    _box_bm(bm, 5.2, span_w - 0.8, 0.26, (-span_d * 0.5 + 2.6, 0, 0.13), mat_idx=3, bevel=0.02)
    _box_bm(bm, 0.55, 8.6, 0.13, (-span_d * 0.5 + 5.45, 0, 0.065), mat_idx=3, bevel=0.015)

    # Plush crimson VIP arrival carpet from curb steps into grand double lobby doors
    _box_bm(bm, 6.2, 3.8, 0.03, (-span_d * 0.5 + 3.0, 0, 0.275), mat_idx=4)
    _box_bm(bm, 2.8, 3.8, 0.03, (-span_d * 0.5 + 7.2, 0, 0.025), mat_idx=4)

    # Turned brass stanchions framing the red carpet
    for side in (-1, 1):
        for dx in (0.8, 2.6, 4.4, 6.4):
            sx = -span_d * 0.5 + dx
            sy = side * 2.15
            sz = 0.26 if dx < 5.2 else 0.02
            _lathe_bm(bm, [(0.16, sz), (0.14, sz + 0.05), (0.028, sz + 0.08), (0.028, sz + 0.94), (0.055, sz + 1.00), (0.01, sz + 1.05)], sides=10, mat_idx=5)
            for v in bm.verts[-60:]:
                v.co.x += sx
                v.co.y += sy

    mesh = bpy.data.meshes.new("Porte_Cochere_Structure")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [
        mats["trim"], mats["soffit"], mats["lantern_glow"], mats["porch_stone"],
        mats["carpet_red"], mats["brass"], mats["iron"],
    ]:
        mesh.materials.append(_m)
    obj = bpy.data.objects.new("Porte_Cochere_Structure", mesh)
    obj.location = (center.x, center.y, 0.0)
    obj.rotation_euler = (0, 0, yaw)
    _link(obj, col)

    # Open wrought-iron scrollwork lobby porch railings
    rail_mesh = create_wrought_iron_railing_mesh("Doral_Wrought_Rail", 6.2, 0.94, mats["iron"], mats["brass"])
    for side in (-1, 1):
        rp = pt_uv(side * 0.28, 0.265)
        ro = bpy.data.objects.new(f"Porte_Iron_Rail_{side}", rail_mesh)
        ro.location = (rp.x, rp.y, 0.26)
        ro.rotation_euler = (0, 0, yaw)
        _link(ro, col)

    # 3. Molded Dentil Cornices & Classical Turned Balustrade Parapet on outer 3 sides
    c_fs = p_front_s + v_out * 0.25 - u_along * 0.25
    c_fn = p_front_n + v_out * 0.25 + u_along * 0.25
    c_bs = p_back_s - u_along * 0.25
    c_bn = p_back_n + u_along * 0.25
    for idx, (a, b) in enumerate([(c_bs, c_fs), (c_fs, c_fn), (c_fn, c_bn)]):
        add_molded_cornice(col, a, b, z_roof, mats["trim"], depth=0.68, height=0.72, dentils=True, name=f"Porte_Cornice_{idx}")
        add_balustrade_run(col, a, b, z_roof, 1.05, baluster_mesh, mats["trim"], newel_every=4.4, prefix=f"Porte_Bal_{idx}")

    # 4. 3D Spanish Terracotta Barrel-Tile Hipped Crown atop the Porte-Cochere (clearly visible over balustrade.)
    build_terracotta_hip_roof(
        col, "Porte_Terracotta_Crown", (center.x, center.y),
        span_d - 1.6, span_w - 1.6, yaw, z_roof + 0.25, 3.05,
        mats["terracotta"], mats["ridge"], mats["trim"], overhang=0.45,
    )

    # 5. Three Ornate Cast-Bronze Hanging Carriage Lanterns + Warm Practical Lights
    lantern_mesh = create_hanging_lantern_mesh("Doral_Hanging_Lantern", mats["bronze"], mats["glass"], mats["lantern_glow"])
    for idx, uf in enumerate((-0.24, 0.0, 0.24)):
        lp = pt_uv(uf, 0.56)
        lo = bpy.data.objects.new(f"Porte_Lantern_{idx}", lantern_mesh)
        lo.location = (lp.x, lp.y, z_soffit + 0.12)
        _link(lo, col)
        # Warm 2700K point light inside lantern so underside of porte-cochere gets rich golden bounce.
        ldata = bpy.data.lights.new(f"Porte_Lantern_Light_{idx}", type="POINT")
        ldata.energy = 280.0
        ldata.color = (1.0, 0.78, 0.48)
        ldata.shadow_soft_size = 0.28
        lobj = bpy.data.objects.new(f"Porte_Lantern_Light_{idx}", ldata)
        lobj.location = (lp.x, lp.y, z_soffit - 0.85)
        _link(lobj, col)

    # 6. Grand Lobby Double-Door Glazed Entry Wall right behind the Porte-Cochere.
    bm_ent = bmesh.new()
    for i in range(5):
        bp = p_back_s + u_along * ((i + 0.5) * (span_w / 5.0))
        add_recessed_window_bay(
            bm_ent, bp, u_along, v_out, 0.26, 3.35, 3.85,
            is_door=True, lit_interior=True,
        )
        # Upper 2nd-floor windows visible above the porte-cochere roof
        add_recessed_window_bay(
            bm_ent, bp, u_along, v_out, 5.45, 2.85, 3.45,
            is_door=True, lit_interior=(i % 2 == 0),
        )
    emesh = bpy.data.meshes.new("Porte_Lobby_Doors")
    bm_ent.to_mesh(emesh)
    bm_ent.free()
    for _m in [
        mats["trim"], mats["window_frame"], mats["glass"],
        mats["interior_wall"], mats["curtain"], mats["brass"], mats["chandelier_glow"],
    ]:
        emesh.materials.append(_m)
    _link(bpy.data.objects.new("Porte_Lobby_Doors", emesh), col)


def build_crystal_ballroom_rotunda(
    col: bpy.types.Collection,
    cx: float,
    cy: float,
    z_roof: float,
    mats: dict[str, bpy.types.Material],
    baluster_mesh: bpy.types.Mesh,
) -> None:
    """Build the iconic circular Crystal Ballroom drum atop the Clubhouse with 32 Corinthian pilasters,
    panoramic reflective windows, 16 sculpted parapet statues, and 24 pleated G20 flags."""
    r_drum = 13.6
    h_drum = 5.4
    z_top = z_roof + h_drum
    sides = 32

    # Warm lit interior drum + outer glazed panoramic ring + fluted Corinthian pilasters
    bm = bmesh.new()
    _lathe_bm(bm, [(r_drum - 0.55, z_roof), (r_drum - 0.55, z_top)], sides=sides, mat_idx=3)
    # Warm golden chandelier ceiling band visible inside Crystal Ballroom windows
    _lathe_bm(bm, [(r_drum - 0.50, z_roof + 3.0), (r_drum - 0.50, z_roof + 4.4)], sides=sides, mat_idx=4)
    # Crisp reflective exterior panoramic glass ring
    _lathe_bm(bm, [(r_drum - 0.12, z_roof + 0.55), (r_drum - 0.12, z_top - 0.55)], sides=sides, mat_idx=2)
    # Lower limestone knee wall & upper molded frieze + cornice + flat roof deck
    _lathe_bm(bm, [(r_drum + 0.10, z_roof), (r_drum + 0.10, z_roof + 0.72), (r_drum - 0.14, z_roof + 0.72)], sides=sides, mat_idx=0)
    _lathe_bm(bm, [
        (r_drum + 0.08, z_top - 0.65), (r_drum + 0.24, z_top - 0.42),
        (r_drum + 0.52, z_top - 0.18), (r_drum + 0.78, z_top + 0.12),
        (r_drum + 0.68, z_top + 0.34), (r_drum - 0.20, z_top + 0.34),
    ], sides=sides, mat_idx=0)
    # Flat white limestone roof deck
    top_ring = [bm.verts.new(((r_drum - 0.15) * math.cos(i * TAU / sides), (r_drum - 0.15) * math.sin(i * TAU / sides), z_top + 0.32)) for i in range(sides)]
    f_cap = bm.faces.new(top_ring)
    f_cap.material_index = 1
    bmesh.ops.triangulate(bm, faces=[f_cap])

    # White window muntins between pilasters
    for i in range(sides):
        a = (i + 0.5) * TAU / sides
        m = Matrix.Translation((math.cos(a) * (r_drum - 0.06), math.sin(a) * (r_drum - 0.06), z_roof + h_drum * 0.5)) @ Matrix.Rotation(a, 4, "Z")
        for dz in (-0.4, 0.9):
            ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m @ Matrix.Translation((0, 0, dz)) @ Matrix.Diagonal((0.08, 2.5, 0.07, 1.0)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 5

    mesh = bpy.data.meshes.new("Crystal_Ballroom_Drum")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [
        mats["trim"], mats["roof_deck"], mats["glass"],
        mats["interior_wall"], mats["chandelier_glow"], mats["window_frame"],
    ]:
        mesh.materials.append(_m)
    obj = bpy.data.objects.new("Crystal_Ballroom_Drum", mesh)
    obj.location = (cx, cy, 0.0)
    _link(obj, col)

    # 16 PAIRED Fluted Corinthian columns ringing the Crystal Ballroom
    # Big sky-reflecting mirror windows sit cleanly between each pair of columns, with black balustrade coach lamps.
    pil_mesh = create_corinthian_column_mesh(
        "Doral_Rotunda_Pilaster", h_drum - 0.3, 0.25, mats["trim"], mats["travertine"], with_pedestal=False, flutes=16,
    )
    for i in range(16):
        base_a = i * TAU / 16.0
        for d_pair in (-0.034, 0.034):
            a = base_a + d_pair
            po = bpy.data.objects.new(f"Rotunda_PairCol_{i}_{d_pair > 0}", pil_mesh)
            po.location = (cx + math.cos(a) * (r_drum + 0.12), cy + math.sin(a) * (r_drum + 0.12), z_roof + 0.32)
            po.rotation_euler = (0, 0, a)
            _link(po, col)

    # Circular turned balustrade + 16 sculpted white classical figures + bronze parapet wall lamps.
    statue_mesh = create_parapet_statue_mesh("Doral_Parapet_Statue", mats["trim"])
    r_bal = r_drum + 0.42
    bm_lamp = bmesh.new()
    for i in range(16):
        a0 = i * TAU / 16.0
        a1 = (i + 1) * TAU / 16.0
        p0 = Vector((cx + math.cos(a0) * r_bal, cy + math.sin(a0) * r_bal, 0.0))
        p1 = Vector((cx + math.cos(a1) * r_bal, cy + math.sin(a1) * r_bal, 0.0))
        add_balustrade_run(col, p0, p1, z_top + 0.34, 1.02, baluster_mesh, mats["trim"], newel_every=6.0, prefix=f"RotBal_{i}")
        so = bpy.data.objects.new(f"Rotunda_Statue_{i}", statue_mesh)
        so.location = (p0.x, p0.y, z_top + 1.38)
        so.rotation_euler = (0, 0, a0)
        _link(so, col)
        # Black bronze pedestal coach lamp on lower rotunda balcony rail aligned with column pairs
        lx = cx + math.cos(a0) * (r_drum + 0.55)
        ly = cy + math.sin(a0) * (r_drum + 0.55)
        _box_bm(bm_lamp, 0.14, 0.14, 0.58, (lx, ly, z_roof + 1.25), mat_idx=0)
        _box_bm(bm_lamp, 0.24, 0.24, 0.34, (lx, ly, z_roof + 1.66), mat_idx=1)
        _box_bm(bm_lamp, 0.28, 0.28, 0.10, (lx, ly, z_roof + 1.88), mat_idx=0)
    lmesh = bpy.data.meshes.new("Rotunda_Balcony_Lamps")
    bm_lamp.to_mesh(lmesh)
    bm_lamp.free()
    lmesh.materials.append(mats["bronze"])
    lmesh.materials.append(mats["lantern_glow"])
    _link(bpy.data.objects.new("Rotunda_Balcony_Lamps", lmesh), col)

    # 20 rippling pleated G20 national flags along the Crystal Ballroom upper terrace.
    flag_mat_cache: dict[tuple[float, float, float], bpy.types.Material] = {}

    def cloth_for(rgb: tuple[float, float, float]) -> bpy.types.Material:
        if rgb not in flag_mat_cache:
            key = f"Flag_{int(rgb[0]*255)}_{int(rgb[1]*255)}_{int(rgb[2]*255)}"
            flag_mat_cache[rgb] = make_cloth_color(key, rgb, roughness=0.78)
        return flag_mat_cache[rgb]

    for i in range(20):
        a = -0.75 + (i / 19.0) * (math.pi * 1.65)
        fx = cx + math.cos(a) * (r_drum + 2.6)
        fy = cy + math.sin(a) * (r_drum + 2.6)
        c1, c2, c3 = G20_FLAGS[i % len(G20_FLAGS)]
        add_pleated_flag(
            col, Vector((fx, fy, z_roof + 0.2)), a + 0.4,
            [cloth_for(c1), cloth_for(c2), cloth_for(c3)],
            mats["brass"], f"Rotunda_G20_Flag_{i}", pole_h=3.8,
        )


def build_villa_lodge(
    col: bpy.types.Collection,
    name: str,
    fp_pts: list[tuple[float, float]],
    mats: dict[str, bpy.types.Material],
    baluster_mesh: bpy.types.Mesh,
    pilaster_mesh: bpy.types.Mesh,
) -> None:
    """Build a 3-storey Trump National Doral Villa Lodge (10.2m eave + terracotta barrel-tile hipped roof)."""
    pts = ensure_ccw(fp_pts)
    build_extruded_shell(col, f"{name}_Shell", pts, 0.0, 10.2, mats["stucco"], mats["roof_deck"])
    add_facade_openings_and_balconies(
        col, name, pts, 0.0, 3.6, 10.2, mats, baluster_mesh, pilaster_mesh, min_edge=8.0,
    )
    # Fit oriented bounding box from longest edge for terracotta hip roof
    edges = [(Vector(pts[i]), Vector(pts[(i + 1) % len(pts)])) for i in range(len(pts))]
    e_long = max(edges, key=lambda ab: (ab[1] - ab[0]).length)
    u = (e_long[1] - e_long[0]).normalized()
    v = Vector((-u.y, u.x))
    us = [Vector(p).dot(u) for p in pts]
    vs = [Vector(p).dot(v) for p in pts]
    cu = 0.5 * (min(us) + max(us))
    cv = 0.5 * (min(vs) + max(vs))
    center = u * cu + v * cv
    build_terracotta_hip_roof(
        col, f"{name}_Roof", (center.x, center.y),
        max(us) - min(us), max(vs) - min(vs), math.atan2(u.y, u.x),
        10.25, 3.4, mats["terracotta"], mats["ridge"], mats["trim"], overhang=0.95,
    )


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"

    fp = json.load(open(FOOTPRINTS_JSON))
    mats = build_doral_materials()

    baluster_mesh = create_baluster_mesh("Doral_Turned_Baluster", 0.72, mats["trim"])
    pilaster_mesh = create_corinthian_column_mesh(
        "Doral_Facade_Pilaster", 10.1, 0.30, mats["trim"], mats["travertine"], with_pedestal=False, flutes=16,
    )

    col_porte = _make_collection("Venue_PorteCochere")
    col_club = _make_collection("Venue_Clubhouse")
    col_lodges = _make_collection("Venue_Lodges")

    # 1. Main Entrance Porte-Cochere (exact OSM way 1061778142)
    build_porte_cochere(col_porte, fp["1061778142"]["pts"], mats, baluster_mesh)

    # 2. Main Clubhouse (exact OSM way 109228391)
    club_pts = ensure_ccw(fp["109228391"]["pts"])
    z_club_roof = 10.6
    build_extruded_shell(col_club, "Clubhouse_Main_Shell", club_pts, 0.0, z_club_roof, mats["stucco"], mats["roof_deck"])
    add_facade_openings_and_balconies(
        col_club, "Clubhouse", club_pts, 0.0, 5.2, z_club_roof, mats, baluster_mesh, pilaster_mesh,
        min_edge=4.8, skip_porte_edge=True,
    )
    # 3D Spanish terracotta barrel-tile hipped roof wings matching USGS NAIP & the photo
    club_cx, club_cy = fp["109228391"]["center"]
    for idx, (ox, oy, rw, rd, ryaw, rise) in enumerate([
        (-6.0, -14.0, 42.0, 22.0, 0.55, 4.4),
        (-24.0, -24.0, 28.0, 17.0, 0.55, 3.8),
        (2.0, -30.0, 34.0, 18.0, 0.25, 4.1),
        (16.0, 34.0, 30.0, 19.0, 0.18, 4.0),
        (24.0, -22.0, 22.0, 16.0, 0.55, 3.6),
        (20.0, 50.0, 24.0, 17.0, 0.05, 3.4),
    ]):
        build_terracotta_hip_roof(
            col_club, f"Clubhouse_Terracotta_Wing_{idx}",
            (club_cx + ox, club_cy + oy), rw, rd, ryaw,
            z_club_roof + 0.20, rise, mats["terracotta"], mats["ridge"], mats["trim"], overhang=0.75,
        )

    # Circular Crystal Ballroom Rotunda on NW roof center (exact NAIP position)
    build_crystal_ballroom_rotunda(col_club, club_cx - 1.8, club_cy + 3.2, z_club_roof, mats, baluster_mesh)

    # 3. Background Villa Lodges visible behind/right of the Main Entrance motor court (Lodge 4 & Lodge 5)
    for wid, lname in [("109227260", "Lodge_4"), ("109227263", "Lodge_5")]:
        if wid in fp:
            build_villa_lodge(col_lodges, lname, fp[wid]["pts"], mats, baluster_mesh, pilaster_mesh)

    os.makedirs(SOURCE_DIR, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    tri_count = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"SAVED {BLEND_OUT} | objects={len(bpy.data.objects)} | polys={tri_count}")


if __name__ == "__main__":
    main()
