"""Shopping level under the middle of the hall, at the foot of the two older wells, joined to the north concourse."""
from hbf_hall_fixtures import escalator_run
from hbf_mesh import MeshBucket, to_blender

EG_Z, UG_Z, CEIL_Z = 0.28, -7.45, -3.0
WELLS = ((-16.5, -3.4), (3.4, 16.5))
WELL_T = (-14.0, 2.2)
WEST, EAST, SOUTH = -27.0, 29.5, 9.0
ESCALATORS = ((-13.15, -11.15), (11.35, 13.35))
SHOPS = ("shop_cafe", "shop_drogerie", "shop_apotheke", "shop_bakery", "shop_presse", "shop_flowers")


def build_south_basement(b: MeshBucket, phone: bool) -> None:
    (north, t1), south = WELL_T, SOUTH
    b.prism("granite_hall", [(WEST, north), (EAST, north), (EAST, south), (WEST, south)], UG_Z - 0.4, UG_Z)
    # Ceiling around the two openings, with their panelled edges
    spans = [(WEST, WELLS[0][0]), (WELLS[0][1], WELLS[1][0]), (WELLS[1][1], EAST)]
    for s0, s1 in spans:
        b.prism("ceiling_dark", [(s0, north), (s1, north), (s1, t1), (s0, t1)], CEIL_Z, CEIL_Z + 0.2)
        b.box("led_white", to_blender(0.5 * (s0 + s1), 0.5 * (north + t1), CEIL_Z - 0.03), (0.4, t1 - north - 1.0, 0.06))
    b.prism("ceiling_dark", [(WEST, t1), (EAST, t1), (EAST, south), (WEST, south)], CEIL_Z, CEIL_Z + 0.2)
    for s0, s1 in WELLS:
        mid, high = 0.5 * (s0 + s1), EG_Z - CEIL_Z
        for t in (north - 0.1, t1 + 0.1):
            b.box("aluminum_fascia", to_blender(mid, t, 0.5 * (EG_Z + CEIL_Z) - 0.01), (s1 - s0 + 0.4, 0.2, high))
        for s in (s0 - 0.1, s1 + 0.1):
            b.box("aluminum_fascia", to_blender(s, 0.5 * (north + t1), 0.5 * (EG_Z + CEIL_Z) - 0.01), (0.2, t1 - north, high))
    for pair in ESCALATORS:
        for s in pair:
            escalator_run(b, to_blender(s, north + 1.4, UG_Z), to_blender(s, t1 - 0.1, EG_Z + 0.02), 1.45, phone)
    # Lit shop fronts along the south wall
    b.box("concrete_smooth", to_blender(0.5 * (WEST + EAST), south, 0.5 * (UG_Z + CEIL_Z)), (EAST - WEST, 0.3, CEIL_Z - UG_Z))
    step = (EAST - WEST) / len(SHOPS)
    for k, mat in enumerate(SHOPS):
        s, half = WEST + step * (k + 0.5), 0.5 * step - 0.35
        b.box("warm_shop", to_blender(s, south - 0.2, UG_Z + 1.45), (2.0 * half, 0.1, 2.7))
        b.quad("glass_clear", [to_blender(s - half, south - 0.7, UG_Z), to_blender(s + half, south - 0.7, UG_Z),
                               to_blender(s + half, south - 0.7, UG_Z + 2.85), to_blender(s - half, south - 0.7, UG_Z + 2.85)][::-1])
        b.quad(mat, [to_blender(s + half, south - 0.72, UG_Z + 2.95), to_blender(s - half, south - 0.72, UG_Z + 2.95),
                     to_blender(s - half, south - 0.72, UG_Z + 3.85), to_blender(s + half, south - 0.72, UG_Z + 3.85)], (0.0, 0.0, 1.0, 1.0))
        b.box("steel_dark", to_blender(s + 0.5 * step, south - 0.55, 0.5 * (UG_Z + CEIL_Z)), (0.5, 0.8, CEIL_Z - UG_Z))
    for s in (WEST, EAST):
        b.box("concrete_smooth", to_blender(s, 0.5 * (north + south), 0.5 * (UG_Z + CEIL_Z)), (0.3, south - north, CEIL_Z - UG_Z))
    for s, t in ((-20.5, 3.2), (0.0, 3.2), (20.5, 3.2)):
        b.cylinder("concrete_column", to_blender(s, t, 0.5 * (UG_Z + CEIL_Z)), 0.5, 0.5, CEIL_Z - UG_Z, 12 if phone else 18)
