"""Build hyper-realistic Doral Arrival Road foreground, road, 3D grass blades, hedge, visible hotel wings,
coral-stone hall, and Mediterranean Pro-Shop pavilion matching the photo.

Anchored DIRECTLY to the 12-point solved camera resection (arrival-camera-resection.json, max err 5.46 px at 1500px):
- Exact solved kerb curve, right kerb, hedge, lamp post, Pro-Shop, and mulch rings at exact photo palm feet.
- Visible hotel behind the palms: long low cream north wing w/ brick-red roof + warm entrance lights,
          far-left cream valet pavilion w/ warm sconces, rough coral-stone ballroom hall rising behind Porte-Cochere,
          and lit double-globe Victorian streetlamp at solved (23.04, -5.69).
- Real 3D short grass blade cards (4-6 cm, 3 natural greens) scattered across foreground left lawn up to
          12 m from the solved camera, transitioning seamlessly into photo-like Bermuda turf calibrated to rgb(50,66,29).
- High-relief 1024x1024 stamped concrete slabs with dense short dark slate grooves, rough stone grain,
          darker recessed joints, and soft wet evening specular sheen.

Exports:
  entrance-porch/doral-arrival-details-{near,mid,far}.glb
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import json
import math
import arrival_photo_palms as palms
import random
import arrival_photo_surfaces as surfaces
import arrival_photo_objects as things
from mathutils import Euler, Matrix, Vector
from arrival_surfaces import (
    MULCH_RADII, OUT_DIR, RESECTION_JSON, clear_scene, make_clipped_hedge_mat,
    make_mat, make_mulch_ring_mat, make_scanned_mat, make_stucco_mat,
)
from arrival_masonry import make_terracotta_tile_mat
from arrival_drive import (
    ROAD_Z, add_box, add_clipped_flat_top_hedge, add_curved_approach_road_and_turf, lawn_height,
)


def add_visible_hotel_and_coral_hall(bm, uv_layer, resection, lod="near"):
    """Full visible hotel behind the palms matching the photo:
    - Coral-stone ballroom hall rising cleanly behind Porte-Cochere (x=-24m, y=-27..-6.5, top z=12.1m)
    - Long low cream hotel north wing (x=-10..-8, y=-1..+23.5, eave 5.95m, brick-red hipped terracotta roof 7.2m)
      with arched warm lit entrance, recessed dark windows & raised central clerestory roof lantern!
    - Far-left cream valet pavilion (x=-11, y=-30..-17.5, eave 4.8m, terracotta hip roof, warm sconces & dark entrance!)
    - Crisp red-and-dark foliage border strip along hotel base curb!
    """
    # 1. Coral-stone ballroom hall rising cleanly behind Porte-Cochere (mat 14 = rough coral-stone ashlar.)
    hall_y0 = resection["coral_hall"]["tl"][1]
    hall_y1 = resection["coral_hall"]["tr"][1]
    hall_cy = 0.5 * (hall_y0 + hall_y1)
    hall_len = abs(hall_y1 - hall_y0) + 4.0
    hall_top = 0.5 * (resection["coral_hall"]["tl"][2] + resection["coral_hall"]["tr"][2])
    add_box(bm, -25.5, hall_cy, hall_top * 0.5, 11.0, hall_len, hall_top, 14, uv_layer, uv_sc=0.22)
    # Pale limestone coping along top of coral-stone hall + terracotta hip trim on south-left shoulder
    add_box(bm, -25.2, hall_cy, hall_top + 0.16, 11.4, hall_len + 0.4, 0.34, 7, uv_layer)
    add_box(bm, -18.5, hall_y0 + 3.0, 7.6, 5.2, 6.4, 0.9, 5, uv_layer, roty=-0.22)

    # 2. Long low cream hotel north wing (y=+1.0..+23.2, facing +X toward the approach road, matching photo u=570..950.)
    # Warm cream stucco facade angled slightly forward toward y=+23 (x=-10.2 at y=1 -> x=-8.0 at y=23 -> rotz=+0.10.)
    wing_rot = 0.095
    w_tr = Matrix.Translation((-9.2, 12.0, 0.0)) @ Euler((0, 0, wing_rot), "XYZ").to_matrix().to_4x4()

    def wbox(lx, ly, lz, sx, sy, sz, mat_idx, pitch_x=0.0, roll_y=0.0, uv_sc=0.22):
        m = w_tr @ Matrix.Translation((lx, ly, lz)) @ Euler((pitch_x, roll_y, 0.0), "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        vset = set(ret["verts"])
        for f in bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                for lp in f.loops:
                    c = lp.vert.co
                    lp[uv_layer].uv = ((c.x + c.y) * uv_sc, c.z * uv_sc)

    # TRUE DEEP OPEN COLUMNED ENTRANCE PORCH & HOTEL WING (dark shaded interior + warm ceiling lamps, NO flat wall.)
    # Recessed dark interior core wall sits 3.4m BACK (x=-7.4..+0.0), leaving a REAL 3.4m deep dark open porch.
    wbox(-6.2, 0.0, 2.95, 7.2, 23.2, 5.90, 4)
    wbox(-2.55, 0.0, 2.55, 0.16, 22.8, 5.10, 6)  # deep dark shaded porch interior back wall.
    wbox(-0.75, 0.0, 4.95, 3.80, 23.4, 0.18, 6)  # deep dark shaded open porch ceiling.
    # Warm recessed mahogany lobby doors & subtle warm interior sconces deep inside the dark porch shadow.
    for wy in (-6.5, -3.5, 2.5, 6.2, 9.6):
        wbox(-2.46, wy, 1.85, 0.12, 1.85, 3.05, 8)
        wbox(-2.40, wy, 1.85, 0.08, 1.15, 2.35, 9)
    # Glowing warm recessed porch ceiling downlights across the ENTIRE open colonnade.
    for ly in (-9.0, -6.0, -3.0, 0.0, 3.0, 6.0, 9.0):
        wbox(-0.45, ly, 4.82, 0.28, 0.28, 0.08, 2)
    # Cream classical porch columns & lintel fascia framing the deep dark open portico bays.
    wbox(1.15, 0.0, 5.25, 0.72, 23.6, 1.15, 4)
    for py_c in (-10.8, -7.2, -3.6, 0.0, 3.6, 7.2, 10.8):
        wbox(1.15, py_c, 0.24, 0.72, 0.72, 0.48, 7)
        wbox(1.15, py_c, 2.42, 0.52, 0.52, 4.20, 7)
        wbox(1.15, py_c, 4.58, 0.68, 0.68, 0.24, 7)
    # Projecting classical cornice + deep shaded eave overhang
    wbox(1.45, 0.0, 5.82, 1.4, 24.4, 0.24, 7)
    wbox(1.38, 0.0, 5.64, 1.3, 24.0, 0.16, 6)
    # Weathered faded terracotta hipped roof sloping gently across the ENTIRE long low hotel north wing.
    wbox(-0.5, 0.0, 6.45, 6.4, 24.8, 0.28, 5, roll_y=0.22, uv_sc=0.26)
    wbox(-6.6, 0.0, 6.45, 6.4, 24.8, 0.28, 5, roll_y=-0.22, uv_sc=0.26)
    # Raised central pale stucco roof parapet / clerestory monitor visible above the terracotta roof (photo u=710..810.)
    wbox(-3.8, -1.5, 7.45, 4.8, 8.2, 1.65, 4)
    wbox(-3.8, -1.5, 8.32, 5.2, 8.6, 0.24, 5)

    # Rich planting between road and porch: two-tier red + yellow-gold hedge band, dark foundation shrubs,
    # round white-bloom island flowerbed, valet A-frame chalkboard signs & slim white stanchion posts.
    wbox(2.85, 1.5, 0.48, 1.05, 18.0, 0.45, 3)    # dark clipped foundation shrub rim.

    # 3. Far-left cream-yellow valet pavilion with weathered terracotta roof, recessed dark arch & warm sconces
    add_box(bm, -12.5, -26.5, 2.55, 10.0, 14.5, 4.90, 4, uv_layer)
    add_box(bm, -7.40, -26.5, 4.92, 1.2, 15.6, 0.22, 7, uv_layer)
    add_box(bm, -8.8, -26.5, 5.55, 5.6, 15.8, 0.28, 5, uv_layer, roty=0.26, uv_sc=0.26)
    add_box(bm, -14.2, -26.5, 5.55, 5.6, 15.8, 0.28, 5, uv_layer, roty=-0.26, uv_sc=0.26)
    add_box(bm, -7.45, -21.2, 2.15, 0.45, 3.6, 3.8, 6, uv_layer)  # deep dark valet drive-through bay
    for sy in (-24.6, -29.2):
        add_box(bm, -7.32, sy, 2.55, 0.24, 0.26, 0.56, 2, uv_layer)  # warm glowing sconces


def add_mediterranean_proshop(bm, uv_layer, resection, lod="near"):
    """Exact solved right-hand Mediterranean Pro-Shop pavilion anchored directly to resection['proshop']."""
    ps = resection["proshop"]
    # Scale the classic 24m x 7m Pro-Shop cleanly so its front wall matches the solved resection width & ridge height.
    s_w = (ps["width"] * 1.16) / 24.0
    s_h = (ps["ridge_h"] * 1.04) / 7.02
    rot = Euler((0, 0, ps["rotz"] - math.pi * 0.5), "XYZ").to_matrix().to_4x4()
    # Center front facade right along solved left_base -> right_base line.
    lb = Vector(ps["left_base"])
    rb = Vector(ps["right_base"])
    front_mid = 0.5 * (lb + rb)
    d_vec = (rb - lb)
    d_len = max(1e-4, d_vec.length)
    fx, fy = d_vec.x / d_len, d_vec.y / d_len
    # Local +X along facade left->right (fx, fy), local +Y INTO building (-fy, fx) -> front facade sits at local y=-5.80.
    rot_ang = math.atan2(fy, fx)
    in_x, in_y = -fy, fx
    ox = front_mid.x + in_x * (5.80 * s_w)
    oy = front_mid.y + in_y * (5.80 * s_w)
    tr = Matrix.Translation((ox, oy, 0.30)) @ Euler((0, 0, rot_ang), "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((s_w, s_w, s_h, 1.0))

    def lbox(lx, ly, lz, sx, sy, sz, mat_idx, pitch_x=0.0, roll_y=0.0, uv_sc=0.22):
        m = tr @ Matrix.Translation((lx, ly, lz)) @ Euler((pitch_x, roll_y, 0.0), "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        vset = set(ret["verts"])
        for f in bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                for lp in f.loops:
                    c = lp.vert.co
                    lp[uv_layer].uv = ((c.x + c.y) * uv_sc, c.z * uv_sc)

    lbox(0.0, 1.7, 2.35, 24.0, 11.2, 4.70, 4)
    lbox(-8.9, -4.80, 2.30, 6.2, 2.0, 4.60, 4)
    lbox(8.9, -4.80, 2.30, 6.2, 2.0, 4.60, 4)
    lbox(0.0, -5.92, 3.04, 12.2, 0.72, 0.42, 7)
    lbox(0.0, -5.96, 3.28, 12.6, 0.84, 0.14, 7)

    lbox(0.0, -3.96, 1.55, 11.6, 0.16, 3.05, 6)
    for dx in (-3.2, -1.6, 0.0, 1.6, 3.2):
        lbox(dx, -4.08, 1.44, 1.24, 0.12, 2.50, 8)
        lbox(dx, -4.12, 1.44, 0.88, 0.10, 2.12, 9)
        lbox(dx, -4.16, 1.44, 0.05, 0.06, 2.50, 7)
    lbox(0.0, -4.95, 2.95, 12.0, 2.10, 0.16, 6)

    pier_xs = [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5]
    for px in pier_xs:
        lbox(px, -5.88, 0.20, 0.56, 0.56, 0.40, 7)
        lbox(px, -5.88, 1.38, 0.38, 0.38, 2.00, 7)
        lbox(px, -5.88, 2.48, 0.52, 0.52, 0.22, 7)
    for i in range(5):
        ax0, ax1 = pier_xs[i], pier_xs[i + 1]
        amid = (ax0 + ax1) * 0.5
        span = (ax1 - ax0) * 0.5 - 0.18
        n_v = 11 if lod != "far" else 5
        for k in range(n_v):
            am = ((k + 0.5) / float(n_v)) * math.pi
            vx = amid - math.cos(am) * span
            vz = 2.42 + math.sin(am) * 0.40
            sp_h = max(0.08, 2.94 - vz)
            lbox(vx, -5.86, vz + sp_h * 0.5, (span * 2.0 / n_v) + 0.04, 0.34, sp_h, 7)

    lbox(0.0, -5.32, 3.88, 12.2, 0.48, 1.30, 4)
    lbox(0.0, -5.54, 3.88, 8.8, 0.24, 1.06, 6)
    for gx in (-3.6, -2.4, -1.2, 0.0, 1.2, 2.4, 3.6):
        lbox(gx, -5.60, 3.88, 0.96, 0.10, 0.98, 8)
        lbox(gx + 0.60, -5.66, 3.88, 0.08, 0.14, 1.04, 7)
    for wx in (-8.9, 8.9):
        lbox(wx, -5.78, 2.05, 2.2, 0.24, 2.20, 6)
        lbox(wx, -5.84, 2.05, 1.92, 0.10, 1.98, 8)
        lbox(wx, -5.90, 2.05, 0.06, 0.12, 1.98, 7)
        lbox(wx, -5.92, 0.98, 2.35, 0.24, 0.14, 7)

    gp0 = tr @ Vector((-12.2, -5.80, 4.58)); gp1 = tr @ Vector((12.2, -5.80, 4.58)); gp2 = tr @ Vector((0.0, -5.80, 7.02))
    fg = bm.faces.new((bm.verts.new(gp0), bm.verts.new(gp1), bm.verts.new(gp2)))
    fg.material_index = 4
    for lp in fg.loops:
        lp[uv_layer].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.22, lp.vert.co.z * 0.22)
    lbox(0.0, -5.86, 6.08, 0.95, 0.16, 0.72, 7)
    lbox(0.0, -5.92, 6.08, 0.76, 0.10, 0.56, 6)
    lbox(0.0, -6.15, 4.52, 26.2, 1.65, 0.16, 6)
    n_raft = 24 if lod != "far" else 12
    for r_i in range(n_raft):
        rx = -12.4 + (24.8 * r_i) / float(n_raft - 1)
        lbox(rx, -6.48, 4.42, 0.12, 0.85, 0.16, 6)
    lbox(0.0, -5.25, 5.02, 26.4, 3.8, 0.24, 5, pitch_x=0.28, uv_sc=0.28)
    for side in (-1.0, 1.0):
        lbox(side * 6.4, 0.5, 5.98, 13.6, 13.8, 0.26, 5, roll_y=side * 0.19, uv_sc=0.26)
    n_tiles = 40 if lod == "near" else (20 if lod == "mid" else 10)
    for ti in range(n_tiles):
        tx = -12.8 + (25.6 * ti) / float(n_tiles - 1)
        lbox(tx, -5.45, 5.12, 0.24, 3.65, 0.15, 5, pitch_x=0.28, uv_sc=0.30)


def build_arrival_details(lod="near"):
    clear_scene()
    col = bpy.context.scene.collection
    rng = random.Random(2026)
    resection = json.load(open(RESECTION_JSON))

    # Materials (0..18)
    m_mulch = make_mulch_ring_mat()                                                                   # 0 dark bark mulch rings
    m_iron = make_mat("Arrival_LampPost_Iron", (0.020, 0.021, 0.020), roughness=0.62, metallic=0.0)  # 1 cast-iron lamp post
    m_lantern = make_mat("Arrival_LampPost_WarmGlow", (1.0, 0.86, 0.52), roughness=0.10, emit=10.0, emit_col=(1.0, 0.78, 0.34))  # 2 warm globes
    m_hedge = make_clipped_hedge_mat()                                                                # 3 dark dense clipped flat-top hedge
    m_stucco = make_stucco_mat()                                                                      # 4 warm Florida cream stucco
    m_roof = make_terracotta_tile_mat()                                                               # 5 3D terracotta clay barrel tiles
    m_soffit = make_mat("ProShop_DarkSoffit", (0.14, 0.11, 0.08), roughness=0.92)                     # 6 deep eave/portico shade
    m_trim = make_mat("ProShop_LimestoneTrim", (0.64, 0.59, 0.50), roughness=0.78)                    # 7 columns, arches, mullions
    m_win = make_mat("ProShop_ReflectiveGlass", (0.025, 0.035, 0.042), roughness=0.08, metallic=0.22) # 8 dark reflective glass
    m_lobby = make_mat("ProShop_LobbyWarm", (0.58, 0.40, 0.20), roughness=0.32, emit=0.95, emit_col=(1.0, 0.72, 0.34))  # 9 subtle warm lobby glow
    m_road = surfaces.road_mat()                                # 10 high-relief stamped concrete
    m_border = surfaces.gutter_mat()                                                        # 11 2-row rough grey paving stones
    m_turf = make_scanned_mat("Arrival_BermudaLawn", "lawn_fresh_diffuse.jpg", "grass_ground", 1024, 0.92, 0.9)                                                               # 12 photo-calibrated Bermuda turf
    m_leaf = make_mat("Arrival_HedgeMicroLeaf", (0.024, 0.046, 0.012), roughness=0.84)                # 13 tiny dark hedge silhouette leaves
    m_coral = make_scanned_mat("Arrival_CoralStoneHall", "coral_rubble_diffuse.jpg", "coral_stone_wall", 1024, 0.92, 1.0)                                                                  # 14 rough coral-stone ballroom hall
    # Grass blade colors closely harmonized with turf albedo so dense tufts read as continuous lush grass (no speckles.)
    m_blade1 = make_mat("Arrival_GrassBlade_Mid", (0.044, 0.094, 0.010), roughness=0.88)              # 15 warm olive-green
    m_blade2 = make_mat("Arrival_GrassBlade_Tip", (0.056, 0.114, 0.013), roughness=0.86)              # 16 subtle tip green
    m_blade3 = make_mat("Arrival_GrassBlade_Base", (0.028, 0.064, 0.007), roughness=0.92)             # 17 shaded root green
    m_border_fl = make_mat("Arrival_HotelFloralCurb", (0.34, 0.036, 0.024), roughness=0.88)           # 18 red poinsettia/ixora hedge band
    m_border_yl = make_mat("Arrival_HotelGoldHedge", (0.48, 0.34, 0.045), roughness=0.86)             # 19 warm yellow-gold croton/lantana band
    m_white_fl = make_mat("Arrival_WhitePostBlooms", (0.86, 0.85, 0.80), roughness=0.82)              # 20 white island blooms & valet posts
    m_kerb = surfaces.kerb_mat()                                                                       # 21 split granite kerb

    bark, bark_height = palms.bark_pictures()
    m_trunk = surfaces.picture_mat("Arrival_PalmBark", surfaces.pack("Arrival_Bark_Tex", bark), surfaces.pack("Arrival_Bark_Norm", surfaces.relief(bark_height, 3.0), True), 0.92, 0.9)  # 22
    m_old_stone = make_mat("Arrival_FountainStone", (0.17, 0.155, 0.125), roughness=0.9)               # 23
    m_red_paint = make_mat("Arrival_HydrantRed", (0.50, 0.035, 0.022), roughness=0.5)                 # 24
    m_leaf_deep = make_mat("Arrival_BedLeaf_Deep", (0.030, 0.050, 0.012), roughness=0.86)             # 25
    m_leaf_light = make_mat("Arrival_BedLeaf_Light", (0.105, 0.165, 0.030), roughness=0.86)           # 26

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # 1. Solved sweeping road, 2-row stone kerb, calibrated Bermuda turf & 16.5k 3D short grass blades (<12m)
    add_curved_approach_road_and_turf(bm, uv_layer, resection, rng, lod=lod)

    # 2. A low mound of red bark mulch around every palm foot of the photo, as wide as in the photo, with a loose edge.
    ring_segs = 40 if lod == "near" else 20
    z_at = lawn_height(bm)
    for grp in ("left_lawn", "left_date"):
        for item in resection["palms"].get(grp, []):
            px, py = item["xy"]
            rad = MULCH_RADII[item["name"]]
            inner = [bm.verts.new((px, py, z_at(px, py) + 0.15))] * ring_segs
            for share, rise in ((0.45, 0.13), (0.78, 0.075), (1.0, 0.004)):
                ring = []
                for i in range(ring_segs):
                    a = (i / ring_segs) * math.tau
                    loose = 0.05 * math.sin(a * 5.0 + px * 1.7) * math.cos(a * 3.0 + py) + rng.uniform(-0.035, 0.035) * share
                    ox, oy = px + rad * (share + loose) * math.cos(a), py + rad * (share + loose) * math.sin(a)
                    ring.append(bm.verts.new((ox, oy, z_at(ox, oy) + rise)))
                for i in range(ring_segs):
                    i2 = (i + 1) % ring_segs
                    f = bm.faces.new((inner[i], ring[i], ring[i2]) if share == 0.45 else (inner[i], ring[i], ring[i2], inner[i2]))
                    f.material_index, f.smooth = 0, True
                    for lp in f.loops:
                        lp[uv_layer].uv = (lp.vert.co.x * 1.6, lp.vert.co.y * 1.6)
                inner = ring

    # 3. Lamp, beds, signs, hydrant, fountain and palm trunks, each at its place in the photo
    cam = palms.PhotoCamera(resection["camera_bl"])
    shape = things.Shapes(bm, uv_layer)
    things.street_lamp(shape, resection["lamp_base"], 7.45, 1, 2)
    things.island_bed(shape, resection, (18, 18, 25), (26, 26, 19), (13,), 3, 21, 12, rng)
    things.white_bed(shape, (22.1, 1.0, ROAD_Z), 1.45, 21, 3, (13, 26, 25), 20, rng)
    for (u, v), turn, h, w in (((122, 236), 1.2, 1.0, 0.62), ((384, 223), 1.75, 0.95, 0.5), ((985, 237.5), 1.3, 0.5, 0.3)):
        at = cam.ground(u, v, 0.29)
        things.folding_sign(shape, at, turn, h, w, 1)
    for u, v in ((66, 217), (95, 215.5), (219.5, 215.5)):
        at = cam.ground(u, v, 0.29)
        shape.lathe(at, ((0.17, 0), (0.17, 0.04), (0.045, 0.06), (0.045, 0.92), (0.06, 0.95), (0.03, 1.0)), 20, 8)
    things.hydrant(shape, cam.ground(931.5, 249.5, 0.36), 0.42, 24, 20)
    things.tiered_fountain(shape, (35.2, 16.4, 0.30), 23, (13, 26, 25), rng)
    lines = palms.trunk_lines(resection, lawn_height(bm))
    palms.add_trunks(bm, uv_layer, lines, 22)
    palms.write_crowns(lines)

    # 4. ONE clipped, dark, dense flat-topped resort hedge along exact solved right lawn strip
    add_clipped_flat_top_hedge(bm, uv_layer, resection, rng, lod=lod)

    # 5. Visible hotel behind palms: coral-stone ballroom hall, long low brick-red roofed north wing & valet pavilion.
    add_visible_hotel_and_coral_hall(bm, uv_layer, resection, lod=lod)

    # 6. Exact solved right-hand Mediterranean Pro-Shop pavilion
    add_mediterranean_proshop(bm, uv_layer, resection, lod=lod)

    bm.normal_update()
    # Ground faces must look up: the light bake reads the side that the normal shows.
    for f in bm.faces:
        if f.material_index in (0, 10, 12) and f.normal.z < 0:
            f.normal_flip()
    hedge = [f for f in bm.faces if f.material_index == 3 and len(f.edges) >= 4]
    bmesh.ops.recalc_face_normals(bm, faces=hedge)
    ground_down = sum(1 for f in bm.faces if f.material_index in (0, 10, 11, 12) and f.normal.z < 0)
    assert ground_down == 0, f"{ground_down} ground faces look down"
    me = bpy.data.meshes.new("Doral_ArrivalDetails")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Doral_ArrivalDetails", me)
    for m in (m_mulch, m_iron, m_lantern, m_hedge, m_stucco, m_roof, m_soffit,
              m_trim, m_win, m_lobby, m_road, m_border, m_turf, m_leaf,
              m_coral, m_blade1, m_blade2, m_blade3, m_border_fl, m_border_yl, m_white_fl, m_kerb,
              m_trunk, m_old_stone, m_red_paint, m_leaf_deep, m_leaf_light):
        obj.data.materials.append(m)
    col.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    for person in things.people(resection, 0.29):
        person.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.join()
    me = obj.data

    out_path = os.path.join(OUT_DIR, f"doral-arrival-details-{lod}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    print(f"Exported arrival-details {lod}: {len(me.polygons)} polys, {os.path.getsize(out_path)/1024:.0f} KB -> {out_path}")


if __name__ == "__main__":
    build_arrival_details("near")  # the bake writes the same model to the other sizes
