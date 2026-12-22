"""Loose things of the north hall: kiosk, book tower, ice cream stand, hanging banners, letter signs on the well walls."""
import math
from hbf_hall_fixtures import hanging_banner, hanging_dir_sign
from hbf_mesh import MeshBucket, to_blender
from hbf_shops import WIDE_BANNER, panel, sign_uv

EG_Z, UG_Z = 0.28, -7.45
# The pile from the bottom up, and the tiles of its cube
BOOK_PILE = ("blue", "cyan", "blue", "cyan", "paper", "yellow", "yellow", "orange", "red", "pink", "red", "pink", "cyan", "blue", "cyan", "teal", "brown", "ink",
             "brown", "ink", "brown", "purple", "ink", "brown", "purple", "ink", "purple", "blue", "cyan", "blue", "teal", "cyan")
CUBE_TILES = ("yellow", "pink", "lime", "teal", "purple", "cyan", "pink", "orange", "lime", "yellow", "red", "blue", "cyan")


def _book_tower(b: MeshBucket, phone: bool) -> None:
    """Pile of large books that turns by a good quarter on a cube of coloured tiles."""
    s, t = 13.05, -70.4
    b.box("ice_white", to_blender(s, t + 0.35, EG_Z + 0.22), (3.0, 2.9, 0.44), bevel=0.02)
    cube, z0 = 1.6, EG_Z + 0.44
    b.box("ice_white", to_blender(s, t, z0 + 0.62), (cube, cube, 1.24))
    columns, tile, out = 6, cube / 6.0, 0.5 * cube + 0.012
    for face in range(4):
        yaw = face * math.pi * 0.5
        along, away = (math.cos(yaw), math.sin(yaw)), (math.sin(yaw), -math.cos(yaw))
        for i in range(columns):
            for j in range(3):
                x0, low = (i - 0.5 * columns + 0.03) * tile, z0 + j * 0.413 + 0.012
                (s0, t0), (s1, t1) = [(s + along[0] * x + away[0] * out, t + along[1] * x + away[1] * out) for x in (x0, x0 + tile * 0.94)]
                corners = [(s0, t0, low), (s1, t1, low), (s1, t1, low + 0.39), (s0, t0, low + 0.39)]
                b.quad("book_" + CUBE_TILES[(i * 3 + j * 5 + face * 4) % len(CUBE_TILES)], [to_blender(*c) for c in corners])
    n, z = (16 if phone else len(BOOK_PILE)), z0 + 1.24
    h = (4.85 - z) / n
    for k in range(n):
        cover, sway = BOOK_PILE[k * len(BOOK_PILE) // n], 0.03 * math.sin(k * 2.4)
        size = 1.12 + 0.05 * math.sin(k * 1.7)
        b.box("ice_white" if cover == "paper" else "book_" + cover, to_blender(s + sway, t - sway, z + (k + 0.5) * h), (size, size * 0.80, h * 0.86), yaw=0.15 + 2.5 * k / (n - 1))


def _ice_cream_stand(b: MeshBucket) -> None:
    s, t = 19.3, -74.3
    b.box("ice_white", to_blender(s, t, EG_Z + 0.55), (2.6, 1.1, 1.10), bevel=0.03)
    b.box("plant_green", to_blender(s, t + 0.56, EG_Z + 0.55), (2.4, 0.03, 0.30))
    b.box("red_accent", to_blender(s, t, EG_Z + 1.16), (2.2, 0.8, 0.10))
    for ds in (-1.22, 1.22):
        b.tube("hall_steel", to_blender(s + ds, t, EG_Z + 1.1), to_blender(s + ds, t, EG_Z + 2.2), 0.03, 6)
    b.box("wood_bench", to_blender(s, t, EG_Z + 2.24), (2.8, 1.5, 0.10))
    # Glass screen beside it
    panel(b, "glass_clear", (16.2, -71.6), (17.9, -70.4), EG_Z + 0.1, EG_Z + 2.4, (0.0, 0.0, 1.0, 1.0))
    for p in ((16.2, -71.6), (17.9, -70.4)):
        b.tube("stainless", to_blender(*p, EG_Z), to_blender(*p, EG_Z + 2.4), 0.03, 6)


def _information_kiosk(b: MeshBucket) -> None:
    b.prism("ice_white", [(-17.6, -88.4), (-10.2, -86.0), (-9.6, -81.35), (-16.3, -81.35)], 2.72, 3.02)
    b.prism("warm_shop", [(-17.2, -87.4), (-11.0, -85.4), (-10.8, -83.1), (-16.8, -83.1)], EG_Z + 1.15, 2.15)
    b.prism("hall_steel", [(-17.3, -87.6), (-10.9, -85.5), (-10.7, -82.9), (-16.9, -82.9)], EG_Z, EG_Z + 1.15)
    b.prism("ice_white", [(-17.2, -87.5), (-11.0, -85.4), (-10.8, -83.0), (-16.8, -83.0)], 2.15, 2.72)
    panel(b, "hall_signs", (-13.0, -82.96), (-11.0, -82.96), 2.18, 2.68, sign_uv(7))
    b.box("red_accent", to_blender(-14.75, -81.95, 3.36), (2.05, 0.14, 0.58))


def _blue_signs(b: MeshBucket) -> None:
    hanging_dir_sign(b, -3.46, -69.2, 2.88, "sign_upper_dir", 3.45, 0.66, hang=False)
    for s in (-4.9, -2.0):
        b.tube("hall_steel", to_blender(s, -69.2, EG_Z), to_blender(s, -69.2, 2.6), 0.045, 6)
    # Track sign over the basement floor, on two posts
    left, right = (-7.6, -36.0), (-1.35, -37.0)
    yaw = math.atan2(left[1] - right[1], right[0] - left[0])
    b.box("db_blue", to_blender(-4.475, -36.6, -5.265), (6.33, 0.18, 0.95), yaw=yaw)
    panel(b, "sign_dir", (-7.55, -35.89), (-1.35, -36.88), -5.71, -4.82, (0.0, 0.05, 1.0, 0.95))
    for s, t in ((-6.9, -36.21), (-2.05, -36.99)):
        b.tube("hall_steel", to_blender(s, t, UG_Z), to_blender(s, t, -5.6), 0.06, 6)
    b.box("rubber_black", to_blender(-10.06, -52.8, -4.47), (1.1, 0.16, 0.66))
    b.box("db_blue", to_blender(-10.06, -52.7, -4.47), (1.0, 0.05, 0.56))
    b.tube("hall_steel", to_blender(-10.06, -52.8, -4.2), to_blender(-10.06, -52.8, -3.3), 0.04, 6)
    for k in range(3):
        b.box("db_blue", to_blender(9.4 + 1.8 * k, -46.9, UG_Z + 0.62), (1.72, 0.06, 1.0))
        for t, west, east in ((-46.86, 8.6, 10.2), (-46.94, 10.2, 8.6)):  # The way out, printed on both faces
            panel(b, "sign_dir", (west + 1.8 * k, t), (east + 1.8 * k, t), UG_Z + 0.66, UG_Z + 0.9, (0.0, 0.05, 1.0, 0.95))


def _well_signs(b: MeshBucket) -> None:
    """Letters on the panelled slab edge of the open well."""
    for west, east in ((-15.2, -8.8), (9.0, 15.4)):
        panel(b, "hall_signs", (west, -67.36), (east, -67.36), -1.72, -0.12, sign_uv(0))
        b.box("ice_white", to_blender(0.5 * (west + east), -67.32, -2.12), (east - west, 0.08, 0.94))
        panel(b, "hall_signs", (west + 0.05, -67.27), (east - 0.05, -67.27), -2.56, -1.68, (0.51, 0.417, 0.99, 0.465))
    for cell, t0, t1, z0 in ((2, -65.8, -57.3, -2.05), (3, -55.6, -47.5, -2.02), (4, -44.2, -39.4, -1.42)):
        panel(b, "hall_signs", (16.36, t0), (16.36, t1), z0, z0 + 0.25 * (t1 - t0), sign_uv(cell))


def _banners(b: MeshBucket) -> None:
    # Wide banner under the hall roof, readable from both sides
    s, t0, t1, z0, z1 = 11.7, -57.6, -45.4, 8.9, 15.0
    panel(b, "hall_signs", (s - 0.03, t0), (s - 0.03, t1), z0, z1, WIDE_BANNER)
    panel(b, "hall_signs", (s + 0.03, t1), (s + 0.03, t0), z0, z1, WIDE_BANNER)
    for z in (z0, z1):
        b.tube("hall_steel", to_blender(s, t0, z), to_blender(s, t1, z), 0.045, 6)
    for t in (t0 + 0.4, t1 - 0.4):
        b.tube("hall_steel", to_blender(s, t, z1), to_blender(s, t, 24.0), 0.02, 4)
    # Three tall ones over the basement floor
    hanging_banner(b, -2.8, -39.2, -4.55, 2.1, 2.74, "banner_1", rod_top=3.6)
    hanging_banner(b, 1.78, -43.3, -4.6, 2.04, 2.64, "banner_2", rod_top=3.6)
    hanging_banner(b, 1.85, -39.8, -4.6, 2.04, 2.82, "banner_3", math.radians(67.0), rod_top=3.6)


def gallery_underside(b: MeshBucket, edge_t, south: float, lifts: list[tuple[float, float]]) -> None:
    """Dark ceiling fields between pale beams below the first floor gallery, with small lamps on the beams."""
    for i in range(6):
        s = -16.4 + 6.9 * i
        for j in range(5):
            t = south - 3.0 - 5.0 * j
            if t - 2.0 < max(edge_t(s - 2.7), edge_t(s + 2.7)) + 0.6 or any(abs(s - ls) < 4.7 and abs(t - lt) < 3.8 for ls, lt in lifts):
                continue
            b.box("ceiling_coffer", to_blender(s, t, 3.62), (5.4, 3.5, 0.10))
            for ds in (-1.6, 1.6):
                b.cylinder("led_white", to_blender(s + ds, t, 3.555), 0.14, 0.14, 0.03, 8)


def build_north_props(b: MeshBucket, phone: bool) -> None:
    _book_tower(b, phone)
    _ice_cream_stand(b)
    _information_kiosk(b)
    _blue_signs(b)
    _well_signs(b)
    _banners(b)
