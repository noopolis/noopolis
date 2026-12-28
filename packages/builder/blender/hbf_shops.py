"""North east tower beside the hall: two floors of shops behind glass, and the window frames of both office towers."""
from hbf_hall_fixtures import gallery_balustrade
from hbf_mesh import HALL_EAST, TOWER_FACE, MeshBucket, to_blender

EG_Z, OG_Z = 0.28, 4.65
FACE = TOWER_FACE[1.0]
BACK = 25.7
NORTH, LOBBY_S, SHOP_SPLIT, SOUTH = -76.5, -67.0, -58.0, -40.3
GALLERY_N, DECK_S = -57.9, -22.0
FRONT = FACE + 1.15  # South of GALLERY_N both shop floors stand back behind a narrow gallery
# Upright bars of the first floor windows, read from the video
FIRST_FLOOR_BARS = (-75.6, -72.8, -69.7, -66.6, -63.7, -60.8, -58.2, -56.6, -54.3, -51.7, -48.9, -46.1, -43.3, -40.5)
GROUND_BARS = (-76.4, -73.4, -70.4, -67.4, -66.4, -64.1, -61.0, -58.4, -54.6, -51.0, -47.4, -43.8, -40.4)
HOMEWARE, CLOTHES, PHARMACY, BAKERY = (0.0, 0.5), (0.5, 0.5), (0.0, 0.0), (0.5, 0.0)
WIDE_BANNER = (0.0, 0.5, 1.0, 1.0)


def sign_uv(cell: int) -> tuple[float, float, float, float]:
    """Cell of the letter sign atlas, counted from the top left."""
    u, v = (cell % 2) * 0.5, 0.375 - (cell // 2) * 0.125
    return (u + 0.002, v + 0.002, u + 0.498, v + 0.123)


def panel(b: MeshBucket, mat: str, left: tuple[float, float], right: tuple[float, float], z0: float, z1: float, uv: tuple[float, float, float, float]) -> None:
    """Upright picture; `left` and `right` are its ends as the reader sees them."""
    b.quad(mat, [to_blender(*left, z0), to_blender(*right, z0), to_blender(*right, z1), to_blender(*left, z1)], uv)


def _interior(b: MeshBucket, s: float, t0: float, t1: float, z0: float, z1: float, cell: tuple[float, float], low: bool = False) -> None:
    """Shelves along the back wall; `low` shows only the lower rows, for the display behind the window."""
    n = max(1, round((t1 - t0) / 5.6))
    u, v = cell
    for i in range(n):
        ta, tb = t0 + (t1 - t0) * i / n, t0 + (t1 - t0) * (i + 1) / n
        panel(b, "shop_interior", (s, ta), (s, tb), z0, z1, (u + 0.002, v + 0.004, u + 0.498, v + (0.20 if low else 0.496)))


def _bars(b: MeshBucket, bars: tuple[float, ...], z0: float, z1: float, rows: tuple[float, ...], s: float = FACE) -> None:
    for t in bars:
        b.box("hall_steel", to_blender(s - 0.03, t, 0.5 * (z0 + z1)), (0.14, 0.10, z1 - z0))
    for z in rows:
        b.box("hall_steel", to_blender(s - 0.03, 0.5 * (bars[0] + bars[-1]), z), (0.13, bars[-1] - bars[0], 0.09))


def build_tower_shops(b: MeshBucket, phone: bool, deck_n: float) -> None:
    """`deck_n` is where the first floor gallery of the hall meets the tower."""
    for z in (EG_Z, OG_Z):
        b.prism("granite_hall", [(FACE, NORTH), (BACK + 0.2, NORTH), (BACK + 0.2, SOUTH), (FACE, SOUTH)], z - 0.3, z)
    b.prism("ceiling_dark", [(FACE + 0.1, LOBBY_S), (BACK, LOBBY_S), (BACK, SOUTH), (FACE + 0.1, SOUTH)], 3.05, OG_Z - 0.31)

    # Windows: a glass skin on both floors and the dark teal panel between them
    for z0, z1 in ((EG_Z, 3.0), (OG_Z, 8.2)):
        panel(b, "glass_clear", (FACE, NORTH), (FACE, GALLERY_N), z0, z1, (0.0, 0.0, 1.0, 1.0))
        panel(b, "glass_clear", (FRONT, GALLERY_N), (FRONT, SOUTH), z0, z1, (0.0, 0.0, 1.0, 1.0))
    b.box("spandrel_teal", to_blender(FACE, 0.5 * (NORTH + GALLERY_N), 3.72), (0.10, GALLERY_N - NORTH, 1.36))
    for bars, z0, z1, rows in ((GROUND_BARS, EG_Z, 3.0, (EG_Z + 0.06, 3.0)), (FIRST_FLOOR_BARS, 4.4, 8.2, (4.42, 6.9, 8.18))):
        _bars(b, tuple(t for t in bars if t < GALLERY_N), z0, z1, rows)
        _bars(b, (GALLERY_N, *(t for t in bars if t > GALLERY_N)), z0, z1, rows, FRONT)
    for t in FIRST_FLOOR_BARS[:7]:
        b.box("hall_steel", to_blender(FACE - 0.03, t, 3.72), (0.14, 0.06, 1.36))

    # Rooms: (north end, south end, floor, picture, lamp)
    rooms = ((-66.3, -58.5, EG_Z, CLOTHES), (-57.8, SOUTH, EG_Z, HOMEWARE), (-66.3, -58.5, OG_Z, BAKERY),
             (-57.8, -49.2, OG_Z, PHARMACY), (-49.0, SOUTH, OG_Z, BAKERY))
    for t0, t1, z, cell in rooms:
        top, front = z + (2.72 if z == EG_Z else 3.4), FACE if t0 < GALLERY_N else FRONT
        _interior(b, BACK, t0, t1, z, top, cell)
        for t in (t0 - 0.08, t1 + 0.08):
            near = FACE if t < GALLERY_N + 0.1 else FRONT
            b.box("concrete_smooth", to_blender(0.5 * (near + BACK) + 0.1, t, 0.5 * (z + top)), (BACK - near - 0.2, 0.14, top - z))
        for s in (front + 0.5, front + 1.5):
            b.box("warm_amber_led", to_blender(s, 0.5 * (t0 + t1), top - 0.05), (0.10, t1 - t0 - 0.8, 0.05))
        if phone:
            continue
        t = t0 + 0.7
        while t + 2.0 < t1:  # Display tables, with a free way in between
            b.box("wood_bench", to_blender(front + 0.65, t + 0.95, z + 0.32), (0.55, 1.9, 0.62))
            _interior(b, front + 0.42, t + 0.05, t + 1.85, z + 0.63, z + 1.45, cell, low=True)
            t += 3.7
    b.box("ceiling_dark", to_blender(0.5 * (FACE + BACK), 0.5 * (LOBBY_S + SOUTH), 8.12), (BACK - FACE, SOUTH - LOBBY_S, 0.10))

    # Shop signs with invented names
    b.box("rubber_black", to_blender(FACE - 0.12, -62.5, 2.55), (0.16, 3.15, 0.72))
    panel(b, "hall_signs", (FACE - 0.21, -64.05), (FACE - 0.21, -60.95), 2.20, 2.90, sign_uv(5))
    for k in range(6):
        t = -56.9 + 2.15 * k
        panel(b, "hall_signs", (FRONT - 0.10, t), (FRONT - 0.10, t + 2.15), 2.55, 3.07, sign_uv(6))
    panel(b, "hall_signs", (FRONT - 0.14, -57.3), (FRONT - 0.14, -53.0), 6.45, 7.52, sign_uv(0))
    b.box("db_blue", to_blender(FACE - 1.55, -66.0, 1.65), (0.24, 1.05, 2.75), bevel=0.02)
    panel(b, "info_14", (FACE - 1.68, -66.48), (FACE - 1.68, -65.52), 0.70, 2.62, (0.0, 0.0, 1.0, 1.0))

    # Pale panels and the rail along the edge of the shops' own gallery
    b.prism("ice_white", [(FACE - 0.06, GALLERY_N), (FACE + 0.1, GALLERY_N), (FACE + 0.1, deck_n), (FACE - 0.06, deck_n)], 3.25, OG_Z - 0.02)
    gallery_balustrade(b, to_blender(FACE, GALLERY_N, OG_Z), to_blender(FACE, deck_n, OG_Z))
    # From there on the gallery of the hall reaches the tower
    b.prism("granite_hall", [(HALL_EAST, deck_n), (FACE, deck_n), (FACE, DECK_S), (HALL_EAST, DECK_S)], OG_Z - 0.4, OG_Z)
    b.prism("ceiling_dark", [(HALL_EAST, deck_n), (FACE, deck_n), (FACE, DECK_S), (HALL_EAST, DECK_S)], 3.25, OG_Z - 0.41)
    b.box("aluminum_fascia", to_blender(0.5 * (HALL_EAST + FACE), deck_n, OG_Z - 0.62), (FACE - HALL_EAST, 0.30, 1.22))
    gallery_balustrade(b, to_blender(HALL_EAST, deck_n, OG_Z), to_blender(FACE, deck_n, OG_Z))


def tower_windows(b: MeshBucket, side: float, t0: float, t1: float, z0: float, z1: float, phone: bool, lower: bool) -> None:
    """Window frames of an office tower towards the hall: small square panes, larger ones on the lower floors of the west tower."""
    s = TOWER_FACE[side] - side * 0.05
    step = 3.0 if phone else 1.5
    n = round((t1 - t0) / step)
    for i in range(n + 1):
        b.box("hall_steel", to_blender(s, t0 + (t1 - t0) * i / n, 0.5 * (z0 + z1)), (0.13, 0.09, z1 - z0))
    rows = round((z1 - z0) / step)
    for j in range(rows + 1):
        b.box("hall_steel", to_blender(s, 0.5 * (t0 + t1), z0 + (z1 - z0) * j / rows), (0.12, t1 - t0, 0.09))
    if lower:
        n = round((t1 - t0) / 2.9)
        for i in range(n + 1):
            b.box("hall_steel", to_blender(s, t0 + (t1 - t0) * i / n, 0.5 * (EG_Z + z0)), (0.15, 0.11, z0 - EG_Z))
        for z in (EG_Z + 0.08, 3.3, 5.8):
            b.box("hall_steel", to_blender(s, 0.5 * (t0 + t1), z), (0.14, t1 - t0, 0.11))
