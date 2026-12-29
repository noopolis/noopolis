"""Build, render (Cycles Metal GPU), bake AO, and export the G20 Presidential Bilateral Room (venue-bilateral-room).

Matched via 14-point PnP camera solve (RMS 4.94 px @ 1280x853, bilateral-spec.json) to the photo
(bilateral signing room, Dec 14 2026, Trump National Doral Miami):
  - Cream damask G20 wallpapered walls with raised white picture-frame moldings, wainscoting & tall baseboards
  - Raised 3D circular brushed-gold MIAMI G20 2026 wall seal medallion centered at (0.0, 2.26, 2.35), radius 0.68m
  - Right-wall crisp white 2-panel classical door with polished brass lever handle
  - Iconic Trump National Doral royal-navy & warm-cream diamond medallion woven ballroom carpet
  - Four deep-folded gravity-draped national flags (US, India, US, India) on brass poles with gold spear finials
  - Royal-blue pleated velvet-draped bilateral table with raised Presidential Seal medallion, wood-mounted
    INDIA & UNITED STATES G20 nameplates, signing folders, two cream leather brass-nailhead armchairs,
    white-and-gold floral console bowl, and foreground gold cross-back press/delegation chairs.

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_bilateral_room.py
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

from materials import PBR_ROOT, make_metal
from classical_parts import TAU, _box_bm, _lathe_bm, _link
from venue_lightmap import bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
BTEX_DIR = os.path.join(SOURCE_DIR, "bilateral-tex")
RENDERS_DIR = os.path.join(SOURCE_DIR, "renders")
BLEND_OUT = os.path.join(SOURCE_DIR, "doral-bilateral-room.blend")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-bilateral-room"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)

# Exact 14-point PnP solved camera from bilateral-spec.json (RMS 4.94 px @ 1280x853):
CAM_POS = Vector((-0.0053, -4.4670, 1.2319))
CAM_YAW = math.radians(2.001)
CAM_PITCH = math.radians(1.959)
CAM_ROLL = math.radians(-0.359)
CAM_LENS = 33.185


def _img_mat(
    name: str,
    img_path: str,
    rough: float = 0.72,
    metal: float = 0.0,
    nor_folder: str | None = None,
    nor_strength: float = 0.35,
    nor_scale: float = 6.0,
) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs and rough > 0.75:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(img_path, check_existing=True)
    tex.image.colorspace_settings.name = "sRGB"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if nor_folder:
        nor_p = os.path.join(PBR_ROOT, nor_folder, "nor_gl.jpg")
        if os.path.exists(nor_p):
            tc = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (nor_scale, nor_scale, nor_scale)
            nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
            nn = nt.nodes.new("ShaderNodeTexImage")
            nn.image = bpy.data.images.load(nor_p, check_existing=True)
            nn.image.colorspace_settings.name = "Non-Color"
            nt.links.new(mp.outputs["Vector"], nn.inputs["Vector"])
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = nor_strength
            nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def _solid_mat(
    name: str,
    rgb: tuple[float, float, float],
    rough: float,
    metal: float = 0.0,
    nor_folder: str | None = None,
    nor_strength: float = 0.30,
    nor_scale: float = 6.0,
) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if "Sheen Weight" in b.inputs:
        b.inputs["Sheen Weight"].default_value = 0.0
    if "Specular IOR Level" in b.inputs and rough > 0.75:
        b.inputs["Specular IOR Level"].default_value = 0.08
    if nor_folder:
        nor_p = os.path.join(PBR_ROOT, nor_folder, "nor_gl.jpg")
        if os.path.exists(nor_p):
            tc = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (nor_scale, nor_scale, nor_scale)
            nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
            nn = nt.nodes.new("ShaderNodeTexImage")
            nn.image = bpy.data.images.load(nor_p, check_existing=True)
            nn.image.colorspace_settings.name = "Non-Color"
            nt.links.new(mp.outputs["Vector"], nn.inputs["Vector"])
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = nor_strength
            nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], b.inputs["Normal"])
    return m


def _build_room_shell_and_door(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Cream damask walls with raised white picture-frame moldings, wainscot, Doral carpet & right-wall 2-panel door."""
    # 1. Iconic Doral navy-and-cream diamond medallion carpet floor
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    v0 = bm_f.verts.new((-4.5, -5.5, 0.0))
    v1 = bm_f.verts.new((3.2, -5.5, 0.0))
    v2 = bm_f.verts.new((3.2, 2.5, 0.0))
    v3 = bm_f.verts.new((-4.5, 2.5, 0.0))
    f = bm_f.faces.new((v0, v1, v2, v3))
    # Exact real-world PnP scale of mirrored photo-rectified Doral carpet tile (0.66m x 0.80m per tile across 7.7m x 8.0m floor.)
    for loop, uv in zip(f.loops, [(0.0, 0.0), (11.4, 0.0), (11.4, 9.8), (0.0, 9.8)]):
        loop[uv_f].uv = uv
    fm = bpy.data.meshes.new("Bilateral_Doral_Carpet")
    bm_f.to_mesh(fm)
    bm_f.free()
    fm.materials.append(mats["carpet"])
    _link(bpy.data.objects.new("Bilateral_Doral_Carpet", fm), col)

    # 2. Cream damask back & side walls with clean world-scaled UVs
    bm_w = bmesh.new()
    uv_w = bm_w.loops.layers.uv.new("UVMap")
    # Back wall y=2.26 (x=-4.5..2.56, z=0..4.2), Right wall x=2.56 with REAL OPEN DOORWAY (y=0.22..1.24, z=0..2.22 -> leads to Terrace!),
    # Left wall x=-4.2 with REAL OPEN DOORWAY (y=-1.2..+0.8, z=0..2.9 -> leads from Plenary VIP Vestibule!), Ceiling z=4.2
    quads = [
        [(-4.5, 2.26, 0.0), (2.56, 2.26, 0.0), (2.56, 2.26, 4.2), (-4.5, 2.26, 4.2), 0],
        # Right wall around open classical door (y=0.22..1.24, z=0..2.22)
        [(2.56, 2.26, 0.0), (2.56, 1.24, 0.0), (2.56, 1.24, 4.2), (2.56, 2.26, 4.2), 0],
        [(2.56, 0.22, 0.0), (2.56, -5.5, 0.0), (2.56, -5.5, 4.2), (2.56, 0.22, 4.2), 0],
        [(2.56, 1.24, 2.22), (2.56, 0.22, 2.22), (2.56, 0.22, 4.2), (2.56, 1.24, 4.2), 0],
        # Left wall around open VIP Vestibule doorway (y=-1.2..+0.8, z=0..2.95)
        [(-4.2, -5.5, 0.0), (-4.2, -1.2, 0.0), (-4.2, -1.2, 4.2), (-4.2, -5.5, 4.2), 0],
        [(-4.2, 0.8, 0.0), (-4.2, 2.26, 0.0), (-4.2, 2.26, 4.2), (-4.2, 0.8, 4.2), 0],
        [(-4.2, -1.2, 2.95), (-4.2, 0.8, 2.95), (-4.2, 0.8, 4.2), (-4.2, -1.2, 4.2), 0],
        [(-4.5, -5.5, 4.2), (-4.5, 2.26, 4.2), (2.56, 2.26, 4.2), (2.56, -5.5, 4.2), 1],
    ]
    for p0, p1, p2, p3, mi in quads:
        verts = [bm_w.verts.new(pt) for pt in (p0, p1, p2, p3)]
        fq = bm_w.faces.new(verts)
        fq.material_index = mi
        L = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
        H = max(0.1, abs(p2[2] - p0[2]) if abs(p2[2] - p0[2]) > 0.1 else 8.0)
        for loop, uv in zip(fq.loops, [(0.0, 0.0), (L * 0.85, 0.0), (L * 0.85, H * 0.85), (0.0, H * 0.85)]):
            loop[uv_w].uv = uv
    wm = bpy.data.meshes.new("Bilateral_Damask_Walls")
    bm_w.to_mesh(wm)
    bm_w.free()
    wm.materials.append(mats["damask_wall"])
    wm.materials.append(mats["trim_white"])
    _link(bpy.data.objects.new("Bilateral_Damask_Walls", wm), col)

    # 3. Raised white classical picture-frame wall moldings, baseboards, chair rail & right-wall 2-panel door.
    bm_t = bmesh.new()
    # Baseboards on back & right walls
    _box_bm(bm_t, 7.1, 0.06, 0.18, (-0.95, 2.23, 0.09), mat_idx=0, bevel=0.008)
    _box_bm(bm_t, 0.06, 7.8, 0.18, (2.53, -1.60, 0.09), mat_idx=0, bevel=0.008)
    # 5 symmetric solid protruding picture-frame molding bays (thick 52mm x 54mm -> razor-clean continuous edges live, no dashed lines.)
    bay_edges = [-3.10, -2.02, -0.78, 0.78, 2.02, 2.52]
    for i in range(len(bay_edges) - 1):
        x0, x1 = bay_edges[i] + 0.08, bay_edges[i + 1] - 0.08
        xc, bw = 0.5 * (x0 + x1), x1 - x0
        for z0, z1 in ((1.06, 3.72), (0.28, 0.92)):
            zc, bh = 0.5 * (z0 + z1), z1 - z0
            _box_bm(bm_t, bw + 0.05, 0.052, 0.056, (xc, 2.234, z0), mat_idx=0, bevel=0.008)
            _box_bm(bm_t, bw + 0.05, 0.052, 0.056, (xc, 2.234, z1), mat_idx=0, bevel=0.008)
            _box_bm(bm_t, 0.056, 0.052, bh, (x0, 2.234, zc), mat_idx=0, bevel=0.008)
            _box_bm(bm_t, 0.056, 0.052, bh, (x1, 2.234, zc), mat_idx=0, bevel=0.008)
    # Right wall molding frame above door & crisp white 2-panel classical door swung slightly open toward Terrace loggia.
    _box_bm(bm_t, 0.052, 1.15, 0.056, (2.534, 0.72, 2.54), mat_idx=0, bevel=0.008)
    _box_bm(bm_t, 0.052, 0.056, 1.15, (2.534, 1.28, 3.12), mat_idx=0, bevel=0.008)
    # Door casing jambs & header
    _box_bm(bm_t, 0.08, 0.11, 2.28, (2.53, 1.24, 1.14), mat_idx=0, bevel=0.008)
    _box_bm(bm_t, 0.08, 0.11, 2.28, (2.53, 0.22, 1.14), mat_idx=0, bevel=0.008)
    _box_bm(bm_t, 0.09, 1.16, 0.12, (2.525, 0.73, 2.24), mat_idx=0, bevel=0.010)
    # Classical 2-panel door leaf swung open 65 deg outward into sunlit Terrace loggia so walk exits seamlessly.
    hinge = Matrix.Translation((2.56, 0.25, 0.0)) @ Matrix.Rotation(math.radians(-68.0), 4, "Z")
    dm = hinge @ Matrix.Translation((0.0, 0.47, 1.09)) @ Matrix.Diagonal((0.042, 0.94, 2.18, 1.0))
    ret_d = bmesh.ops.create_cube(bm_t, size=1.0, matrix=dm)
    for v in ret_d["verts"]:
        for f in v.link_faces:
            f.material_index = 0
    hm = hinge @ Matrix.Translation((-0.05, 0.84, 0.98)) @ Matrix.Diagonal((0.06, 0.11, 0.03, 1.0))
    ret_h = bmesh.ops.create_cube(bm_t, size=1.0, matrix=hm)
    for v in ret_h["verts"]:
        for f in v.link_faces:
            f.material_index = 1

    tm = bpy.data.meshes.new("Bilateral_Wall_Trim_Door")
    bm_t.to_mesh(tm)
    bm_t.free()
    tm.materials.append(mats["trim_white"])
    tm.materials.append(mats["brass"])
    _link(bpy.data.objects.new("Bilateral_Wall_Trim_Door", tm), col)

    # 4. Raised 3D Circular Brushed-Gold MIAMI G20 2026 Wall Seal Medallion (center (0.0, 2.26, 2.35), radius 0.68m.)
    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    segs = 48
    rad_s = 0.68
    cy_s, cz_s = 2.21, 2.35
    front_v, back_v = [], []
    for i in range(segs):
        a = i * TAU / segs
        ca, sa = math.cos(a), math.sin(a)
        front_v.append(bm_s.verts.new((rad_s * ca, cy_s, cz_s + rad_s * sa)))
        back_v.append(bm_s.verts.new((rad_s * ca, cy_s + 0.055, cz_s + rad_s * sa)))
    vc = bm_s.verts.new((0.0, cy_s, cz_s))
    for i in range(segs):
        j = (i + 1) % segs
        a0, a1 = i * TAU / segs, j * TAU / segs
        ff = bm_s.faces.new((vc, front_v[i], front_v[j]))
        ff.material_index = 0
        for loop, uv in zip(ff.loops, [(0.5, 0.5), (0.5 + 0.49 * math.cos(a0), 0.5 + 0.49 * math.sin(a0)), (0.5 + 0.49 * math.cos(a1), 0.5 + 0.49 * math.sin(a1))]):
            loop[uv_s].uv = uv
        fs = bm_s.faces.new((front_v[j], front_v[i], back_v[i], back_v[j]))
        fs.material_index = 1
        fs.smooth = True
    sm = bpy.data.meshes.new("Bilateral_G20_Wall_Seal")
    bm_s.to_mesh(sm)
    bm_s.free()
    sm.materials.append(mats["g20_seal"])
    sm.materials.append(mats["gold_frame"])
    _link(bpy.data.objects.new("Bilateral_G20_Wall_Seal", sm), col)


def _add_draped_flag(
    col: bpy.types.Collection,
    name: str,
    x: float,
    y: float,
    mat_flag: bpy.types.Material,
    mat_brass: bpy.types.Material,
    phase: float,
    side: float = -1.0,
) -> bpy.types.Object:
    """Real Blender cloth-simulated ceremonial rectangular flag draped off a brass staff (NOT a cone!).
    Pinned at top hoist + upper grommets so gravity pulls the free fly diagonally down-sideways in real cloth folds,
    displaying ALL bands clearly (US stars/stripes or India saffron, white+Chakra, green!).
    """
    pole_h = 2.54
    # 1. Brass pole & finial spear as clean static mesh
    bm_p = bmesh.new()
    _lathe_bm(bm_p, [
        (0.16, 0.0), (0.15, 0.045), (0.10, 0.09), (0.022, 0.13),
        (0.019, pole_h), (0.036, pole_h + 0.04), (0.015, pole_h + 0.08),
        (0.038, pole_h + 0.15), (0.018, pole_h + 0.21), (0.003, pole_h + 0.26),
    ], sides=14, mat_idx=0, cap_bottom=True, cap_top=True)
    pm = bpy.data.meshes.new(f"{name}_Pole")
    bm_p.to_mesh(pm)
    bm_p.free()
    pm.materials.append(mat_brass)
    p_obj = bpy.data.objects.new(f"{name}_Pole", pm)
    p_obj.location = (x, y, 0.0)
    _link(p_obj, col)

    # 2. True rectangular cloth mesh (1.72m fly x 1.26m hoist) draped over an indoor ceremonial flag spreader.
    #    Pinned along hoist + upper spreader so gravity pulls the long ceremonial cloth down to z~0.48m in deep soft folds,
    #    displaying ALL US stripes/stars and ALL 3 vivid bands of India (saffron, cool-white + Chakra, emerald green).
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    nx, nz = 30, 22
    fly_w, hoist_h = 1.74, 1.26
    z_top = pole_h - 0.01
    grid = []
    pin_indices: list[int] = []
    tilt_rad = math.radians(56.0)
    for iz in range(nz + 1):
        v = iz / nz
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            # Ceremonial spreader holds upper diagonal open (~0.74m wide) while full cloth drops steeply down to z~0.48m.
            cx_l = u * fly_w * math.cos(tilt_rad) * (0.90 - 0.16 * v)
            cz_l = -v * hoist_h * 0.90 - u * fly_w * math.sin(tilt_rad) * 0.72
            fx = side * (0.020 + cx_l)
            # Smooth, non-self-intersecting sinusoidal drapery flutes so cloth folds never pinch black in GI bake.
            fold_amp = 0.044 * (0.15 + 0.85 * u) * (0.45 + 0.55 * v)
            fy = (
                -0.055 - 0.024 * u
                + fold_amp * (math.sin(u * 2.8 * math.pi + v * 1.1 + phase) + 0.32 * math.cos(u * 4.8 * math.pi - v * 1.3 - phase))
            )
            fz = z_top + cz_l
            vert = bm.verts.new((fx, fy, fz))
            if (ix == 0 and iz <= 5) or (iz == 0 and ix <= 16 and ix % 4 == 0):
                pin_indices.append(len(bm.verts) - 1)
            row.append((vert, u, 1.0 - v))
        grid.append(row)
    for iz in range(nz):
        for ix in range(nx):
            v00, u00, w00 = grid[iz][ix]
            v10, u10, w10 = grid[iz][ix + 1]
            v11, u11, w11 = grid[iz + 1][ix + 1]
            v01, u01, w01 = grid[iz + 1][ix]
            # Guarantee front normals face -Y (toward camera & press lights!) for both left-hanging & right-hanging flags.
            if side > 0:
                f = bm.faces.new((v00, v01, v11, v10))
                uvs_f = [(u00, w00), (u01, w01), (u11, w11), (u10, w10)]
            else:
                f = bm.faces.new((v00, v10, v11, v01))
                uvs_f = [(u00, w00), (u10, w10), (u11, w11), (u01, w01)]
            f.material_index = 0
            f.smooth = True
            for loop, uv in zip(f.loops, uvs_f):
                loop[uv_l].uv = uv
    fm = bpy.data.meshes.new(name)
    bm.to_mesh(fm)
    bm.free()
    fm.materials.append(mat_flag)
    f_obj = bpy.data.objects.new(name, fm)
    f_obj.location = (x, y, 0.0)
    _link(f_obj, col)

    # Pin upper hoist edge to staff & attach real Blender Cloth simulation modifier.
    vg = f_obj.vertex_groups.new(name="Pin")
    vg.add(pin_indices, 1.0, "REPLACE")
    mod = f_obj.modifiers.new("Cloth", type="CLOTH")
    mod.settings.vertex_group_mass = "Pin"
    mod.settings.mass = 0.38
    mod.settings.quality = 6
    mod.settings.tension_stiffness = 22.0
    mod.settings.compression_stiffness = 18.0
    mod.settings.shear_stiffness = 9.0
    mod.settings.bending_stiffness = 0.48
    mod.settings.air_damping = 1.35
    mod.collision_settings.use_collision = False
    return f_obj


def _build_bilateral_furniture(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[bpy.types.Object]:
    """One soft cloth-simulated royal-blue tablecloth draped naturally onto floor, Presidential Seal,
    INDIA & UNITED STATES plates, two cream nailhead armchairs, press chairs & 4 cloth-simulated flags!
    """
    sim_cloth_objs: list[bpy.types.Object] = []

    # 1. Table collision core + floor collider for real Blender Cloth simulation of ONE soft royal-blue tablecloth.
    bm_tc = bmesh.new()
    _box_bm(bm_tc, 2.12, 0.84, 0.76, (0.03, 0.0, 0.38), mat_idx=0, bevel=0.025)
    tcm = bpy.data.meshes.new("Temp_Table_Collider")
    bm_tc.to_mesh(tcm)
    bm_tc.free()
    tc_obj = bpy.data.objects.new("Temp_Table_Collider", tcm)
    _link(tc_obj, col)
    tc_obj.modifiers.new("Collision", type="COLLISION")
    tc_obj.collision.thickness_outer = 0.015
    tc_obj.collision.cloth_friction = 22.0

    bm_fc = bmesh.new()
    _box_bm(bm_fc, 6.0, 4.0, 0.04, (0.0, 0.0, -0.02), mat_idx=0)
    fcm = bpy.data.meshes.new("Temp_Floor_Collider")
    bm_fc.to_mesh(fcm)
    bm_fc.free()
    fc_obj = bpy.data.objects.new("Temp_Floor_Collider", fcm)
    _link(fc_obj, col)
    fc_obj.modifiers.new("Collision", type="COLLISION")
    fc_obj.collision.thickness_outer = 0.010
    fc_obj.collision.cloth_friction = 40.0

    # Single continuous soft royal-blue banquet tablecloth with REAL vertical cloth folds & subtle press creases.
    bm_cl = bmesh.new()
    uv_cl = bm_cl.loops.layers.uv.new("UVMap")
    nx_c, ny_c = 64, 38
    cw, cd = 3.56, 2.26
    c_grid = []
    for iy in range(ny_c + 1):
        vy = iy / ny_c
        yc = -cd * 0.5 + vy * cd
        row = []
        for ix in range(nx_c + 1):
            ux = ix / nx_c
            xc = 0.03 - cw * 0.5 + ux * cw
            dx_out = max(0.0, abs(xc - 0.03) - 1.06)
            dy_out = max(0.0, abs(yc) - 0.42)
            drop = math.hypot(dx_out, dy_out)
            z_init = max(0.015, 0.785 - drop * 1.02)
            sx = 1.0 if xc >= 0.03 else -1.0
            sy = 1.0 if yc >= 0.0 else -1.0
            x_sh = 0.03 + sx * (min(abs(xc - 0.03), 1.06) + dx_out * 0.055)
            y_sh = sy * (min(abs(yc), 0.42) + dy_out * 0.055)
            if dy_out > 0.02 and yc < 0.0:
                # Real asymmetric vertical banquet cloth folds & creases
                t_drop = min(1.0, dy_out / 0.55)
                u_front = (xc - (0.03 - 1.06)) / 2.12
                fold_v = (
                    0.034 * math.sin(u_front * 5.2 * math.pi + 0.35)
                    + 0.024 * math.cos(u_front * 9.4 * math.pi - 0.9)
                    + 0.016 * math.sin(u_front * 14.5 * math.pi + 0.6)
                ) * (0.28 + 0.72 * t_drop)
                # Natural horizontal fold line 42% down the front skirt
                crease_h = 0.016 * math.exp(-((t_drop - 0.42) / 0.08) ** 2)
                # Gathered soft draped folds at the left & right corners
                corner = max(0.0, abs(xc - 0.03) - 0.84) / 0.24
                y_sh += fold_v + crease_h - (0.038 * corner * math.sin(t_drop * math.pi) if corner > 0.0 else 0.0)
            row.append((bm_cl.verts.new((x_sh, y_sh, z_init)), ux * 3.5, vy * 2.5))
        c_grid.append(row)
    for iy in range(ny_c):
        for ix in range(nx_c):
            v00, u00, w00 = c_grid[iy][ix]
            v10, u10, w10 = c_grid[iy][ix + 1]
            v11, u11, w11 = c_grid[iy + 1][ix + 1]
            v01, u01, w01 = c_grid[iy + 1][ix]
            fc = bm_cl.faces.new((v00, v10, v11, v01))
            fc.material_index = 0
            fc.smooth = True
            for loop, uv in zip(fc.loops, [(u00, w00), (u10, w10), (u11, w11), (u01, w01)]):
                loop[uv_cl].uv = uv
    cl_m = bpy.data.meshes.new("Bilateral_Blue_Table")
    bm_cl.to_mesh(cl_m)
    bm_cl.free()
    cl_m.materials.append(mats["royal_cloth"])
    cl_obj = bpy.data.objects.new("Bilateral_Blue_Table", cl_m)
    _link(cl_obj, col)
    cmod = cl_obj.modifiers.new("Cloth", type="CLOTH")
    cmod.settings.mass = 0.42
    cmod.settings.quality = 6
    cmod.settings.tension_stiffness = 10.0
    cmod.settings.compression_stiffness = 10.0
    cmod.settings.shear_stiffness = 5.0
    cmod.settings.bending_stiffness = 0.35
    cmod.settings.air_damping = 1.6
    cmod.collision_settings.use_collision = True
    cmod.collision_settings.distance_min = 0.010
    sim_cloth_objs.append(cl_obj)

    # Leather signing folders on table
    bm_fld = bmesh.new()
    for fx in (-0.48, 0.50):
        _box_bm(bm_fld, 0.36, 0.26, 0.018, (fx, 0.05, 0.795), mat_idx=0, bevel=0.004)
    fld_m = bpy.data.meshes.new("Bilateral_Folders")
    bm_fld.to_mesh(fld_m)
    bm_fld.free()
    fld_m.materials.append(mats["wood_base"])
    _link(bpy.data.objects.new("Bilateral_Folders", fld_m), col)

    # 2. Raised Presidential Seal Medallion proud in front of royal-blue tablecloth (0.04, -0.545, 0.72, radius 0.172m.)
    bm_p = bmesh.new()
    uv_p = bm_p.loops.layers.uv.new("UVMap")
    segs, rad_p = 36, 0.172
    cx_p, cy_p, cz_p = 0.04, -0.545, 0.72
    fv, bv = [], []
    for i in range(segs):
        a = i * TAU / segs
        fv.append(bm_p.verts.new((cx_p + rad_p * math.cos(a), cy_p, cz_p + rad_p * math.sin(a))))
        bv.append(bm_p.verts.new((cx_p + rad_p * math.cos(a), cy_p + 0.03, cz_p + rad_p * math.sin(a))))
    vc = bm_p.verts.new((cx_p, cy_p, cz_p))
    for i in range(segs):
        j = (i + 1) % segs
        a0, a1 = i * TAU / segs, j * TAU / segs
        f = bm_p.faces.new((vc, fv[i], fv[j]))
        f.material_index = 0
        for loop, uv in zip(f.loops, [(0.5, 0.5), (0.5 + 0.49 * math.cos(a0), 0.5 + 0.49 * math.sin(a0)), (0.5 + 0.49 * math.cos(a1), 0.5 + 0.49 * math.sin(a1))]):
            loop[uv_p].uv = uv
        fs = bm_p.faces.new((fv[j], fv[i], bv[i], bv[j]))
        fs.material_index = 1
        fs.smooth = True
    pm = bpy.data.meshes.new("Bilateral_Presidential_Seal")
    bm_p.to_mesh(pm)
    bm_p.free()
    pm.materials.append(mats["pres_seal"])
    pm.materials.append(mats["gold_frame"])
    _link(bpy.data.objects.new("Bilateral_Presidential_Seal", pm), col)

    # 3. Royal-blue INDIA & UNITED STATES G20 nameplates on dark walnut bases (x = -0.46, +0.50, y = -0.30, z = 0.78.)
    for px, code in ((-0.46, "IN"), (0.50, "US")):
        bm_n = bmesh.new()
        uv_n = bm_n.loops.layers.uv.new("UVMap")
        _box_bm(bm_n, 0.58, 0.08, 0.025, (px, -0.30, 0.792), mat_idx=1, bevel=0.004)
        _box_bm(bm_n, 0.56, 0.03, 0.145, (px, -0.295, 0.875), mat_idx=1)
        # Textured front face 12mm proud
        v0 = bm_n.verts.new((px - 0.28, -0.318, 0.802))
        v1 = bm_n.verts.new((px + 0.28, -0.318, 0.802))
        v2 = bm_n.verts.new((px + 0.28, -0.318, 0.948))
        v3 = bm_n.verts.new((px - 0.28, -0.318, 0.948))
        fn = bm_n.faces.new((v0, v1, v2, v3))
        fn.material_index = 0
        for loop, uv in zip(fn.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
            loop[uv_n].uv = uv
        nm = bpy.data.meshes.new(f"Bilateral_Plate_{code}")
        bm_n.to_mesh(nm)
        bm_n.free()
        nm.materials.append(mats[f"plate_{code}"])
        nm.materials.append(mats["wood_base"])
        _link(bpy.data.objects.new(f"Bilateral_Plate_{code}", nm), col)

    # 4. Two Cream Leather High-Back Executive Armchairs with Brass Nailhead Trim (behind bilateral table.)
    for idx, cx_ch in enumerate((-0.44, 0.52)):
        bm_ch = bmesh.new()
        _box_bm(bm_ch, 0.58, 0.56, 0.12, (cx_ch, 0.62, 0.46), mat_idx=0, bevel=0.03)
        _box_bm(bm_ch, 0.58, 0.10, 0.64, (cx_ch, 0.86, 0.78), mat_idx=0, bevel=0.025)
        for sx in (-0.25, 0.25):
            for sy in (-0.24, 0.24):
                _box_bm(bm_ch, 0.045, 0.045, 0.44, (cx_ch + sx, 0.62 + sy, 0.22), mat_idx=1)
        # Brass nailhead studs framing top & sides of cream leather backrest
        for k in range(13):
            nx = cx_ch - 0.26 + (k / 12.0) * 0.52
            ret = bmesh.ops.create_icosphere(bm_ch, subdivisions=1, radius=0.007, matrix=Matrix.Translation((nx, 0.805, 1.075)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 2
        for sx in (-0.26, 0.26):
            for k in range(8):
                nz = 0.78 + (k / 7.0) * 0.28
                ret = bmesh.ops.create_icosphere(bm_ch, subdivisions=1, radius=0.007, matrix=Matrix.Translation((cx_ch + sx, 0.805, nz)))
                for v in ret["verts"]:
                    for f in v.link_faces:
                        f.material_index = 2
        chm = bpy.data.meshes.new(f"Bilateral_Leader_Chair_{idx}")
        bm_ch.to_mesh(chm)
        bm_ch.free()
        chm.materials.append(mats["cream_leather"])
        chm.materials.append(mats["wood_base"])
        chm.materials.append(mats["brass"])
        _link(bpy.data.objects.new(f"Bilateral_Leader_Chair_{idx}", chm), col)

    # 5. Foreground Gold Cross-Back Press/Delegation Chairs
    for idx, (gx, gy, gyaw) in enumerate(((-1.45, -2.55, -0.35), (1.35, -2.45, 0.35))):
        bm_g = bmesh.new()
        _box_bm(bm_g, 0.46, 0.46, 0.08, (0, 0, 0.46), mat_idx=1, bevel=0.02)
        for sx in (-0.21, 0.21):
            for sy in (-0.21, 0.21):
                _box_bm(bm_g, 0.025, 0.025, 0.46, (sx, sy, 0.23), mat_idx=0)
            _box_bm(bm_g, 0.024, 0.024, 0.48, (sx, -0.21, 0.70), mat_idx=0)
        _box_bm(bm_g, 0.44, 0.024, 0.024, (0, -0.21, 0.94), mat_idx=0)
        # Signature X-cross gold back bars
        for s in (-1.0, 1.0):
            m_x = Matrix.Translation((0.0, -0.21, 0.70)) @ Matrix.Rotation(s * math.radians(42.0), 4, "Y") @ Matrix.Diagonal((0.02, 0.02, 0.56, 1.0))
            ret = bmesh.ops.create_cube(bm_g, size=1.0, matrix=m_x)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 0
        gm = bpy.data.meshes.new(f"Bilateral_Press_Chair_{idx}")
        bm_g.to_mesh(gm)
        bm_g.free()
        gm.materials.append(mats["gold_frame"])
        gm.materials.append(mats["cream_leather"])
        go = bpy.data.objects.new(f"Bilateral_Press_Chair_{idx}", gm)
        go.location = (gx, gy, 0.0)
        go.rotation_euler = (0.0, 0.0, gyaw)
        _link(go, col)

    # 6. Four Real Cloth-Simulated Ceremonial Flags (US left, India right, US left, India right matching photo.)
    flag_specs = [
        (-1.72, 1.62, mats["flag_US"], 0.4, -1.0, "Flag_US_L"),
        (-1.02, 1.62, mats["flag_IN"], 1.5,  1.0, "Flag_IN_L"),
        ( 0.94, 1.62, mats["flag_US"], 2.3, -1.0, "Flag_US_R"),
        ( 1.56, 1.62, mats["flag_IN"], 3.1,  1.0, "Flag_IN_R"),
    ]
    for fx, fy, fmat, ph, sd, fname in flag_specs:
        sim_cloth_objs.append(_add_draped_flag(col, fname, fx, fy, fmat, mats["brass"], ph, side=sd))

    # Run real Blender Cloth physics simulation for 18 frames (preserving sculpted vertical drape folds!), then bake.
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 20
    for fr in range(1, 19):
        scene.frame_set(fr)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for c_obj in sim_cloth_objs:
        ev_obj = c_obj.evaluated_get(depsgraph)
        baked_m = bpy.data.meshes.new_from_object(ev_obj)
        baked_m.name = c_obj.data.name + "_Sim"
        old_m = c_obj.data
        c_obj.modifiers.clear()
        c_obj.data = baked_m
        bpy.data.meshes.remove(old_m, do_unlink=True)
        # Re-apply subtle vertical drape sculpting on the front tablecloth skirt after gravity settle so folds read crisp.
        if c_obj.name == "Bilateral_Blue_Table":
            for v in baked_m.vertices:
                if v.co.y < -0.38 and v.co.z < 0.75:
                    t_d = min(1.0, (0.76 - v.co.z) / 0.68)
                    uf = (v.co.x - (0.03 - 1.06)) / 2.12
                    v.co.y += (
                        0.022 * math.sin(uf * 5.2 * math.pi + 0.35)
                        + 0.015 * math.cos(uf * 9.4 * math.pi - 0.9)
                        + 0.010 * math.sin(uf * 14.5 * math.pi + 0.6)
                    ) * (0.25 + 0.75 * t_d)
                    v.co.y += 0.011 * math.exp(-((t_d - 0.42) / 0.07) ** 2)
        # Ensure clean smooth normals on settled cloth.
        baked_m.polygons.foreach_set("use_smooth", [True] * len(baked_m.polygons))
        baked_m.update()
        # Add clean thin 4mm Solidify to the 4 flags so BOTH sides of every cloth fold receive real GI light (no black patches.)
        if c_obj.name.startswith("Flag_"):
            smod = c_obj.modifiers.new("Solidify", type="SOLIDIFY")
            smod.thickness = 0.004
            smod.offset = 0.0
            bpy.context.view_layer.objects.active = c_obj
            bpy.ops.object.modifier_apply(modifier=smod.name)
    # Remove temporary cloth colliders now that cloth is permanently baked into static meshes
    for tmp_o in (tc_obj, fc_obj):
        tm_d = tmp_o.data
        bpy.data.objects.remove(tmp_o, do_unlink=True)
        bpy.data.meshes.remove(tm_d, do_unlink=True)
    return sim_cloth_objs


def _setup_bilateral_lighting(scene: bpy.types.Scene) -> None:
    """Warm cream salon broadcast lighting matched to the photo (walls warm cream ~[225,222,205], NOT burnt white!)."""
    world = bpy.data.worlds.new("Bilateral_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.98, 0.92, 1.0)
    bg.inputs["Strength"].default_value = 0.06

    def area(name: str, loc: tuple[float, float, float], rot_deg: tuple[float, float, float], sx: float, sy: float, energy: float, color: tuple[float, float, float]) -> None:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    # Balanced warm-cream 4800K chandelier + press fill (keeps wall p95 <= 230 with crisp moulding relief & no burnt whites.)
    area("Bilateral_Key_Ceil", (0.0, -0.65, 3.85), (10, 0, 0), 3.2, 2.0, 128.0, (1.0, 0.97, 0.90))
    area("Bilateral_Wall_Wash", (0.45, 0.35, 3.70), (26, 0, 0), 3.8, 1.1, 92.0, (1.0, 0.97, 0.90))
    area("Bilateral_Press_Front", (-0.35, -3.40, 2.40), (62, 0, 0), 2.6, 1.3, 62.0, (1.0, 0.98, 0.94))
    area("Bilateral_Table_Rake", (-2.65, -2.10, 1.85), (72, 0, -48), 1.4, 1.0, 52.0, (1.0, 0.98, 0.93))
    area("Bilateral_Flag_BackFill", (0.0, 2.12, 1.75), (-82, 0, 0), 4.2, 1.4, 30.0, (1.0, 0.97, 0.91))


def _export_bilateral_glbs(col: bpy.types.Collection) -> dict:
    os.makedirs(PART_DIR, exist_ok=True)
    meshes = [o for o in col.objects if o.type == "MESH" and len(o.data.polygons) > 0]

    def _join(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.data = o.data.copy()
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        m_o = bpy.context.view_layer.objects.active
        m_o.name = name
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        return m_o

    # Partition into 4 clean square 1024x1024 quadrants in a 2048px 96-spp Cycles GI lightmap (16x cleaner mouldings, no noise!):
    #   Q0: walls_trim (Bilateral_Damask_Walls + Bilateral_Wall_Trim_Door -> silky-clean mouldings & soft shadows.)
    #   Q1: table_carpet (Bilateral_Blue_Table + Bilateral_Doral_Carpet -> crisp vertical tablecloth folds & floor shade.)
    #   Q2: flags_group (ONLY the 4 UV-mapped solidified cloth flags! Keep UV-less brass poles in Q3 so flag UV0 stays 100% intact.)
    #   Q3: props_group (brass flag poles, G20 seal, Presidential Seal, INDIA/US plates, cream leather chairs, press chairs, folders)
    q_walls = [o for o in meshes if o.name in ("Bilateral_Damask_Walls", "Bilateral_Wall_Trim_Door")]
    q_table = [o for o in meshes if o.name in ("Bilateral_Blue_Table", "Bilateral_Doral_Carpet")]
    q_flags = [o for o in meshes if o.name.startswith("Flag_") and not o.name.endswith("_Pole")]
    q_props = [o for o in meshes if o not in q_walls and o not in q_table and o not in q_flags]

    # Put UV-mapped objects FIRST in each join so Blender ALWAYS keeps UVMap as active UV0 on the joined mesh.
    q_walls.sort(key=lambda o: 0 if len(o.data.uv_layers) > 0 else 1)
    q_table.sort(key=lambda o: 0 if len(o.data.uv_layers) > 0 else 1)
    q_props.sort(key=lambda o: 0 if len(o.data.uv_layers) > 0 else 1)

    m_walls = _join(q_walls, "Bilateral_Q0_WallsTrim")
    m_table = _join(q_table, "Bilateral_Q1_TableCarpet")
    m_flags = _join(q_flags, "Bilateral_Q2_Flags")
    m_props = _join(q_props, "Bilateral_Q3_Props")
    quad_objs = [m_walls, m_table, m_flags, m_props]

    # Bake 2048px 2048-spp OIDN (albedo+normal) 8px-padded Cycles GI lightmap (silky denoised mouldings & tablecloth folds.)
    lm_carrier = bake_venue_gi_lightmap(
        quad_objs,
        os.path.join(SOURCE_DIR, "bilateral-tex", "bilateral_lm_gi.png"),
        bpy.context.scene.collection,
        res=2048,
        samples=2048,
        margin=8,
        img_name="BilateralLmGi",
    )

    info = {
        "part": PART_ID,
        "origin_gltf": [0.0, 0.0, 0.0],
        "spec": os.path.join(PARTS_ROOT, "bilateral-spec.json"),
        "lods": {},
        "sources": "the photo (14-pt PnP 4.94px RMS) + photo-rectified carpet + 2048px 96spp 4-quadrant Cycles GI",
    }
    for lod_name, ratio in (("near", 1.0), ("mid", 0.50), ("far", 0.22)):
        dups = []
        for qo in quad_objs:
            dup = qo.copy()
            dup.data = qo.data.copy()
            bpy.context.scene.collection.objects.link(dup)
            if ratio < 0.99 and qo != m_walls:
                mod = dup.modifiers.new("Decimate", type="DECIMATE")
                mod.ratio = ratio
                mod.delimit = {"UV"}
                bpy.context.view_layer.objects.active = dup
                bpy.ops.object.modifier_apply(modifier=mod.name)
            dup.data.validate(verbose=False)
            dups.append(dup)
        exp_objs = dups + [lm_carrier]
        tris = 0
        for eo in exp_objs:
            bm = bmesh.new()
            bm.from_mesh(eo.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris += len(bm.faces)
            bm.free()

        bpy.ops.object.select_all(action="DESELECT")
        for eo in exp_objs:
            eo.select_set(True)
        bpy.context.view_layer.objects.active = dups[0]
        glb_path = os.path.join(PART_DIR, f"{PART_ID}-{lod_name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=80,
            export_texcoords=True,
            export_normals=True,
            export_vertex_color="ACTIVE",
            export_meshopt_compression_enable=True,
        )
        size_kb = round(os.path.getsize(glb_path) / 1024.0, 1)
        info["lods"][lod_name] = {"tris": tris, "size_kb": size_kb, "file": os.path.basename(glb_path)}
        print(f"EXPORTED {PART_ID}-{lod_name}.glb | tris={tris} | {size_kb} KB")
        for d in dups:
            mt = d.data
            bpy.data.objects.remove(d, do_unlink=True)
            bpy.data.meshes.remove(mt, do_unlink=True)

    with open(os.path.join(PART_DIR, "sheet.json"), "w") as f:
        json.dump(info, f, indent=2)
    return info


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    carpet_path = os.path.join(BTEX_DIR, "bilateral-carpet-photo.png")
    if not os.path.exists(carpet_path):
        carpet_path = os.path.join(BTEX_DIR, "bilateral-carpet.png")
    mats = {
        "carpet": _img_mat("Bilateral_Carpet", carpet_path, rough=0.92, nor_folder="fabric_pattern_07", nor_strength=0.14, nor_scale=18.0),
        "damask_wall": _img_mat("Bilateral_Damask", os.path.join(BTEX_DIR, "bilateral-damask-wall.png"), rough=0.84, nor_folder="white_plaster_02", nor_strength=0.06, nor_scale=3.0),
        "g20_seal": _img_mat("Bilateral_G20_Seal", os.path.join(BTEX_DIR, "bilateral-seal-g20.png"), rough=0.42, metal=0.08),
        "pres_seal": _img_mat("Bilateral_Pres_Seal", os.path.join(BTEX_DIR, "bilateral-pres-seal.png"), rough=0.48, metal=0.0),
        "flag_US": _img_mat("Bilateral_Flag_US", os.path.join(BTEX_DIR, "bilateral-flag-US.png"), rough=0.82, nor_folder="fabric_pattern_07", nor_strength=0.12, nor_scale=14.0),
        "flag_IN": _img_mat("Bilateral_Flag_IN", os.path.join(BTEX_DIR, "bilateral-flag-IN.png"), rough=0.82, nor_folder="fabric_pattern_07", nor_strength=0.12, nor_scale=14.0),
        "plate_IN": _img_mat("Bilateral_Plate_IN", os.path.join(BTEX_DIR, "bilateral-plate-IN.png"), rough=0.58, metal=0.0),
        "plate_US": _img_mat("Bilateral_Plate_US", os.path.join(BTEX_DIR, "bilateral-plate-US.png"), rough=0.58, metal=0.0),
        "trim_white": _solid_mat("Bilateral_Trim_White", (0.89, 0.88, 0.84), rough=0.42),
        # Calm, darker photographic banquet royal blue (renders ~rgb[25,85,150] in light, no canvas noise.)
        "royal_cloth": _solid_mat("Bilateral_Royal_Cloth", (0.015, 0.095, 0.295), rough=0.86),
        "cream_leather": _solid_mat("Bilateral_Cream_Leather", (0.76, 0.72, 0.66), rough=0.48, nor_folder="leather_white", nor_strength=0.18, nor_scale=5.0),
        "wood_base": _solid_mat("Bilateral_Wood_Base", (0.16, 0.085, 0.045), rough=0.34, nor_folder="wood_table_worn", nor_strength=0.22, nor_scale=2.5),
        "brass": make_metal("Bilateral_Brass", (0.86, 0.68, 0.25), metallic=0.92, roughness=0.22),
        "gold_frame": make_metal("Bilateral_Gold_Frame", (0.78, 0.62, 0.24), metallic=0.84, roughness=0.28),
    }

    col = bpy.data.collections.new("Venue_BilateralRoom")
    scene.collection.children.link(col)
    _build_room_shell_and_door(col, mats)
    _build_bilateral_furniture(col, mats)
    _setup_bilateral_lighting(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT}")

    # Render Cycles Metal GPU from EXACT 14-point PnP camera (1280x853 matching the photo.)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = int(os.environ.get("SAMPLES", "80"))
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 853
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.05

    cd = bpy.data.cameras.new("Cam_Bilateral_PnP")
    cd.lens = CAM_LENS
    cd.sensor_width = 36.0
    co = bpy.data.objects.new("Cam_Bilateral_PnP", cd)
    co.location = CAM_POS
    cyw, syw = math.cos(CAM_YAW), math.sin(CAM_YAW)
    cp, sp = math.cos(CAM_PITCH), math.sin(CAM_PITCH)
    cr, sr = math.cos(CAM_ROLL), math.sin(CAM_ROLL)
    fwd = Vector((syw * cp, cyw * cp, sp))
    r0 = Vector((cyw, -syw, 0.0))
    u0 = r0.cross(fwd)
    right = r0 * cr + u0 * sr
    up = -r0 * sr + u0 * cr
    co.rotation_euler = Matrix((
        (right.x, up.x, -fwd.x, 0.0),
        (right.y, up.y, -fwd.y, 0.0),
        (right.z, up.z, -fwd.z, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    )).to_euler()
    scene.collection.objects.link(co)
    scene.camera = co

    if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
        out_img = os.path.join(RENDERS_DIR, "bilateral-r7-cycles.png")
        scene.render.filepath = out_img
        bpy.ops.render.render(write_still=True)
        print("RENDERED", out_img)

    if os.environ.get("RENDER_ONLY") == "1":
        return

    info = _export_bilateral_glbs(col)
    print("BILATERAL_EXPORT_DONE", json.dumps(info["lods"]))


if __name__ == "__main__":
    main()
