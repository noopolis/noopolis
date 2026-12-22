"""Fast BVHTree raycasted AO, roof-shadow, warm shop bounce and underground LED pool baker into glTF COLOR_0."""
import math
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# 12 deterministic upper-hemisphere sample directions (zenith + 2 rings) for fast architectural sky/AO visibility.
_HEMI_DIRS: list[Vector] = [Vector((0.0, 0.0, 1.0))]
for _k in range(5):
    _a = 2.0 * math.pi * _k / 5.0
    _HEMI_DIRS.append(Vector((math.cos(_a) * 0.45, math.sin(_a) * 0.45, 0.89)).normalized())
for _k in range(6):
    _a = 2.0 * math.pi * _k / 6.0 + 0.26
    _HEMI_DIRS.append(Vector((math.cos(_a) * 0.80, math.sin(_a) * 0.80, 0.60)).normalized())

_GLASS_KEYS = ("glass", "led", "warm_shop", "departure_board", "clock_face", "sign_", "sector_", "poster_", "banner_", "info_", "shop_", "portal_header", "signal_", "h_marker")


def _is_unbaked_material(mat: bpy.types.Material | None) -> bool:
    if mat is None:
        return True
    low = mat.name.lower()
    if any(k in low for k in ("glass", "led", "warmshop", "depboard", "clock", "sign", "sector", "poster", "banner", "info", "shop_", "portalheader", "signal", "hmarker", "trainpart")):
        return True
    return False


def _build_occluder_bvh(objs: list[bpy.types.Object]) -> BVHTree:
    verts: list[Vector] = []
    polys: list[tuple[int, ...]] = []
    for obj in objs:
        if obj.type != "MESH" or not obj.data.polygons:
            continue
        mat = obj.data.materials[0] if obj.data.materials else None
        if mat and ("glass" in mat.name.lower() or "portalheader" in mat.name.lower()):
            continue
        mw = obj.matrix_world
        base = len(verts)
        for v in obj.data.vertices:
            verts.append(mw @ v.co)
        for p in obj.data.polygons:
            if len(p.vertices) >= 3:
                polys.append(tuple(base + vi for vi in p.vertices))
    return BVHTree.FromPolygons(verts, polys)


def bake_group_lighting(cols: dict[str, bpy.types.Collection]) -> None:
    """Bakes roof shade, skylight pools, warm shop bounce and underground LED lighting into vertex Color (COLOR_0)."""
    above_objs = list(cols["Hbf_Exterior"].objects) + list(cols["Hbf_UpperStadtbahn"].objects) + list(cols["Hbf_MainHall"].objects)
    bvh_above = _build_occluder_bvh(above_objs)
    bvh_tief = _build_occluder_bvh(list(cols["Hbf_Tiefbahnhof"].objects))

    for cname, col in cols.items():
        is_tief = cname == "Hbf_Tiefbahnhof"
        is_hall = cname == "Hbf_MainHall"
        bvh = bvh_tief if is_tief else bvh_above

        for obj in col.objects:
            if obj.type != "MESH" or not obj.data.polygons:
                continue
            mat = obj.data.materials[0] if obj.data.materials else None
            if _is_unbaked_material(mat):
                continue
            mesh = obj.data
            mw = obj.matrix_world
            nmat = mw.to_3x3().inverted().transposed()
            v_cols: list[tuple[float, float, float, float]] = []

            for v in mesh.vertices:
                if is_hall or is_tief or cname == "Hbf_UpperStadtbahn":
                    # All three halls use real Cycles 6-bounce GI lightmaps (UVMap_Light) instead of corner blackening!
                    v_cols.append((1.0, 1.0, 1.0, 1.0))
                    continue
                p = mw @ v.co
                n = (nmat @ v.normal).normalized()
                if n.length_squared < 1e-6:
                    n = Vector((0.0, 0.0, 1.0))
                origin = p + n * 0.08

                # Short-range crevice AO (0..4.5 m) + sky visibility (0..26 m)
                ao_hits = 0.0
                sky_open = 0.0
                for d in _HEMI_DIRS:
                    if d.dot(n) < -0.15:
                        ao_hits += 0.5
                        continue
                    hit, _, _, dist = bvh.ray_cast(origin, d, 26.0)
                    if hit is None:
                        sky_open += 1.0
                    elif dist < 4.5:
                        ao_hits += 1.0 - (dist / 4.5) * 0.5

                ao = max(0.32, 1.0 - (ao_hits / len(_HEMI_DIRS)) * 0.65)
                sky = sky_open / len(_HEMI_DIRS)

                if is_tief:
                    # Deep underground: ZERO sky light! Linear LED bands along plat edges + dark tunnel fade at |y|>44 m.
                    tunnel_fade = max(0.14, 1.0 - max(0.0, abs(p.y) - 36.0) / 38.0)
                    # Brightest directly under platform ceiling LED strips (|x| near +-21, +-7 +-3.5)
                    d_led = min(abs(abs(p.x) - 10.5), abs(abs(p.x) - 3.5), abs(abs(p.x) - 17.5), abs(abs(p.x) - 24.5))
                    led_pool = 0.56 + 0.44 * max(0.0, 1.0 - d_led / 5.5)
                    ceil_dark = 0.62 if n.z < -0.4 else 1.0
                    val = max(0.12, min(0.95, ao * led_pool * tunnel_fade * ceil_dark))
                    v_cols.append((val * 0.96, val * 0.98, val * 1.02, 1.0))
                elif is_hall:
                    # Roofed hall: moody cool-neutral dark shade under galleries/ceilings, bright pools near skylights!
                    depth_fade = max(0.16, 1.0 + min(0.0, p.z) / 8.0)
                    base = (0.34 + 0.58 * sky) * ao * depth_fade
                    if n.z < -0.4:
                        base *= 0.68
                    shop_glow = max(0.0, min(1.0, (abs(p.x) - 12.5) / 7.0)) * (1.0 if 0.0 <= p.z <= 8.5 else 0.0)
                    r = min(1.0, base * (1.0 + 0.08 * shop_glow))
                    g = min(1.0, base * (1.0 + 0.05 * shop_glow))
                    b = min(1.0, base * (1.02 + 0.01 * shop_glow))
                    v_cols.append((r, g, b, 1.0))
                else:
                    # Sunlit exterior & upper glass vault: crisp crevice AO + realistic warm-grey viaduct undersides (never black)
                    base = (0.72 + 0.28 * sky) * max(ao, 0.62)
                    if n.z < -0.4:
                        base *= 0.85
                    v_cols.append((base, base, min(1.0, base * 1.02), 1.0))

            col_attr = mesh.color_attributes.get("Color") or mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
            for poly in mesh.polygons:
                for li in poly.loop_indices:
                    vi = mesh.loops[li].vertex_index
                    col_attr.data[li].color = v_cols[vi]
