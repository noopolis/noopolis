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
