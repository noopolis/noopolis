"""Upper Stadtbahn hall (+10 m, Gleise 11-16): curved 321 m steel-and-glass barrel vault, platforms, tracks and fittings."""
import math
import bmesh
import bpy
from mathutils import Matrix, Vector
from hbf_trains import import_train_consist

EW_LEN = 321.0
STADTBAHN_Z = 10.0
PLAT_Z = 10.76
PLAT_SBAHN_Z = 10.96
VAULT_EAVE_Z = 12.6
VAULT_CROWN_Z = 26.8


def curve_t(s: float) -> float: return -7.15 + 0.225 * s + 0.00081 * s * s
def curve_dt(s: float) -> float: return 0.225 + 0.00162 * s
def vault_half_w(s: float) -> float: return 35.0 - 5.2 * (s / (EW_LEN * 0.5)) ** 2
def to_blender(s: float, t: float, z: float) -> Vector: return Vector((s, -t, z))


def curve_frame(s: float):
    tc = curve_t(s)
    dt = curve_dt(s)
    inv = 1.0 / math.hypot(1.0, dt)
    along = (inv, dt * inv)
    across = (-along[1], along[0])
    yaw_b = math.atan2(-along[1], along[0])
    return tc, along, across, yaw_b


def vault_pt(s: float, q: float, z_off: float = 0.0) -> Vector:
    tc, _, across, _ = curve_frame(s)
    hw = vault_half_w(s)
    ps = s + across[0] * (q * hw)
    pt = tc + across[1] * (q * hw)
    z = VAULT_EAVE_Z + (VAULT_CROWN_Z - VAULT_EAVE_Z) * math.sqrt(max(0.0, 1.0 - q * q)) + z_off
    return to_blender(ps, pt, z)


class MeshBucket:
    """Accumulates beveled/real-profile geometry per material with world-scale UVs and smooth cylinders."""

    def __init__(self, col: bpy.types.Collection, mats: dict[str, bpy.types.Material]):
        self.col = col
        self.mats = mats
        self.bms: dict[str, bmesh.types.BMesh] = {}

    def bm(self, mat_key: str) -> bmesh.types.BMesh:
        bm = self.bms.get(mat_key)
        if bm is None:
            bm = bmesh.new()
            self.bms[mat_key] = bm
        return bm

    def box(self, mat_key: str, center: Vector, size: tuple[float, float, float], yaw: float = 0.0, pitch: float = 0.0, bevel: float = 0.0) -> None:
        bm = self.bm(mat_key)
        rot = Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(pitch, 4, "Y")
        mat = Matrix.Translation(center) @ rot @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
        if bevel > 0.0:
            edges = list({e for v in res["verts"] for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)

    def quad(self, mat_key: str, pts: list[Vector], uv_rect: tuple[float, float, float, float] | None = None) -> None:
        bm = self.bm(mat_key)
        vs = [bm.verts.new(p) for p in pts]
        try:
            f = bm.faces.new(vs)
            if uv_rect is not None:
                uv_layer = bm.loops.layers.uv.verify()
                u0, v0, u1, v1 = uv_rect
                for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    loop[uv_layer].uv = uv
        except ValueError:
            pass

    def tube(self, mat_key: str, p0: Vector, p1: Vector, radius: float, segs: int = 6) -> None:
        d = p1 - p0
        length = d.length
        if length < 1e-4:
            return
        bm = self.bm(mat_key)
        quat = Vector((0, 0, 1)).rotation_difference(d.normalized())
        mat = Matrix.Translation((p0 + p1) * 0.5) @ quat.to_matrix().to_4x4()
        res = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=radius, radius2=radius, depth=length, matrix=mat,
        )
        for v in res["verts"]:
            for f in v.link_faces:
                if len(f.verts) == 4:
                    f.smooth = True

    def cylinder(self, mat_key: str, center: Vector, radius1: float, radius2: float, height: float, segs: int = 16) -> None:
        bm = self.bm(mat_key)
        res = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=radius1, radius2=radius2, depth=height, matrix=Matrix.Translation(center),
        )
        for v in res["verts"]:
            for f in v.link_faces:
                if len(f.verts) == 4:
                    f.smooth = True

    def finalize(self, prefix: str, uv_tile_m: float = 2.4) -> list[bpy.types.Object]:
        objs = []
        for key, bm in self.bms.items():
            if not bm.faces:
                bm.free()
                continue
            uv_layer = bm.loops.layers.uv.verify()
            for f in bm.faces:
                if any(l[uv_layer].uv.length_squared > 1e-8 for l in f.loops):
                    continue
                n = f.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for l in f.loops:
                    co = l.vert.co
                    if az >= ax and az >= ay:
                        l[uv_layer].uv = (co.x / uv_tile_m, co.y / uv_tile_m)
                    elif ax >= ay:
                        l[uv_layer].uv = (co.y / uv_tile_m, co.z / uv_tile_m)
                    else:
                        l[uv_layer].uv = (co.x / uv_tile_m, co.z / uv_tile_m)
            mesh = bpy.data.meshes.new(f"{prefix}_{key}")
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(self.mats[key])
            obj = bpy.data.objects.new(f"{prefix}_{key}", mesh)
            self.col.objects.link(obj)
            objs.append(obj)
        return objs


def add_citylight_vitrine(b: MeshBucket, center: Vector, yaw: float, poster_mat: str) -> None:
    """Backlit Berlin Citylight advertising vitrine (1.35 m x 2.25 m, dark anodized steel frame + glass + poster)."""
    b.box("steel_dark", center + Vector((0, 0, 1.18)), (0.20, 1.38, 2.22), yaw=yaw, bevel=0.025)
    b.box("steel_dark", center + Vector((0, 0, 0.06)), (0.28, 1.10, 0.12), yaw=yaw)
    c_y, s_y = math.cos(yaw), math.sin(yaw)
    n_dir, t_dir = Vector((c_y, s_y, 0.0)), Vector((-s_y, c_y, 0.0))
    hw, z0, z1 = 0.60, 0.32, 2.12
    for sgn in (-1.0, 1.0):
        fc = center + n_dir * (sgn * 0.106)
        q = ([fc - t_dir * hw + Vector((0, 0, z0)), fc + t_dir * hw + Vector((0, 0, z0)),
              fc + t_dir * hw + Vector((0, 0, z1)), fc - t_dir * hw + Vector((0, 0, z1))] if sgn > 0 else
             [fc + t_dir * hw + Vector((0, 0, z0)), fc - t_dir * hw + Vector((0, 0, z0)),
              fc - t_dir * hw + Vector((0, 0, z1)), fc + t_dir * hw + Vector((0, 0, z1))])
        b.quad(poster_mat, q, (0.0, 0.0, 1.0, 1.0))


def add_ticket_machine(b: MeshBucket, center: Vector, yaw: float) -> None:
    """Red-and-silver Berlin station ticket kiosk with recessed glowing screen."""
    b.box("steel_dark", center + Vector((0, 0, 0.96)), (0.58, 0.92, 1.92), yaw=yaw, bevel=0.03)
    b.box("red_accent", center + Vector((0, 0, 1.66)), (0.61, 0.94, 0.44), yaw=yaw, bevel=0.02)
    b.box("led_white", center + Vector((0, 0, 1.18)), (0.60, 0.46, 0.34), yaw=yaw)


def _build_curved_barrel_vault(b: MeshBucket, phone: bool) -> None:
    """321 m curved tubular-steel & greenish-clear float-glass grid-shell barrel vault with bolted flange joints."""
    half_len = EW_LEN * 0.5
    arch_count = 16 if phone else 28
    arch_steps = 14 if phone else 28
    tube_segs = 5 if phone else 6

    for k in range(arch_count + 1):
        s = -half_len + EW_LEN * k / arch_count
        is_primary = (k % 2 == 0)
        is_portal = abs(abs(s) - 20.5) < 6.0 or abs(abs(s) - 39.5) < 6.0
        r_chord = 0.26 if is_portal else (0.17 if is_primary else 0.055)
        mat_arch = "steel_dark" if (is_portal or not is_primary) else "steel_structural"
        prev_hi = prev_lo = None
        for i in range(arch_steps + 1):
            q = -1.0 + 2.0 * i / arch_steps
            p_hi = vault_pt(s, q, 0.14)
            drop = 1.35 * (1.0 - q * q)
            p_lo = vault_pt(s, q, -drop)
            if prev_hi is not None:
                b.tube(mat_arch, prev_hi, p_hi, r_chord, tube_segs)
                if is_primary and not phone and abs(q) < 0.96:
                    b.tube("steel_dark", prev_lo, p_lo, 0.042, 4)
            if is_primary and not phone and i % 3 == 0 and 0 < i < arch_steps:
                b.tube("steel_structural", p_lo, p_hi, 0.036, 4)
                # Bolted steel splice collar at primary arch nodes
                b.box("steel_dark", p_hi, (0.44, 0.44, 0.16), bevel=0.02)
            prev_hi, prev_lo = p_hi, p_lo

    for s_portal in (-20.5, 20.5):
        for i in range(arch_steps):
            q0, q1 = -1.0 + 2.0 * i / arch_steps, -1.0 + 2.0 * (i + 1) / arch_steps
            b.tube("steel_dark", vault_pt(s_portal, q0, -0.32), vault_pt(s_portal, q1, -0.32), 0.40, 6)

    purlin_qs = [round(-1.0 + 2.0 * i / (10 if phone else 20), 4) for i in range((10 if phone else 20) + 1)]
    seg_count = 16 if phone else 28
    for q in purlin_qs:
        is_eave = abs(q) > 0.97
        r_p = 0.26 if is_eave else 0.052
        mat_p = "steel_structural" if is_eave else "steel_dark"
        for j in range(seg_count):
            s0 = -half_len + EW_LEN * j / seg_count
            s1 = -half_len + EW_LEN * (j + 1) / seg_count
            b.tube(mat_p, vault_pt(s0, q, 0.06), vault_pt(s1, q, 0.06), r_p, 5 if is_eave else 4)

    for side in (-1.0, 1.0):
        for k in range(0, arch_count + 1, 2):
            s = -half_len + EW_LEN * k / arch_count
            p_top = vault_pt(s, side, 0.06)
            p_bot = Vector((p_top.x, p_top.y, STADTBAHN_Z - 0.1))
            b.tube("steel_structural", p_bot, p_top, 0.22, 6)

    g_segs, g_steps = (14 if phone else 24), (12 if phone else 20)
    for j in range(g_segs):
        s0, s1 = -half_len + EW_LEN * j / g_segs, -half_len + EW_LEN * (j + 1) / g_segs
        for i in range(g_steps):
            q0, q1 = -1.0 + 2.0 * i / g_steps, -1.0 + 2.0 * (i + 1) / g_steps
            b.quad("glass_vault", [vault_pt(s0, q0, 0.18), vault_pt(s1, q0, 0.18), vault_pt(s1, q1, 0.18), vault_pt(s0, q1, 0.18)])

    for q in (-0.45, 0.0, 0.45):
        for j in range(0, seg_count, 2):
            s0 = -half_len + EW_LEN * (j + 0.15) / seg_count
            s1 = -half_len + EW_LEN * (j + 0.85) / seg_count
            b.tube("led_white", vault_pt(s0, q, -0.45), vault_pt(s1, q, -0.45), 0.06, 4)


def _build_curved_platforms_and_tracks(b: MeshBucket, phone: bool) -> None:
    half_deck = EW_LEN * 0.5 + 36.0
    segs = 20 if phone else 36
    track_offs = [-32.15, -13.95, -10.35, 13.85, 16.95, 32.15]
    plat_bands = [
        ("sbahn", -30.5, -15.7, PLAT_SBAHN_Z),
        ("main_mid", -13.6, -10.4, PLAT_Z),
        ("main_south", 18.2, 30.2, PLAT_Z),
    ]

    def pt_at(s: float, off: float, z: float) -> Vector:
        tc, _, across, _ = curve_frame(s)
        return to_blender(s + across[0] * off, tc + across[1] * off, z)

    # Real Berlin Hbf viaduct has a wide central daylight atrium slot between the south bridge (off>=13 -> t>=5.8)
    # and the mid/north bridges (off<=-10.2 -> t<=-17.3) so bright multi-storey daylight fills the hall background!
    bridge_spans = [(-34.6, -15.2), (-14.2, -10.2), (13.0, 34.6)]
    for j in range(segs):
        s0, s1 = -half_deck + (half_deck * 2) * j / segs, -half_deck + (half_deck * 2) * (j + 1) / segs
        s_mid = 0.5 * (s0 + s1)
        bed_mat = "slab_track" if abs(s_mid) < 88.0 else "ballast"
        for off_a, off_b in bridge_spans:
            b.quad(bed_mat, [pt_at(s0, off_a, STADTBAHN_Z - 0.08), pt_at(s1, off_a, STADTBAHN_Z - 0.08),
                             pt_at(s1, off_b, STADTBAHN_Z - 0.08), pt_at(s0, off_b, STADTBAHN_Z - 0.08)])
            b.quad("ceiling_slat", [pt_at(s0, off_b, STADTBAHN_Z - 0.78), pt_at(s1, off_b, STADTBAHN_Z - 0.78),
                                    pt_at(s1, off_a, STADTBAHN_Z - 0.78), pt_at(s0, off_a, STADTBAHN_Z - 0.78)])
            for side_off, flip in [(off_a, False), (off_b, True)]:
                qpts = [pt_at(s0, side_off, STADTBAHN_Z - 0.78), pt_at(s1, side_off, STADTBAHN_Z - 0.78),
                        pt_at(s1, side_off, STADTBAHN_Z + 0.15), pt_at(s0, side_off, STADTBAHN_Z + 0.15)]
                b.quad("concrete_smooth", qpts[::-1] if flip else qpts)
                if abs(s_mid) < 42.0:
                    for hz in (0.35, 0.62, 0.88, 1.12):
                        b.tube("stainless", pt_at(s0, side_off, STADTBAHN_Z + hz), pt_at(s1, side_off, STADTBAHN_Z + hz), 0.025, 4)

    plat_len = 280.0
    p_segs = 18 if phone else 32
    posters = ["poster_1", "poster_2", "poster_3"]
    for p_idx, (kind, oa, ob, pz) in enumerate(plat_bands):
        mid_o = 0.5 * (oa + ob)
        for j in range(p_segs):
            s0, s1 = -plat_len * 0.5 + plat_len * j / p_segs, -plat_len * 0.5 + plat_len * (j + 1) / p_segs
            strips = [
                (oa, oa + 0.45, "concrete_smooth"),
                (oa + 0.45, oa + 0.85, "granite_light"),
                (oa + 0.85, oa + 1.22, "tactile_white"),
                (oa + 1.22, oa + 1.38, "safety_dark"),
                (oa + 1.38, mid_o - 2.6, "granite_light"),
                (mid_o - 2.6, mid_o + 2.6, "granite_dark"),
                (mid_o + 2.6, ob - 1.38, "granite_light"),
                (ob - 1.38, ob - 1.22, "safety_dark"),
                (ob - 1.22, ob - 0.85, "tactile_white"),
                (ob - 0.85, ob - 0.45, "granite_light"),
                (ob - 0.45, ob, "concrete_smooth"),
            ]
            for sa, sb, mat_k in strips:
                b.quad(mat_k, [pt_at(s0, sa, pz), pt_at(s1, sa, pz), pt_at(s1, sb, pz), pt_at(s0, sb, pz)])
            for edge_o, flip in [(oa, False), (ob, True)]:
                qpts = [pt_at(s0, edge_o, STADTBAHN_Z - 0.08), pt_at(s1, edge_o, STADTBAHN_Z - 0.08),
                        pt_at(s1, edge_o, pz), pt_at(s0, edge_o, pz)]
                b.quad("concrete_smooth", qpts[::-1] if flip else qpts)

        sign_mat = "sign_sbahn" if kind == "sbahn" else "sign_main"
        for idx_s, s_pos in enumerate((-78.0, -34.0, 0.0, 34.0, 78.0)):
            _, _, _, yaw_b = curve_frame(s_pos)
            sc = pt_at(s_pos, mid_o, pz + 3.55)
            for dr in (-1.35, 1.35):
                p_rod = pt_at(s_pos, mid_o + dr, pz + 3.85)
                b.tube("steel_dark", p_rod, Vector((p_rod.x, p_rod.y, pz + 7.4)), 0.032, 4)
            b.box("db_blue", sc, (0.24, 3.4, 0.82), yaw=yaw_b, bevel=0.02)
            c_y, s_y = math.cos(yaw_b), math.sin(yaw_b)
            n_dir, t_dir = Vector((c_y, s_y, 0.0)), Vector((-s_y, c_y, 0.0))
            for sgn in (-1.0, 1.0):
                face_c = sc + n_dir * (sgn * 0.13)
                hw_s, hh_s = 1.65, 0.38
                q = ([face_c - t_dir * hw_s - Vector((0, 0, hh_s)), face_c + t_dir * hw_s - Vector((0, 0, hh_s)),
                      face_c + t_dir * hw_s + Vector((0, 0, hh_s)), face_c - t_dir * hw_s + Vector((0, 0, hh_s))] if sgn > 0 else
                     [face_c + t_dir * hw_s - Vector((0, 0, hh_s)), face_c - t_dir * hw_s - Vector((0, 0, hh_s)),
                      face_c - t_dir * hw_s + Vector((0, 0, hh_s)), face_c + t_dir * hw_s + Vector((0, 0, hh_s))])
                b.quad(sign_mat, q, (0.0, 0.0, 1.0, 1.0))

            # Round white station clock beside every platform sign
            clk_c = pt_at(s_pos + 1.2, mid_o + 2.65, pz + 3.55)
            b.tube("steel_dark", clk_c + Vector((0, 0, 0.43)), clk_c + Vector((0, 0, 3.8)), 0.028, 4)
            b.box("steel_dark", clk_c, (0.16, 0.88, 0.88), yaw=yaw_b, bevel=0.04)
            for sgn in (-1.0, 1.0):
                fc, r = clk_c + n_dir * (sgn * 0.088), 0.41
                q = ([fc - t_dir * r - Vector((0, 0, r)), fc + t_dir * r - Vector((0, 0, r)),
                      fc + t_dir * r + Vector((0, 0, r)), fc - t_dir * r + Vector((0, 0, r))] if sgn > 0 else
                     [fc + t_dir * r - Vector((0, 0, r)), fc - t_dir * r - Vector((0, 0, r)),
                      fc - t_dir * r + Vector((0, 0, r)), fc + t_dir * r + Vector((0, 0, r))])
                b.quad("clock_face", q, (0.0, 0.0, 1.0, 1.0))

            # Hanging blue sector cube (C / E) on opposite side of platform sign
            sec_c = pt_at(s_pos - 1.2, mid_o - 2.65, pz + 3.45)
            b.tube("steel_dark", sec_c + Vector((0, 0, 0.25)), sec_c + Vector((0, 0, 3.8)), 0.025, 4)
            b.box("db_blue", sec_c, (0.50, 0.50, 0.50), yaw=yaw_b, bevel=0.02)
            sec_mat = "sector_c" if idx_s % 2 == 0 else "sector_e"
            for sgn in (-1.0, 1.0):
                fc, r = sec_c + n_dir * (sgn * 0.26), 0.23
                q = ([fc - t_dir * r - Vector((0, 0, r)), fc + t_dir * r - Vector((0, 0, r)),
                      fc + t_dir * r + Vector((0, 0, r)), fc - t_dir * r + Vector((0, 0, r))] if sgn > 0 else
                     [fc + t_dir * r - Vector((0, 0, r)), fc - t_dir * r - Vector((0, 0, r)),
                      fc - t_dir * r + Vector((0, 0, r)), fc + t_dir * r + Vector((0, 0, r))])
                b.quad(sec_mat, q, (0.0, 0.0, 1.0, 1.0))

        # Stair/escalator enclosures WITH descending escalator steps inside + rich Berlin platform street furniture!
        for k_e, s_pos in enumerate((-56.0, -14.0, 22.0, 62.0)):
            _, _, _, yaw_b = curve_frame(s_pos)
            # Dark stairwell opening + real stepped metallic escalator descent + moving black handrails inside
            b.box("tunnel_dark", pt_at(s_pos, mid_o, pz + 0.015), (8.2, 2.9, 0.03), yaw=yaw_b)
            b.box("aluminum_fascia", pt_at(s_pos, mid_o, pz + 0.08), (8.6, 3.3, 0.16), yaw=yaw_b, bevel=0.02)
            # Descending ribbed escalator ramp + internal black rubber handrails inside the enclosure!
            b.box("steel_dark", pt_at(s_pos + 1.2, mid_o, pz + 0.03), (5.2, 2.1, 0.06), yaw=yaw_b)
            for step_i in range(7):
                sx = s_pos - 1.0 + step_i * 0.72
                b.box("aluminum_fascia", pt_at(sx, mid_o, pz + 0.055), (0.36, 2.0, 0.04), yaw=yaw_b)
            for hr_v in (-1.05, 0.0, 1.05):
                b.box("rubber_black", pt_at(s_pos + 1.1, mid_o + hr_v, pz + 0.88), (5.6, 0.09, 0.07), yaw=yaw_b, bevel=0.02)
                b.box("aluminum_fascia", pt_at(s_pos + 1.1, mid_o + hr_v, pz + 0.44), (5.4, 0.12, 0.80), yaw=yaw_b)

            for side_v in (-1.56, 1.56):
                p_a, p_b = pt_at(s_pos - 4.2, mid_o + side_v, pz + 0.16), pt_at(s_pos + 4.2, mid_o + side_v, pz + 0.16)
                b.quad("glass_clear", [p_a, p_b, p_b + Vector((0, 0, 0.92)), p_a + Vector((0, 0, 0.92))])
                b.tube("stainless", p_a + Vector((0, 0, 0.94)), p_b + Vector((0, 0, 0.94)), 0.032, 6)
                for dp in (-4.2, -1.4, 1.4, 4.2):
                    pp = pt_at(s_pos + dp, mid_o + side_v, pz + 0.16)
                    b.tube("steel_dark", pp, pp + Vector((0, 0, 0.94)), 0.024, 4)
            p_end_l, p_end_r = pt_at(s_pos - 4.2, mid_o - 1.56, pz + 0.16), pt_at(s_pos - 4.2, mid_o + 1.56, pz + 0.16)
            b.quad("glass_clear", [p_end_l, p_end_r, p_end_r + Vector((0, 0, 0.92)), p_end_l + Vector((0, 0, 0.92))])
            b.tube("stainless", p_end_l + Vector((0, 0, 0.94)), p_end_r + Vector((0, 0, 0.94)), 0.032, 6)

            # Benches, hooded bins, Citylight ad vitrines, ticket kiosks & glass windbreaks (fills the platform naturally!)
            bench_c = pt_at(s_pos + 6.8, mid_o, pz)
            b.box("steel_dark", bench_c + Vector((0, 0, 0.22)), (2.5, 0.56, 0.08), yaw=yaw_b, bevel=0.02)
            b.box("wood_bench", bench_c + Vector((0, 0, 0.45)), (2.5, 0.54, 0.06), yaw=yaw_b, bevel=0.02)
            b.box("steel_structural", bench_c + Vector((0, 0, 0.72)), (2.5, 0.06, 0.36), yaw=yaw_b, bevel=0.015)
            b.cylinder("stainless", pt_at(s_pos + 9.0, mid_o, pz + 0.52), 0.24, 0.24, 1.04, 12)
            add_citylight_vitrine(b, pt_at(s_pos + 11.4, mid_o + 0.4, pz), yaw_b, posters[(k_e + p_idx) % 3])
            if not phone:
                add_ticket_machine(b, pt_at(s_pos + 16.5, mid_o - 0.5, pz), yaw_b)
                bench2 = pt_at(s_pos - 10.2, mid_o + 0.6, pz)
                b.box("steel_dark", bench2 + Vector((0, 0, 0.22)), (2.5, 0.56, 0.08), yaw=yaw_b, bevel=0.02)
                b.box("wood_bench", bench2 + Vector((0, 0, 0.45)), (2.5, 0.54, 0.06), yaw=yaw_b, bevel=0.02)
                b.cylinder("stainless", pt_at(s_pos - 12.2, mid_o + 0.6, pz + 0.52), 0.24, 0.24, 1.04, 10)
                p_w0, p_w1 = pt_at(s_pos + 14.5, mid_o - 1.6, pz + 0.1), pt_at(s_pos + 14.5, mid_o + 1.6, pz + 0.1)
                b.quad("glass_clear", [p_w0, p_w1, p_w1 + Vector((0, 0, 2.3)), p_w0 + Vector((0, 0, 2.3))])
                b.tube("steel_dark", p_w0 + Vector((0, 0, 2.32)), p_w1 + Vector((0, 0, 2.32)), 0.04, 4)

    # 3. Six real 1,435 mm tracks + 750 V yellow third rail + mainline catenary
    half_gauge = 0.7175
    rail_segs = 18 if phone else 34
    for idx, t_off in enumerate(track_offs):
        is_sbahn_track = idx in (0, 1)
        for j in range(rail_segs):
            s0, s1 = -half_deck + (half_deck * 2) * j / rail_segs, -half_deck + (half_deck * 2) * (j + 1) / rail_segs
            for r_side in (-half_gauge, half_gauge):
                b.tube("steel_rail", pt_at(s0, t_off + r_side, STADTBAHN_Z + 0.03), pt_at(s1, t_off + r_side, STADTBAHN_Z + 0.03), 0.042, 4)
            if is_sbahn_track:
                tr_side = 1.18 if idx == 0 else -1.18
                b.tube("third_rail", pt_at(s0, t_off + tr_side, STADTBAHN_Z + 0.24), pt_at(s1, t_off + tr_side, STADTBAHN_Z + 0.24), 0.065, 4)
        if not is_sbahn_track and not phone:
            for j in range(0, rail_segs, 2):
                s0, s1 = -half_deck + (half_deck * 2) * j / rail_segs, -half_deck + (half_deck * 2) * min(rail_segs, j + 2) / rail_segs
                b.tube("steel_dark", pt_at(s0, t_off, STADTBAHN_Z + 5.5), pt_at(s1, t_off, STADTBAHN_Z + 5.5), 0.024, 4)


def build_upper_stadtbahn(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    bucket = MeshBucket(col, mats)
    _build_curved_barrel_vault(bucket, phone)
    _build_curved_platforms_and_tracks(bucket, phone)

    # View 1 hero framing beneath the north S-Bahn viaduct (t ~ -42..-52, z = 4.65..9.5):
    # bright concrete viaduct soffit, hanging 11-16 [S] Ausgang sign, clear glass gallery balustrade & Bäckerei/Blumen!
    b = bucket
    b.box("concrete_smooth", to_blender(10.0, -39.5, 8.95), (42.0, 2.6, 1.75))
    b.box("steel_structural", to_blender(20.5, -38.5, 11.2), (1.2, 1.2, 6.2))
    # Hanging dark-blue 11-16 [S] Ausgang -> sign directly below viaduct (matches upper-tracks-03_01m35s5.jpg!)
    sx, sy, sz = 11.2, -43.5, 7.15
    b.box("db_blue", to_blender(sx, sy, sz), (3.8, 0.22, 0.88), bevel=0.02)
    for dr in (-1.3, 1.3):
        b.tube("steel_dark", to_blender(sx + dr, sy, sz + 0.44), to_blender(sx + dr, sy, 8.8), 0.03, 4)
    for sgn in (-1.0, 1.0):
        ty = sy + sgn * 0.12
        q = ([to_blender(sx + 1.85, ty, sz - 0.41), to_blender(sx - 1.85, ty, sz - 0.41),
              to_blender(sx - 1.85, ty, sz + 0.41), to_blender(sx + 1.85, ty, sz + 0.41)] if sgn < 0 else
             [to_blender(sx - 1.85, ty, sz - 0.41), to_blender(sx + 1.85, ty, sz - 0.41),
              to_blender(sx + 1.85, ty, sz + 0.41), to_blender(sx - 1.85, ty, sz + 0.41)])
        b.quad("sign_upper_dir", q, (0.0, 0.0, 1.0, 1.0))
    # Foreground 1. OG north gallery walkway, clear glass balustrade & warm Bäckerei / Blumen shops beneath the Buegelbau!
    b.box("granite_light", to_blender(10.0, -49.5, 4.50), (36.0, 12.0, 0.30))
    b.box("aluminum_fascia", to_blender(10.0, -43.5, 4.30), (36.0, 0.32, 0.72))
    b.quad("glass_clear", [to_blender(-6.0, -46.2, 4.70), to_blender(24.0, -46.2, 4.70),
                           to_blender(24.0, -46.2, 5.78), to_blender(-6.0, -46.2, 5.78)])
    b.tube("stainless", to_blender(-6.0, -46.2, 5.80), to_blender(24.0, -46.2, 5.80), 0.032, 6)
    # Warm bakery & flower shop fascia visible right below the viaduct on the right of View 1
    b.box("warm_shop", to_blender(15.5, -40.5, 6.2), (10.5, 0.24, 3.0))
    b.quad("shop_bakery", [to_blender(15.5, -42.2, 6.1), to_blender(10.5, -42.2, 6.1),
                           to_blender(10.5, -42.2, 7.0), to_blender(15.5, -42.2, 7.0)], (0.0, 0.0, 1.0, 1.0))
    b.quad("shop_flowers", [to_blender(24.5, -42.2, 6.4), to_blender(19.0, -42.2, 6.4),
                            to_blender(19.0, -42.2, 7.3), to_blender(24.5, -42.2, 7.3)], (0.0, 0.0, 1.0, 1.0))
    b.box("plant_green", to_blender(21.5, -43.2, 5.35), (3.4, 1.1, 1.2), bevel=0.14)

    objs = bucket.finalize("Upper", uv_tile_m=2.4)

    # Import our REAL finished 4-car S-Bahn BR 481 onto elevated north Gleis 16 (hero train in View 1!)
    sbahn_glb = "sbahn-br481-far.glb" if phone else "sbahn-br481-near.glb"
    placements = []
    for idx, kind in enumerate(["cab", "middle", "middle", "cab"]):
        s_car = -16.0 + idx * 18.6
        tc, _, across, yaw_b = curve_frame(s_car)
        pos = to_blender(s_car + across[0] * (-32.15), tc + across[1] * (-32.15), STADTBAHN_Z)
        placements.append((kind, pos, yaw_b + (math.pi if idx == 0 else 0.0)))
    objs.extend(import_train_consist(sbahn_glb, col, placements))
    return objs
