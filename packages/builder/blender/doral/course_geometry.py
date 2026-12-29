"""Sculpted coral-stone lagoon bridge, undulating golf bunker/cart path and resort street kit."""
import math, bpy, bmesh
from mathutils import Matrix, Vector

def _add_turned_baluster(bm: bmesh.types.BMesh, cx: float, cy: float, z0: float, height: float, mat_idx: int, sides: int = 10) -> None:
    """Classical turned vase-profile baluster."""
    profile = [
        (0.068, 0.0), (0.068, 0.08), (0.044, 0.16), (0.064, 0.38),
        (0.058, 0.58), (0.036, 0.78), (0.056, 0.90), (0.066, 1.0),
    ]
    rings = []
    for r, t in profile:
        z = z0 + height * t
        rings.append([bm.verts.new((cx + r * math.cos(math.tau * s / sides), cy + r * math.sin(math.tau * s / sides), z)) for s in range(sides)])
    for k in range(len(rings) - 1):
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]))
            f.material_index = mat_idx
            f.smooth = True


def build_lagoon_bridge(name: str, mats: dict[str, bpy.types.Material], lod: str = "near") -> bpy.types.Object:
    """Sculpted coral-stone segmental arch bridge with terracotta spandrel wings, turned balusters, piers & lamps."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    is_near = lod == "near"
    length = 22.0
    half_w = 5.1

    # 1. Weathered asphalt road deck with subtle camber + white edge lines & double yellow centre stripe.
    nx = 24 if is_near else 8
    deck_rows = []
    for i in range(nx + 1):
        t = i / nx
        x = -length * 0.5 + length * t
        # Gentle bridge arch crown (+0.32m mid-span).
        z_arch = 0.32 * math.sin(t * math.pi)
        deck_rows.append((
            bm.verts.new((x, -half_w, z_arch)),
            bm.verts.new((x, 0.0, z_arch + 0.04)),
            bm.verts.new((x, half_w, z_arch)),
        ))
    for i in range(nx):
        for a, b in ((0, 1), (1, 2)):
            f = bm.faces.new((deck_rows[i][a], deck_rows[i + 1][a], deck_rows[i + 1][b], deck_rows[i][b]))
            f.material_index = 0
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.18, lp.vert.co.y * 0.18)

    # White edge markings & crisp asphalt shoulders.
    for sy in (-1.0, 1.0):
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, sy * (half_w - 0.55), 0.20)) @ Matrix.Diagonal((length, 0.14, 0.02, 1.0)))
        for v in res["verts"]:
            t = (v.co.x + length * 0.5) / length
            v.co.z = 0.32 * math.sin(max(0.0, min(1.0, t)) * math.pi) + 0.015
            for f in v.link_faces:
                f.material_index = 4

    # 2. Coral-stone segmental arch spandrel walls on both sides + arched vault underside.
    arch_segs = 28 if is_near else 12
    for side in (-1.0, 1.0):
        y_in = side * (half_w - 0.52)
        y_out = side * (half_w + 0.05)
        wall_top = []
        wall_bot = []
        for i in range(arch_segs + 1):
            t = i / arch_segs
            x = -length * 0.5 + length * t
            z_top = 0.32 * math.sin(t * math.pi) + 0.08
            # Central segmental water arch spans x in [-6.8, +6.8].
            if abs(x) < 6.8:
                u_a = x / 6.8
                z_bot = -1.65 + 1.48 * math.sqrt(max(0.0, 1.0 - u_a * u_a))
            else:
                z_bot = -1.65
            wall_top.append((bm.verts.new((x, y_out, z_top)), bm.verts.new((x, y_in, z_top))))
            wall_bot.append((bm.verts.new((x, y_out, z_bot)), bm.verts.new((x, y_in, z_bot))))
        for i in range(arch_segs):
            # Outer coral-stone arch face + inner face + arch soffit underside.
            for vs in (
                (wall_bot[i][0], wall_bot[i + 1][0], wall_top[i + 1][0], wall_top[i][0]),
                (wall_bot[i + 1][1], wall_bot[i][1], wall_top[i][1], wall_top[i + 1][1]),
                (wall_bot[i][1], wall_bot[i + 1][1], wall_bot[i + 1][0], wall_bot[i][0]),
            ):
                f = bm.faces.new(vs)
                f.material_index = 1
                f.smooth = False
                for lp in f.loops:
                    lp[uv_layer].uv = (lp.vert.co.x * 0.35, lp.vert.co.z * 0.35)

        # Cream limestone lower plinth & bevelled top balustrade handrail + 5 square piers.
        y_mid = side * (half_w - 0.22)
        for z_off, thick, w_rail in ((0.16, 0.22, 0.44), (1.12, 0.16, 0.46)):
            r_prev = None
            for i in range(arch_segs + 1):
                t = i / arch_segs
                x = -length * 0.5 + length * t
                zc = 0.32 * math.sin(t * math.pi) + z_off
                ring = [
                    bm.verts.new((x, y_mid - w_rail * 0.5, zc - thick * 0.5)),
                    bm.verts.new((x, y_mid + w_rail * 0.5, zc - thick * 0.5)),
                    bm.verts.new((x, y_mid + w_rail * 0.5, zc + thick * 0.5)),
                    bm.verts.new((x, y_mid - w_rail * 0.5, zc + thick * 0.5)),
                ]
                if r_prev is not None:
                    for k in range(4):
                        kn = (k + 1) % 4
                        f = bm.faces.new((r_prev[k], ring[k], ring[kn], r_prev[kn]))
                        f.material_index = 2
                        for lp in f.loops:
                            lp[uv_layer].uv = (lp.vert.co.x * 0.4, lp.vert.co.z * 0.4)
                r_prev = ring

        # Turned classical balusters (5 bays x 7 balusters = 35 per side on near LOD!).
        pier_xs = [-10.6, -5.3, 0.0, 5.3, 10.6]
        for px in pier_xs:
            t = (px + length * 0.5) / length
            zp = 0.32 * math.sin(max(0.0, min(1.0, t)) * math.pi)
            res = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((px, y_mid, zp + 0.68)) @ Matrix.Diagonal((0.68, 0.64, 1.32, 1.0)))
            for v in res["verts"]:
                for f in v.link_faces:
                    f.material_index = 2
                    for lp in f.loops:
                        lp[uv_layer].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.5, lp.vert.co.z * 0.5)
            res_c = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((px, y_mid, zp + 1.38)) @ Matrix.Diagonal((0.78, 0.74, 0.12, 1.0)))
            for v in res_c["verts"]:
                for f in v.link_faces:
                    f.material_index = 2
                    for lp in f.loops:
                        lp[uv_layer].uv = ((lp.vert.co.x + lp.vert.co.y) * 0.5, lp.vert.co.z * 0.5)
            # Ornate bronze coach lantern on both end piers.
            if abs(px) > 10.0 and is_near:
                for z_l, s_l, m_i in ((1.62, (0.14, 0.14, 0.36), 3), (1.98, (0.28, 0.28, 0.38), 5), (2.22, (0.34, 0.34, 0.12), 3)):
                    rl = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((px, y_mid, zp + z_l)) @ Matrix.Diagonal((s_l[0], s_l[1], s_l[2], 1.0)))
                    for v in rl["verts"]:
                        for f in v.link_faces:
                            f.material_index = m_i

        if lod != "far":
            b_per_bay = 7 if is_near else 4
            for b_i in range(len(pier_xs) - 1):
                x_a, x_b = pier_xs[b_i] + 0.55, pier_xs[b_i + 1] - 0.55
                for k in range(b_per_bay):
                    bx = x_a + (x_b - x_a) * (k / max(1, b_per_bay - 1))
                    t = (bx + length * 0.5) / length
                    zb = 0.32 * math.sin(max(0.0, min(1.0, t)) * math.pi) + 0.26
                    _add_turned_baluster(bm, bx, y_mid, zb, 0.80, mat_idx=2, sides=10 if is_near else 6)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for k in ("asphalt", "coral", "limestone", "bronze", "paint", "lamp_glass"):
        obj.data.materials.append(mats[k])
    return obj


def _fairway_z(x: float, y: float) -> float:
    bx, by = (x + 4.5) / 5.2, (y - 2.0 - 1.1 * math.sin((x + 4.5) * 0.35)) / 3.0
    b_dist = math.sqrt(bx * bx + by * by)
    mound = 0.42 * math.sin(x * 0.14) * math.cos(y * 0.12) + 0.18 * math.sin(x * 0.32 + y * 0.25)
    lip = 0.38 * math.exp(-((b_dist - 1.12) / 0.28) ** 2)
    bowl = -0.92 * max(0.0, 1.0 - b_dist * b_dist) if b_dist < 1.0 else 0.0
    return mound + lip + bowl


def build_golf_fairway_bunker(name: str, mats: dict[str, bpy.types.Material], lod: str = "near") -> bpy.types.Object:
    """Blue Monster golf fairway with smooth radial sculpted sand bunker & smooth curved concrete cart path (no stair-steps!)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    segs = 44 if lod == "near" else (18 if lod == "mid" else 6)
    size = 38.0
    grid = []
    for j in range(segs + 1):
        row = []
        for i in range(segs + 1):
            x = -size * 0.5 + size * (i / segs)
            y = -size * 0.5 + size * (j / segs)
            row.append(bm.verts.new((x, y, _fairway_z(x, y))))
        grid.append(row)

    for j in range(segs):
        for i in range(segs):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
            f.material_index = 0  # lush continuous undulating Bermuda golf fairway
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.25, lp.vert.co.y * 0.25)

    # Smooth radial kidney-shaped raked white Florida sand bunker bowl seated cleanly inside the grass depression.
    b_segs = 48 if lod == "near" else 20
    b_rings = 5 if lod == "near" else 2
    center_v = bm.verts.new((-4.5, 2.0, _fairway_z(-4.5, 2.0) + 0.16))
    rings = []
    for k in range(1, b_rings + 1):
        tr = k / float(b_rings)
        ring = []
        for i in range(b_segs):
            a = (math.tau * i) / b_segs
            x = -4.5 + 5.15 * tr * math.cos(a)
            y = 2.0 + 2.95 * tr * math.sin(a) + 1.05 * math.sin((x + 4.5) * 0.35)
            # Clean smooth sand surface sitting cleanly above concave grass depression & tucking into turf lip.
            z_off = 0.22 * (1.0 - tr * tr) + 0.08 * (1.0 - tr * 0.6) - 0.015 * (tr ** 6)
            ring.append(bm.verts.new((x, y, _fairway_z(x, y) + z_off)))
        rings.append(ring)
    for i in range(b_segs):
        ni = (i + 1) % b_segs
        f = bm.faces.new((center_v, rings[0][i], rings[0][ni]))
        f.material_index = 1
        f.smooth = True
        for lp in f.loops:
            lp[uv_layer].uv = (lp.vert.co.x * 0.32, lp.vert.co.y * 0.32)
    for k in range(b_rings - 1):
        for i in range(b_segs):
            ni = (i + 1) % b_segs
            f = bm.faces.new((rings[k][i], rings[k + 1][i], rings[k + 1][ni], rings[k][ni]))
            f.material_index = 1
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.32, lp.vert.co.y * 0.32)

    # Smooth curved concrete golf cart path ribbon (2.35m wide with bevelled shoulders, no zigzags!).
    p_segs = 36 if lod == "near" else 14
    path_rows = []
    for j in range(p_segs + 1):
        y = -size * 0.5 + size * (j / p_segs)
        cx = 10.5 + 2.4 * math.sin(y * 0.14)
        dx_dy = 2.4 * 0.14 * math.cos(y * 0.14)
        inv_l = 1.0 / math.sqrt(1.0 + dx_dy * dx_dy)
        nx, ny = inv_l, -dx_dy * inv_l
        row_v = []
        for off, dz in ((-1.28, -0.02), (-1.15, 0.03), (1.15, 0.03), (1.28, -0.02)):
            px, py = cx + nx * off, y + ny * off
            row_v.append(bm.verts.new((px, py, _fairway_z(px, py) + dz)))
        path_rows.append(row_v)
    for j in range(p_segs):
        for k in range(3):
            f = bm.faces.new((path_rows[j][k], path_rows[j][k + 1], path_rows[j + 1][k + 1], path_rows[j + 1][k]))
            f.material_index = 2
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.35, lp.vert.co.y * 0.35)

    # Putting green flagstick on the mounded green at (3.2, -5.0).
    if lod != "far":
        fx, fy = 3.2, -5.0
        fz = 0.42 * math.sin(fx * 0.14) * math.cos(fy * 0.12) + 0.18 * math.sin(fx * 0.32 + fy * 0.25)
        for k in range(6):
            res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.018, radius2=0.016, depth=0.38, matrix=Matrix.Translation((fx, fy, fz + 0.19 + k * 0.38)))
            for v in res["verts"]:
                for f in v.link_faces:
                    f.material_index = 4 if k % 2 == 0 else 3
        res_fl = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((fx + 0.26, fy, fz + 2.12)) @ Matrix.Diagonal((0.48, 0.015, 0.32, 1.0)))
        for v in res_fl["verts"]:
            for f in v.link_faces:
                f.material_index = 4

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for k in ("fairway", "sand", "cart_path", "bronze", "paint"):
        obj.data.materials.append(mats[k])
    return obj


def build_street_furniture_kit(name: str, mats: dict[str, bpy.types.Material]) -> bpy.types.Object:
    """Doral bronze resort street lamp + wrought-iron perimeter security fence + green Miami street sign."""
    bm = bmesh.new()
    # 1. Ornate bronze resort street lamp at (0, 0, 0), height 3.9m.
    lamp_prof = [(0.24, 0.0), (0.20, 0.45), (0.11, 0.72), (0.065, 3.10), (0.12, 3.25)]
    sides = 12
    rings = [[bm.verts.new((r * math.cos(math.tau * s / sides), r * math.sin(math.tau * s / sides), z)) for s in range(sides)] for r, z in lamp_prof]
    for k in range(len(rings) - 1):
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]))
            f.material_index = 0
            f.smooth = True
    for z_p, dims, m_i in ((3.55, (0.30, 0.30, 0.48), 1), (3.85, (0.40, 0.40, 0.14), 0), (4.00, (0.10, 0.10, 0.18), 0)):
        r = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, 0.0, z_p)) @ Matrix.Diagonal((dims[0], dims[1], dims[2], 1.0)))
        for v in r["verts"]:
            for f in v.link_faces:
                f.material_index = m_i

    # 2. Wrought-iron resort perimeter fence section (3.0m wide x 2.1m tall) offset at X=+2.5m.
    fx0 = 2.5
    for px in (fx0 - 1.5, fx0 + 1.5):
        r = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((px, 0.0, 1.08)) @ Matrix.Diagonal((0.10, 0.10, 2.16, 1.0)))
        for v in r["verts"]:
            for f in v.link_faces:
                f.material_index = 0
    for rz in (0.22, 1.88):
        r = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((fx0, 0.0, rz)) @ Matrix.Diagonal((3.0, 0.05, 0.06, 1.0)))
        for v in r["verts"]:
            for f in v.link_faces:
                f.material_index = 0
    for k in range(17):
        px = fx0 - 1.35 + 2.70 * (k / 16.0)
        r = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((px, 0.0, 1.05)) @ Matrix.Diagonal((0.025, 0.025, 2.02, 1.0)))
        for v in r["verts"]:
            for f in v.link_faces:
                f.material_index = 0

    # 3. Miami-Dade green street sign post at X=-2.2m.
    r_p = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.04, radius2=0.038, depth=3.1, matrix=Matrix.Translation((-2.2, 0.0, 1.55)))
    for v in r_p["verts"]:
        for f in v.link_faces:
            f.material_index = 0
    r_s = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((-2.2, 0.0, 2.85)) @ Matrix.Diagonal((1.45, 0.04, 0.32, 1.0)))
    for v in r_s["verts"]:
        for f in v.link_faces:
            f.material_index = 2

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for k in ("bronze", "lamp_glass", "sign_green"):
        obj.data.materials.append(mats[k])
    return obj


