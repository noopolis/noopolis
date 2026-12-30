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

from materials import PBR_ROOT, build_doral_materials, make_metal, make_scanned_material
from classical_parts import (
    TAU, _box_bm, _lathe_bm, _link,
    add_balustrade_run, add_pleated_flag,
    create_baluster_mesh, create_corinthian_column_mesh, create_parapet_statue_mesh,
)
from venue_lightmap import bake_venue_gi_lightmap

SOURCE_DIR = os.environ.get("DORAL_SOURCES", "") + "/blender"
RENDERS_DIR = os.path.join(SOURCE_DIR, "renders")
BLEND_OUT = os.path.join(SOURCE_DIR, "doral-family-terrace.blend")
PARTS_ROOT = os.environ.get("DORAL_PARTS", "")
PART_ID = "venue-family-terrace"
PART_DIR = os.path.join(PARTS_ROOT, PART_ID)
HDRI_EXR = os.environ.get("DORAL_ASSETS", "") + "/hdri/kloofendal_43d_clear_puresky_2k.exr"

# Exact PnP-solved geometry & camera constants from terrace-spec.json (RMS 4.68 px @ 1280x720):
CAM_POS = Vector((4.7507, -8.2822, 2.2503))
CAM_YAW = math.radians(-20.300)
CAM_PITCH = math.radians(0.918)
CAM_ROLL = math.radians(0.341)
CAM_LENS = 24.673

RCX, RCY = 7.08, 29.23
R_BAL = 17.26
R_DRUM = 15.66
Z_TOP = 1.00
Z_BAL2 = 3.72
Z_ENTAB = 6.02
Z_ROT = 9.72

G20_40_FLAGS = [
    ((0.46, 0.67, 0.86), (0.95, 0.95, 0.95), (0.46, 0.67, 0.86)),
    ((0.02, 0.13, 0.42), (0.95, 0.95, 0.95), (0.82, 0.06, 0.14)),
    ((0.02, 0.52, 0.22), (0.96, 0.82, 0.05), (0.03, 0.16, 0.46)),
    ((0.80, 0.10, 0.10), (0.96, 0.96, 0.96), (0.80, 0.10, 0.10)),
    ((0.82, 0.10, 0.07), (0.96, 0.82, 0.12), (0.82, 0.10, 0.07)),
    ((0.03, 0.18, 0.58), (0.96, 0.80, 0.08), (0.03, 0.18, 0.58)),
    ((0.03, 0.22, 0.60), (0.95, 0.95, 0.95), (0.84, 0.14, 0.14)),
    ((0.08, 0.08, 0.08), (0.80, 0.06, 0.06), (0.96, 0.78, 0.06)),
    ((0.95, 0.52, 0.12), (0.96, 0.96, 0.96), (0.06, 0.48, 0.12)),
    ((0.80, 0.08, 0.12), (0.96, 0.96, 0.96), (0.96, 0.96, 0.96)),
    ((0.03, 0.50, 0.24), (0.96, 0.96, 0.96), (0.78, 0.12, 0.16)),
    ((0.96, 0.96, 0.96), (0.76, 0.04, 0.14), (0.96, 0.96, 0.96)),
    ((0.96, 0.96, 0.96), (0.04, 0.20, 0.52), (0.78, 0.08, 0.14)),
    ((0.03, 0.40, 0.24), (0.96, 0.96, 0.96), (0.78, 0.08, 0.12)),
    ((0.96, 0.96, 0.96), (0.04, 0.22, 0.60), (0.80, 0.10, 0.10)),
    ((0.04, 0.42, 0.20), (0.95, 0.95, 0.95), (0.04, 0.42, 0.20)),
    ((0.84, 0.06, 0.10), (0.96, 0.96, 0.96), (0.84, 0.06, 0.10)),
    ((0.03, 0.14, 0.42), (0.96, 0.96, 0.96), (0.78, 0.08, 0.14)),
    ((0.18, 0.20, 0.42), (0.96, 0.96, 0.96), (0.74, 0.10, 0.16)),
    ((0.05, 0.48, 0.18), (0.94, 0.80, 0.06), (0.05, 0.48, 0.18)),
]


def _import_glb_into(
    col: bpy.types.Collection,
    glb_path: str,
    loc: tuple[float, float, float],
    yaw: float = 0.0,
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0),
    tint_canopy: tuple[float, float, float] | None = None,
    darken_factor: float = 1.0,
    hedge_palette: bool = False,
) -> list[bpy.types.Object]:
    if not os.path.exists(glb_path):
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    new_objs = list(set(bpy.data.objects) - before)
    for o in new_objs:
        if o.parent is None:
            o.location = loc
            o.rotation_euler = (0.0, 0.0, yaw)
            o.scale = scale
        if (tint_canopy is not None or darken_factor < 0.99 or hedge_palette) and o.type == "MESH":
            for i, m in enumerate(o.data.materials):
                if not m:
                    continue
                if tint_canopy is not None and ("canopy" in m.name.lower() or "fabric" in m.name.lower() or "cloth" in m.name.lower() or i == 0):
                    mc = m.copy()
                    if mc.use_nodes:
                        bs = next((n for n in mc.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                        if bs:
                            for lk in list(bs.inputs["Base Color"].links):
                                mc.node_tree.links.remove(lk)
                            bs.inputs["Base Color"].default_value = (*tint_canopy, 1.0)
                    o.data.materials[i] = mc
                elif hedge_palette or darken_factor < 0.99:
                    mc = m.copy()
                    if mc.use_nodes:
                        nt = mc.node_tree
                        bs = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                        if bs:
                            mn = m.name.lower()
                            if hedge_palette:
                                if "sun" in mn:
                                    mul = (0.86, 0.84, 0.54)
                                elif "core" in mn:
                                    mul = (0.26, 0.27, 0.19)
                                else:
                                    mul = (0.42, 0.43, 0.29)
                            else:
                                mul = (darken_factor, darken_factor, darken_factor)
                            bc = bs.inputs["Base Color"]
                            if bc.is_linked:
                                src = bc.links[0].from_socket
                                nt.links.remove(bc.links[0])
                                mix = nt.nodes.new("ShaderNodeMix")
                                mix.data_type = "RGBA"
                                mix.blend_type = "MULTIPLY"
                                mix.inputs["Factor"].default_value = 1.0
                                mix.inputs["B"].default_value = (mul[0], mul[1], mul[2], 1.0)
                                nt.links.new(src, mix.inputs["A"])
                                nt.links.new(mix.outputs["Result"], bc)
                            else:
                                c = bc.default_value
                                bc.default_value = (c[0] * mul[0], c[1] * mul[1], c[2] * mul[2], c[3])
                    o.data.materials[i] = mc
        for c in list(o.users_collection):
            c.objects.unlink(o)
        col.objects.link(o)
    return new_objs


def _build_curved_wrought_rail(
    col: bpy.types.Collection,
    name: str,
    p0: Vector,
    p1: Vector,
    h_rail: float,
    mats: dict[str, bpy.types.Material],
) -> None:
    """Sweeping curved ornate black wrought-iron balustrade with baroque S/C-curls & brass finials."""
    bm = bmesh.new()
    vec = p1 - p0
    horiz_len = math.hypot(vec.x, vec.y)
    yaw = math.atan2(vec.y, vec.x)

    def z_curve(t: float) -> float:
        return vec.z * (3 * t * t - 2 * t * t * t)

    n_seg = 20
    for z_off, rad, m_idx in ((h_rail, 0.034, 1), (h_rail - 0.09, 0.018, 0), (0.08, 0.020, 0)):
        for i in range(n_seg):
            t0, t1 = i / n_seg, (i + 1) / n_seg
            a = Vector((t0 * horiz_len, 0.0, z_curve(t0) + z_off))
            b = Vector((t1 * horiz_len, 0.0, z_curve(t1) + z_off))
            dv = b - a
            q = Vector((0, 0, 1)).rotation_difference(dv.normalized())
            m = Matrix.Translation((a + b) * 0.5) @ q.to_matrix().to_4x4()
            ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=rad, radius2=rad, depth=dv.length + 0.008, matrix=m)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = m_idx
                    f.smooth = True

    # End posts with gleaming brass urn finials (matching exact bottom & top posts of the photo.)
    for frac in (0.0, 0.07, 1.0):
        px = frac * horiz_len
        pz = z_curve(frac)
        _box_bm(bm, 0.068, 0.068, h_rail + 0.04, (px, 0.0, pz + h_rail * 0.5), mat_idx=0)
        if frac in (0.0, 1.0):
            before_f = set(bm.verts)
            _lathe_bm(bm, [
                (0.062, pz + h_rail + 0.02), (0.085, pz + h_rail + 0.07),
                (0.032, pz + h_rail + 0.12), (0.062, pz + h_rail + 0.18), (0.006, pz + h_rail + 0.25),
            ], sides=14, mat_idx=1, cap_top=True)
            for v in (set(bm.verts) - before_f):
                v.co.x += px

    # Dense baroque spiral S-curls & C-scrolls with warm gold leaf accents filling the panel
    n_bays = max(8, int(horiz_len / 0.36))
    for k in range(n_bays):
        u0 = 0.08 + 0.90 * ((k + 0.5) / n_bays)
        cx = u0 * horiz_len
        cz = z_curve(u0) + h_rail * 0.48
        s_pts = [Vector((cx + ((j / 10.0) * 2.0 - 1.0) * 0.16 + 0.05 * math.sin(((j / 10.0) * 2.0 - 1.0) * math.pi), 0.0, cz + ((j / 10.0) * 2.0 - 1.0) * 0.34)) for j in range(11)]
        for j in range(len(s_pts) - 1):
            dv = s_pts[j + 1] - s_pts[j]
            qt = Vector((0, 0, 1)).rotation_difference(dv.normalized())
            m = Matrix.Translation((s_pts[j] + s_pts[j + 1]) * 0.5) @ qt.to_matrix().to_4x4()
            ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=5, radius1=0.013, radius2=0.013, depth=dv.length + 0.005, matrix=m)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 0
        for sx_off, sz_off, rad_s in ((-0.10, 0.18, 0.115), (0.10, -0.18, 0.115), (0.11, 0.16, 0.085), (-0.11, -0.16, 0.085)):
            n_r = 9
            for j in range(n_r):
                a0, a1 = j * TAU / n_r, (j + 1) * TAU / n_r
                q0 = Vector((cx + sx_off + rad_s * math.cos(a0), 0.0, cz + sz_off + rad_s * math.sin(a0)))
                q1 = Vector((cx + sx_off + rad_s * math.cos(a1), 0.0, cz + sz_off + rad_s * math.sin(a1)))
                dv = q1 - q0
                qt = Vector((0, 0, 1)).rotation_difference(dv.normalized())
                m = Matrix.Translation((q0 + q1) * 0.5) @ qt.to_matrix().to_4x4()
                ret = bmesh.ops.create_cone(bm, cap_ends=True, segments=5, radius1=0.011, radius2=0.011, depth=dv.length + 0.004, matrix=m)
                for v in ret["verts"]:
                    for f in v.link_faces:
                        f.material_index = 0
        ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.032, matrix=Matrix.Translation((cx, 0.0, cz)))
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 1

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mats["iron"])
    mesh.materials.append(mats["brass"])
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (p0.x, p0.y, p0.z)
    obj.rotation_euler = (0.0, 0.0, yaw)
    _link(obj, col)


def _add_poinsettia_bowl(bm: bmesh.types.BMesh, cx: float, cy: float, z_base: float, m_stone: int, m_red: int, m_leaf: int) -> None:
    """Classical carved limestone urn overflowing with real layered pointed crimson poinsettia star-bracts & foliage."""
    before_u = set(bm.verts)
    _lathe_bm(bm, [
        (0.32, z_base), (0.30, z_base + 0.08), (0.16, z_base + 0.22),
        (0.42, z_base + 0.44), (0.52, z_base + 0.62), (0.46, z_base + 0.68), (0.38, z_base + 0.60),
    ], sides=18, mat_idx=m_stone, cap_bottom=True)
    for v in (set(bm.verts) - before_u):
        v.co.x += cx
        v.co.y += cy

    def _add_petal(origin: Vector, yaw_a: float, pitch_a: float, length: float, width: float, mat_idx: int) -> None:
        rot = Matrix.Rotation(yaw_a, 4, "Z") @ Matrix.Rotation(pitch_a, 4, "Y")
        # Pointed arched botanical bract/leaf (5 verts: base, left-mid, right-mid, center-mid-ridge, pointed tip)
        pts = [
            Vector((0.0, 0.0, 0.0)),
            Vector((length * 0.42, -width * 0.5, length * 0.06)),
            Vector((length * 0.42, width * 0.5, length * 0.06)),
            Vector((length, 0.0, -length * 0.14)),
            Vector((length * 0.45, 0.0, length * 0.11)),
        ]
        vs = [bm.verts.new(origin + (rot @ p)) for p in pts]
        for tri in ((vs[0], vs[1], vs[4]), (vs[0], vs[4], vs[2]), (vs[1], vs[3], vs[4]), (vs[4], vs[3], vs[2])):
            f = bm.faces.new(tri)
            f.material_index = mat_idx
            f.smooth = True

    # Lower collar of radiating pointed dark-green poinsettia foliage leaves spilling over the urn rim
    for k in range(22):
        ang = k * TAU / 22.0 + 0.12
        org = Vector((cx + 0.34 * math.cos(ang), cy + 0.34 * math.sin(ang), z_base + 0.64))
        _add_petal(org, ang, math.radians(18.0 + (k % 3) * 10.0), 0.28, 0.11, m_leaf)

    # 16 multi-whorl star-shaped crimson poinsettia flowers (8 pointed bracts each!) lushly overflowing the right-edge urn
    bloom_specs = []
    for k in range(10):
        ang = k * TAU / 10.0
        bloom_specs.append((0.38 * math.cos(ang), 0.38 * math.sin(ang), 0.78, ang, 0.30))
    for k in range(6):
        ang = k * TAU / 6.0 + 0.32
        bloom_specs.append((0.22 * math.cos(ang), 0.22 * math.sin(ang), 0.98, ang, 0.16))
    bloom_specs.append((0.0, 0.0, 1.12, 0.4, 0.04))
    for bx, by, bz, bang, tilt in bloom_specs:
        org = Vector((cx + bx, cy + by, z_base + bz))
        for b_i in range(7):
            pa = bang + b_i * TAU / 7.0
            _add_petal(org, pa, math.radians(10.0) + tilt * math.cos(pa - bang), 0.26, 0.105, m_red)
        for b_i in range(5):
            pa = bang + b_i * TAU / 5.0 + 0.35
            _add_petal(org + Vector((0, 0, 0.03)), pa, math.radians(-8.0) + tilt * 0.4, 0.16, 0.068, m_red)


def _add_wind_flag(
    col: bpy.types.Collection,
    pos: Vector,
    yaw: float,
    stripe_mats: list[bpy.types.Material],
    mat_brass: bpy.types.Material,
    name: str,
    pole_h: float = 2.95,
    phase: float = 0.0,
    fw: float = 0.56,
    fh: float = 1.62,
) -> None:
    """Tall upright ceremonial flag on a slender pole with finial and soft vertical gravity folds (non-mirrored, double-sided)."""
    bm = bmesh.new()
    # Tall upright white/brass flagpole rising cleanly above the flag with spear finial.
    _lathe_bm(bm, [
        (0.036, 0.0), (0.024, 0.15), (0.020, pole_h),
        (0.048, pole_h + 0.07), (0.018, pole_h + 0.14), (0.005, pole_h + 0.24),
    ], sides=10, mat_idx=0, cap_top=True, cap_bottom=True)
    # Vertically hanging upright draped flag beside the pole with 3 soft natural cloth folds (no flat patch ribbon.)
    nx, nz = 12, 10
    z_top = pole_h - 0.10
    grid = []
    for iz in range(nz + 1):
        v = iz / nz
        # Natural vertical gravity flare: tucked tighter near pole top, gently fuller & fluttering lower down
        w_row = fw * (0.72 + 0.34 * (v ** 0.65))
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            x = 0.032 + u * w_row
            # Soft 3-pleat vertical drapery folds + gentle Miami breeze ripple
            fold = (
                0.055 * math.sin(u * 3.0 * math.pi + phase) * (0.25 + 0.75 * v)
                + 0.024 * math.cos(u * 5.0 * math.pi - v * 2.2 + phase) * u
            )
            z = z_top - v * fh - 0.12 * (u ** 1.2) * (0.25 + 0.75 * v)
            row.append(bm.verts.new((x, fold, z)))
        grid.append(row)
    for iz in range(nz):
        band = min(len(stripe_mats) - 1, int((iz / nz) * len(stripe_mats)))
        for ix in range(nx):
            f = bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
            f.material_index = 1 + band
            f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_brass)
    for m in stripe_mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = pos
    obj.rotation_euler = (0, 0, yaw)
    # 4mm Solidify gives both front and back clean outward normals (no mirrored/black patches in Cycles GI bake or Three.js.)
    sol = obj.modifiers.new("SolidifyFlag", type="SOLIDIFY")
    sol.thickness = 0.005
    sol.offset = 0.0
    _link(obj, col)
