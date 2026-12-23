"""Procedural RGBA PNG writers for Berlin Hauptbahnhof signs, departure board, clocks, posters and invented shop fascias."""
import math
import os
import struct
import zlib
import bpy
import numpy as np

FONT_5X7 = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
    "J": ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
    "/": ["00001", "00010", "00100", "00100", "01000", "10000", "00000"],
    " ": ["00000"] * 7,
}


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def save_and_load_image(name: str, buf: np.ndarray, out_dir: str, colorspace: str = "sRGB") -> bpy.types.Image:
    """Writes RGBA float [0..1] bottom-up buffer to a real PNG file and loads/packs it so Cycles METAL & glTF stay lossless."""
    os.makedirs(out_dir, exist_ok=True)
    h, w, _ = buf.shape
    # Flip vertical because Blender buffers are bottom-up while PNG scanlines are top-down.
    u8 = np.rint(np.clip(buf[::-1], 0.0, 1.0) * 255.0).astype(np.uint8)
    raw = b"".join(b"\x00" + u8[row].tobytes() for row in range(h))
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + _png_chunk(b"IHDR", ihdr) + _png_chunk(b"IDAT", zlib.compress(raw, 6)) + _png_chunk(b"IEND", b"")
    path = os.path.join(out_dir, f"{name}_{w}x{h}.png")
    with open(path, "wb") as fh:
        fh.write(png)
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pack()
    return img


def draw_text(buf: np.ndarray, text: str, x0: int, y0: int, scale: int, color: tuple[float, float, float, float]) -> None:
    h, w, _ = buf.shape
    cx = x0
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        for row, line in enumerate(glyph):
            for col, bit in enumerate(line):
                if bit != "1":
                    continue
                px0, py0 = cx + col * scale, y0 + row * scale
                if px0 >= w or py0 >= h or px0 + scale <= 0 or py0 + scale <= 0:
                    continue
                x_a, x_b = max(0, px0), min(w, px0 + scale)
                y_a, y_b = max(0, py0), min(h, py0 + scale)
                buf[h - y_b:h - y_a, x_a:x_b] = color
        cx += 6 * scale


def fill_rect(buf: np.ndarray, x0: int, y0: int, rw: int, rh: int, color: tuple[float, float, float, float]) -> None:
    h, w, _ = buf.shape
    x_a, x_b = max(0, x0), min(w, x0 + rw)
    y_a, y_b = max(0, y0), min(h, y0 + rh)
    if x_a < x_b and y_a < y_b:
        buf[h - y_b:h - y_a, x_a:x_b] = color


def build_clock_image(out_dir: str, size: int = 256) -> bpy.types.Image:
    buf = np.zeros((size, size, 4), dtype=np.float32)
    yy, xx = np.mgrid[0:size, 0:size]
    cx = cy = size * 0.5
    dx, dy = (xx - cx) / (size * 0.5), (cy - yy) / (size * 0.5)
    r = np.hypot(dx, dy)
    buf[r <= 0.99] = (0.12, 0.14, 0.17, 1.0)
    buf[r <= 0.92] = (0.95, 0.96, 0.94, 1.0)
    for k in range(60):
        a = k * (2 * math.pi / 60)
        ca, sa = math.sin(a), math.cos(a)
        proj, perp = dx * ca + dy * sa, np.abs(dx * sa - dy * ca)
        buf[(proj >= (0.66 if k % 5 == 0 else 0.78)) & (proj <= 0.87) & (perp <= (0.032 if k % 5 == 0 else 0.013))] = (0.06, 0.07, 0.09, 1.0)
    for deg, length, tail, hw, col in [
        (345.0, 0.56, 0.14, 0.036, (0.05, 0.06, 0.08, 1.0)),
        (180.0, 0.78, 0.16, 0.025, (0.05, 0.06, 0.08, 1.0)),
        (68.0, 0.74, 0.20, 0.012, (0.84, 0.10, 0.12, 1.0)),
    ]:
        a = math.radians(deg)
        ca, sa = math.sin(a), math.cos(a)
        proj, perp = dx * ca + dy * sa, np.abs(dx * sa - dy * ca)
        buf[(proj >= -tail) & (proj <= length) & (perp <= hw)] = col
    s_a = math.radians(68.0)
    buf[np.hypot(dx - 0.58 * math.sin(s_a), dy - 0.58 * math.cos(s_a)) <= 0.055] = (0.84, 0.10, 0.12, 1.0)
    buf[r <= 0.06] = (0.07, 0.08, 0.10, 1.0)
    return save_and_load_image("HbfClockFace", buf, out_dir)


def build_departure_board_image(out_dir: str, w: int = 1024, h: int = 512) -> bpy.types.Image:
    buf = np.zeros((h, w, 4), dtype=np.float32)
    navy, row_alt, hdr = (0.032, 0.070, 0.20, 1.0), (0.052, 0.105, 0.27, 1.0), (0.02, 0.042, 0.13, 1.0)
    white, amber, green, red = (0.96, 0.98, 1.0, 1.0), (0.98, 0.85, 0.26, 1.0), (0.05, 0.46, 0.23, 1.0), (0.78, 0.08, 0.12, 1.0)
    fill_rect(buf, 0, 0, w, h, navy)
    fill_rect(buf, 0, 0, w, 72, hdr)
    fill_rect(buf, 0, 72, w, 4, (0.30, 0.46, 0.72, 1.0))
    draw_text(buf, "ABFAHRT  DEPARTURES", 28, 22, 4, white)
    draw_text(buf, "11:30", w - 150, 22, 4, amber)
    rows = [
        ("11:32", "S 7", "AHRENSFELDE", "15", green, False),
        ("11:34", "ICE 504", "MUENCHEN HBF", "4", red, False),
        ("11:36", "RE 1", "FRANKFURT ODER", "12", red, False),
        ("11:37", "S 5", "STRAUSBERG NORD", "15", green, False),
        ("11:40", "ICE 702", "HAMBURG HBF", "6", red, True),
        ("11:42", "S 3", "ERKNER", "16", green, False),
        ("11:45", "RE 8", "FLUGHAFEN BER", "11", red, False),
        ("11:48", "ICE 948", "KOELN HBF", "14", red, False),
    ]
    for i, (tm, line, dest, track, bcol, delay) in enumerate(rows):
        y = 88 + i * 52
        if i % 2 == 1:
            fill_rect(buf, 12, y - 4, w - 24, 46, row_alt)
        draw_text(buf, tm, 26, y + 8, 3, amber if delay else white)
        fill_rect(buf, 152, y + 2, 140, 34, bcol)
        draw_text(buf, line, 162, y + 9, 3, white)
        draw_text(buf, dest, 316, y + 8, 3, white)
        if delay:
            fill_rect(buf, 740, y + 4, 124, 30, white)
            draw_text(buf, "+5 MIN", 750, y + 10, 2, navy)
        draw_text(buf, "GL " + track, w - 125, y + 8, 3, amber)
    return save_and_load_image("HbfDepartureBoard", buf, out_dir)


def build_platform_sign_image(out_dir: str, name: str, left_num: str, right_num: str, subtitle: str, is_sbahn: bool) -> bpy.types.Image:
    w, h = 512, 128
    buf = np.zeros((h, w, 4), dtype=np.float32)
    fill_rect(buf, 0, 0, w, h, (0.04, 0.085, 0.24, 1.0))
    fill_rect(buf, 0, 0, w, 6, (0.76, 0.80, 0.86, 1.0))
    fill_rect(buf, 0, h - 6, w, 6, (0.76, 0.80, 0.86, 1.0))
    white = (0.96, 0.97, 0.99, 1.0)
    draw_text(buf, left_num, 24, 34, 7, white)
    draw_text(buf, right_num, w - (108 if len(right_num) > 1 else 72), 34, 7, white)
    if is_sbahn:
        yy, xx = np.mgrid[0:h, 0:w]
        buf[np.hypot(xx - 156, yy - 64) <= 28] = (0.04, 0.46, 0.22, 1.0)
        draw_text(buf, "S", 146, 49, 4, white)
        draw_text(buf, subtitle, 198, 46, 4, white)
    else:
        draw_text(buf, subtitle, 134, 46, 4, white)
    return save_and_load_image(name, buf, out_dir)


def build_sector_image(out_dir: str, letter: str) -> bpy.types.Image:
    s = 128
    buf = np.zeros((s, s, 4), dtype=np.float32)
    fill_rect(buf, 0, 0, s, s, (0.045, 0.10, 0.28, 1.0))
    fill_rect(buf, 4, 4, s - 8, 4, (0.78, 0.82, 0.88, 1.0))
    draw_text(buf, letter, 38, 28, 10, (0.97, 0.98, 1.0, 1.0))
    return save_and_load_image("HbfSector_" + letter, buf, out_dir)


def build_poster_image(out_dir: str, name: str, bg: tuple[float, float, float], accent: tuple[float, float, float], title: str, sub: str) -> bpy.types.Image:
    """Invented backlit cultural/city poster for Citylight vitrines (no real brand logos)."""
    w, h = 256, 384
    buf = np.zeros((h, w, 4), dtype=np.float32)
    fill_rect(buf, 0, 0, w, h, (*bg, 1.0))
    fill_rect(buf, 16, 20, w - 32, 190, (*accent, 1.0))
    fill_rect(buf, 44, 60, w - 88, 110, (0.96, 0.94, 0.88, 1.0))
    fill_rect(buf, 64, 82, w - 128, 66, (*bg, 1.0))
    draw_text(buf, title, 20, 236, 4, (0.97, 0.97, 0.95, 1.0))
    draw_text(buf, sub, 20, 286, 3, (0.95, 0.88, 0.45, 1.0))
    return save_and_load_image(name, buf, out_dir)


def build_portal_header_image(out_dir: str, w: int = 1024, h: int = 192) -> bpy.types.Image:
    buf = np.zeros((h, w, 4), dtype=np.float32)
    draw_text(buf, "BERLIN HAUPTBAHNHOF", 67, 65, 8, (0.08, 0.11, 0.14, 0.82))
    draw_text(buf, "BERLIN HAUPTBAHNHOF", 64, 62, 8, (0.98, 0.99, 1.0, 0.99))
    return save_and_load_image("HbfPortalHeader", buf, out_dir)


def build_shop_fascia_image(out_dir: str, name: str, label: str, accent_rgb: tuple[float, float, float]) -> bpy.types.Image:
    w, h = 512, 128
    buf = np.zeros((h, w, 4), dtype=np.float32)
    fill_rect(buf, 0, 0, w, h, (0.12, 0.14, 0.17, 1.0))
    fill_rect(buf, 0, 0, w, 18, (*accent_rgb, 1.0))
    fill_rect(buf, 0, h - 10, w, 10, (*accent_rgb, 1.0))
    draw_text(buf, label, 32, 42, 6, (0.98, 0.96, 0.92, 1.0))
    return save_and_load_image(name, buf, out_dir)
