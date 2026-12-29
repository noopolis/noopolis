"""Build the photorealistic Trump National Doral Main Entrance architectural venue in Blender.

Run headless:
  blender --background --python packages/builder/blender/doral/build_entrance_venue.py
"""

from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import json
import math
from classical_parts import (
    TAU, _box_bm, _lathe_bm, _link,
    add_balustrade_run, add_pleated_flag, create_baluster_mesh, create_corinthian_column_mesh,
    create_parapet_statue_mesh,
)
from facade_builder import (
    add_facade_openings_and_balconies, build_extruded_shell, build_terracotta_hip_roof, ensure_ccw,
)
from materials import build_doral_materials, make_cloth_color
from mathutils import Matrix, Vector
from entrance_portico import (
    BLEND_OUT, FOOTPRINTS_JSON, G20_FLAGS, SOURCE_DIR, _make_collection,
    build_porte_cochere,
)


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
