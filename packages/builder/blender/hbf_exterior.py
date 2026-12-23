"""Exterior shell: Buegelbauten exoskeleton office bridges, transparent cable-stayed portals, lattice canopies and tower."""
import math
import bpy
from mathutils import Euler, Vector
from hbf_mesh import PORTAL_SLOPE, portal_t, vault_pt
from hbf_portal import HALL_MID, LEGS, build_north_front
from hbf_south import LEG_NORTH, build_south_front
from hbf_upper import MeshBucket, to_blender

NS_LEN = 160.0
NS_HALF_W = 20.0
NS_EAVE_Z = 21.0
NS_CROWN_Z = 27.6
CANOPY_OUT = 15.5

BUEGEL_OFFSET = 29.5
BUEGEL_THICK = 19.0
BUEGEL_BRIDGE_Z = 28.0
HBF_TOP_Z = 46.0


def _ns_vault_pt(t: float, q: float, z_off: float = 0.0) -> Vector:
    n = max(0.0, min(1.0, 0.5 - t / 72.0))  # The north half stands on its own, narrower column rows
    z_eave = NS_EAVE_Z + 0.9 * n + 1.3 * (1.0 - n)
    s = HALL_MID + q * (NS_HALF_W - 0.75 * n + 0.85 * (1.0 - n))
    z = z_eave + (NS_CROWN_Z - z_eave) * math.sqrt(max(0.0, 1.0 - q * q)) + z_off
    return to_blender(s, t, z)


def _north_end(q: float) -> float:
    return portal_t(-1.0, HALL_MID + q * (NS_HALF_W - 0.75))


def _south_end(q: float) -> float:
    return portal_t(1.0, HALL_MID + q * (NS_HALF_W + 0.85))


def _build_ns_vault_and_portals(b: MeshBucket, phone: bool) -> None:
    t_from, t_to = -NS_LEN * 0.5 - CANOPY_OUT, NS_LEN * 0.5
    rib_n = 14 if phone else 28
    steps = 14 if phone else 26

    for k in range(rib_n + 1):
        t = t_from + (t_to - t_from) * k / rib_n
        is_primary = (k % 2 == 0)
        r = 0.22 if is_primary else 0.085
        mat = "steel_structural" if is_primary else "steel_dark"
        for i in range(steps):
            q0, q1 = -1.0 + 2.0 * i / steps, -1.0 + 2.0 * (i + 1) / steps
            if t < max(_north_end(q0), _north_end(q1)) or t > min(_south_end(q0), _south_end(q1)):
                continue
            b.tube(mat, _ns_vault_pt(t, q0, 0.08), _ns_vault_pt(t, q1, 0.08), r, 5)
            if is_primary and not phone:  # Lower chord of the truss, with an upright at every second joint
                d0, d1 = 1.05 * (1.0 - q0 * q0), 1.05 * (1.0 - q1 * q1)
                if i % 2 == 0 and i:
                    b.tube("steel_dark", _ns_vault_pt(t, q0, 0.08), _ns_vault_pt(t, q0, -d0), 0.055, 4)
                b.tube("steel_dark", _ns_vault_pt(t, q0, -d0), _ns_vault_pt(t, q1, -d1), 0.075, 4)

    p_count = 10 if phone else 20
    for i in range(p_count + 1):
        q = -1.0 + 2.0 * i / p_count
        is_eave = abs(q) > 0.97
        r = 0.26 if is_eave else 0.085
        for t0, t1 in ((_north_end(q), -36.0), (-36.0, 36.0), (36.0, _south_end(q))):
            b.tube("steel_structural" if is_eave else "steel_dark", _ns_vault_pt(t0, q, 0.0), _ns_vault_pt(t1, q, 0.0), r, 5 if is_eave else 4)

    g_steps = 10 if phone else 20
    for i in range(g_steps):
        q0, q1 = -1.0 + 2.0 * i / g_steps, -1.0 + 2.0 * (i + 1) / g_steps
        for a0, a1, t0, t1 in ((_north_end(q0), _north_end(q1), -36.0, -36.0), (-36.0, -36.0, 36.0, 36.0), (36.0, 36.0, _south_end(q0), _south_end(q1))):
            b.quad("glass_vault", [_ns_vault_pt(a0, q0, 0.14), _ns_vault_pt(t0, q0, 0.14), _ns_vault_pt(t1, q1, 0.14), _ns_vault_pt(a1, q1, 0.14)])

    build_north_front(b, phone, _ns_vault_pt)

    build_south_front(b, phone, _ns_vault_pt)
    _side_glass(b, phone)


def _shed_edge(s: float, q: float) -> tuple[float, float]:
    """Where the line q of the train shed crosses the plane at s: its t and height."""
    a = s
    for _ in range(12):
        a += s - vault_pt(a, q).x
    p = vault_pt(a, q)
    return -p.y, p.z


def _side_glass(b: MeshBucket, phone: bool) -> None:
    """Upright glass between the train shed and the office legs, below the eaves of the hall roof."""
    for side, end, s, leg_t in ((-1.0, 1.0, -19.9, LEG_NORTH), (1.0, 1.0, 23.4, LEG_NORTH), (-1.0, -1.0, -19.9, LEGS[-1.0]["south"])):
        eave = _ns_vault_pt(0.5 * leg_t, side)
        top = eave.z
        line = [_shed_edge(s, end * (1.0 - 0.02 * k)) for k in range(16)]
        t_deck = line[0][0] - end * 0.8  # Past the edge of the track deck, below the foot of the shed
        b.quad("glass_vault", [to_blender(s, line[0][0], 9.1), to_blender(s, t_deck, 9.1), to_blender(s, t_deck, 11.5), to_blender(s, line[0][0], 11.5)])
        line = [(leg_t, 9.1), (line[0][0], 9.1), *[(t, z - (0.8 if phone else 0.35)) for t, z in line if z < top]]
        for (t0, z0), (t1, z1) in zip(line, line[1:]):
            if abs(t0 - t1) > 0.01:
                b.quad("glass_vault", [to_blender(s, t0, z0), to_blender(s, t1, z1), to_blender(s, t1, top), to_blender(s, t0, top)])
        t_in = line[-1][0]
        b.box("steel_dark", to_blender(0.5 * (s + eave.x), 0.5 * (leg_t + t_in), top), (abs(s - eave.x) + 0.2, abs(leg_t - t_in), 0.16))
        t_shed, span = line[1][0], leg_t - line[1][0]
        posts = 2 if phone else 4
        for k in range(posts + 1):
            t = t_shed + span * k / posts
            b.box("steel_structural", to_blender(s, t, 0.5 * (9.1 + top)), (0.16, 0.16, top - 9.1))
        for z in (12.4, 15.6, 18.8):
            b.box("steel_dark", to_blender(s, t_shed + 0.5 * span, z), (0.08, abs(span), 0.08))


def _build_office_bridges(b: MeshBucket, phone: bool) -> None:
    """Upper storeys that bridge the track hall from the mapped north legs to the south legs."""
    bridge_h = HBF_TOP_Z - BUEGEL_BRIDGE_Z
    for side in (-1.0, 1.0):
        u, b0, b1 = side * BUEGEL_OFFSET, LEGS[side]["south"], LEG_NORTH
        span, mid = b1 - b0, 0.5 * (b0 + b1)
        b.box("glass_curtain", to_blender(u, mid, BUEGEL_BRIDGE_Z + bridge_h * 0.5), (BUEGEL_THICK - 0.8, span + 1.2, bridge_h))
        b.box("steel_dark", to_blender(u, mid, BUEGEL_BRIDGE_Z + 0.3), (BUEGEL_THICK + 0.3, span, 0.6))
        for zf in (28.0, 34.0, 40.0, 45.7):
            b.box("steel_structural", to_blender(u, mid, zf), (BUEGEL_THICK + 0.72, span + 0.72, 0.68), bevel=0.04)
        if not phone:
            for zf in (31.0, 37.0, 42.8):
                b.box("steel_dark", to_blender(u, mid, zf), (BUEGEL_THICK - 0.45, span - 0.45, 0.13))
        count = 7 if phone else 10
        for i in range(count + 1):
            for f_side in (-1.0, 1.0):
                b.box("steel_structural", to_blender(u + f_side * (BUEGEL_THICK * 0.5 + 0.25), b0 + span * i / count, 0.5 * (BUEGEL_BRIDGE_Z + HBF_TOP_Z)),
                      (0.56, 0.56, bridge_h), bevel=0.03)
        step = span / 4.0
        for i in range(4):
            t0, t1 = b0 + i * step, b0 + (i + 1) * step
            tm = 0.5 * (t0 + t1)
            for f_side in (-1.0, 1.0):
                fu = u + f_side * (BUEGEL_THICK * 0.5 + 0.32)
                b.tube("steel_structural", to_blender(fu, t0, BUEGEL_BRIDGE_Z + 0.6), to_blender(fu, tm, HBF_TOP_Z - 0.8), 0.34, 6)
                b.tube("steel_structural", to_blender(fu, tm, HBF_TOP_Z - 0.8), to_blender(fu, t1, BUEGEL_BRIDGE_Z + 0.6), 0.34, 6)


def _build_3d_portal_letters(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool) -> list[bpy.types.Object]:
    """Single-layer white 'Berlin Hauptbahnhof' portal lettering (outward FrontSide copy + dark mirrored inward copy)."""
    font_candidates = [
        "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    font_data = None
    for fp in font_candidates:
        try:
            font_data = bpy.data.fonts.load(fp, check_existing=True)
            break
        except Exception:
            continue

    created: list[bpy.types.Object] = []
    for end_sgn, tag in ((1.0, "South"), (-1.0, "North")):
        for inner in (False, True):
            curve = bpy.data.curves.new(f"PortalText_{tag}_{'In' if inner else 'Out'}", type="FONT")
            curve.body = "Berlin  Hauptbahnhof"
            curve.size = 2.15
            curve.space_character = 1.02
            curve.align_x = "CENTER"
            curve.align_y = "CENTER"
            curve.extrude = 0.0
            curve.bevel_depth = 0.0
            curve.resolution_u = 3 if phone else 5
            if font_data is not None:
                curve.font = font_data
            obj = bpy.data.objects.new(f"Exterior_portal_letters_{'in_' if inner else ''}{tag}", curve)
            col.objects.link(obj)
            # As wide as the real lettering, on the skewed glass
            s_mid, z_mid = (1.65, 9.75) if end_sgn > 0 else (1.1, 8.42)
            out = end_sgn * (0.18 if inner else 0.44)
            obj.location = to_blender(s_mid, portal_t(end_sgn, s_mid) + out, z_mid)
            lean = -math.atan(PORTAL_SLOPE)
            bpy.context.view_layer.update()
            curve.size *= (14.6 if end_sgn > 0 else 14.1) / obj.dimensions.x
            # Outward copy faces South (-Y in Blender); inward mirrored copy faces North (+Y in Blender, mirrored X!)
            if inner:
                obj.rotation_euler = (math.pi * 0.5, 0.0, math.pi + lean if end_sgn > 0 else lean)
                obj.scale = (-1.0, 1.0, 1.0)
            else:
                obj.rotation_euler = (math.pi * 0.5, 0.0, lean if end_sgn > 0 else math.pi + lean)
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.convert(target="MESH")
            obj = bpy.context.view_layer.objects.active
            if inner:
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_all(action="SELECT")
                bpy.ops.mesh.flip_normals()
                bpy.ops.object.mode_set(mode="OBJECT")
            obj.data.materials.clear()
            obj.data.materials.append(mats["portal_letters_in" if inner else "portal_letters"])
            created.append(obj)
    return created


def build_exterior(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False, cars_dir: str | None = None) -> list[bpy.types.Object]:
    _ = cars_dir
    b = MeshBucket(col, mats)
    _build_ns_vault_and_portals(b, phone)
    _build_office_bridges(b, phone)
    objs = b.finalize("Exterior", uv_tile_m=2.4)
    objs.extend(_build_3d_portal_letters(col, mats, phone))
    return objs
