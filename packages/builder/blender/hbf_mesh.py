"""Shared mesh accumulator, Stadtbahn curve coordinate helpers, and street/hall station fixtures for Berlin Hbf."""
import math
import bmesh
import bpy
from mathutils import Matrix, Vector

EW_LEN = 321.0
STADTBAHN_Z = 10.0
PLAT_Z = 10.76
PLAT_SBAHN_Z = 10.96
VAULT_EAVE_Z = 15.2
VAULT_CROWN_Z = 27.6


# Both glass portals follow the streets, not the hall axis: t = base + slope * s on the city map.
PORTAL_SLOPE = 0.42
PORTAL_BASE = {-1.0: -85.1, 1.0: 71.1}
# Inner column rows of the two office bridges beside the hall.
HALL_WEST, HALL_EAST = -17.4, 21.1
# Glass of the two office towers towards the hall, behind those columns.
TOWER_FACE = {-1.0: -19.6, 1.0: 22.7}


def portal_t(end: float, s: float) -> float: return PORTAL_BASE[end] + PORTAL_SLOPE * s
def curve_t(s: float) -> float: return -7.15 + 0.225 * s + 0.00081 * s * s
def curve_dt(s: float) -> float: return 0.225 + 0.00162 * s
def vault_half_w(s: float) -> float: return 36.8 - 1.6 * (s / (EW_LEN * 0.5)) ** 2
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

    def prism(self, mat_key: str, ring: list[tuple[float, float]], z0: float, z1: float, open_top: bool = False) -> None:
        """Upright solid over a convex (s, t) outline, wound so that every face looks outward."""
        area = sum(a[0] * c[1] - c[0] * a[1] for a, c in zip(ring, ring[1:] + ring[:1]))
        pts = ring if area < 0.0 else ring[::-1]  # Counter-clockwise in Blender, where y = -t
        lo, hi = [to_blender(s, t, z0) for s, t in pts], [to_blender(s, t, z1) for s, t in pts]
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            self.quad(mat_key, [lo[i], lo[j], hi[j], hi[i]])
        self.quad(mat_key, lo[::-1])
        if not open_top:
            self.quad(mat_key, hi)

    def tube(self, mat_key: str, p0: Vector, p1: Vector, radius: float, segs: int = 6, caps: bool = True) -> None:
        d = p1 - p0
        length = d.length
        if length < 1e-4:
            return
        bm = self.bm(mat_key)
        quat = Vector((0, 0, 1)).rotation_difference(d.normalized())
        mat = Matrix.Translation((p0 + p1) * 0.5) @ quat.to_matrix().to_4x4()
        res = bmesh.ops.create_cone(
            bm, cap_ends=caps and segs > 5, cap_tris=False, segments=segs,  # Thin rods end inside a joint
            radius1=radius, radius2=radius, depth=length, matrix=mat,
        )
        for v in res["verts"]:
            for f in v.link_faces:
                if len(f.verts) == 4:
                    f.smooth = True

    def cylinder(self, mat_key: str, center: Vector, radius1: float, radius2: float, height: float, segs: int = 16, pictures: int = 0) -> None:
        """`pictures` whole pictures stand side by side around the side; `segs` must be a multiple of it."""
        bm = self.bm(mat_key)
        res = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=radius1, radius2=radius2, depth=height, matrix=Matrix.Translation(center),
        )
        for v in res["verts"]:
            for f in v.link_faces:
                if len(f.verts) == 4:
                    f.smooth = True
        if not pictures:
            return
        uv_layer, each = bm.loops.layers.uv.verify(), segs // pictures
        for f in {f for v in res["verts"] for f in v.link_faces}:
            mid = f.calc_center_median() - center
            k = int((math.atan2(mid.y, mid.x) / math.tau % 1.0) * segs + 1e-3) % segs  # Which side face, counted around
            for l in f.loops:
                at = l.vert.co - center
                turn = int(mid.x * at.y > mid.y * at.x)  # 0 or 1: the start or the end of the face
                l[uv_layer].uv = ((k % each + turn) / each, 1.0 if at.z > 0.0 else 0.0) if len(f.verts) == 4 else (0.5, 0.02)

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


def platform_sign(b: MeshBucket, mat: str, corners: list[Vector], swap: bool) -> None:
    """Sign face from its lower left corner on; `swap` puts the right number of the picture on the left side."""
    p0, p1, p2, p3 = corners
    edge = 0.26  # Share of the width that holds one number
    for x0, x1, u0 in ((0.0, edge, 1.0 - edge if swap else 0.0), (edge, 1.0 - edge, edge), (1.0 - edge, 1.0, 0.0 if swap else 1.0 - edge)):
        b.quad(mat, [p0.lerp(p1, x0), p0.lerp(p1, x1), p3.lerp(p2, x1), p3.lerp(p2, x0)], (u0, 0.0, u0 + x1 - x0, 1.0))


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
