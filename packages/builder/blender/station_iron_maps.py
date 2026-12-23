"""Maps for riveted iron members and for painted roof boards."""
import numpy as np

from station_pbr_maps import _fbm, height_to_normal, save_image


def make_riveted_maps(out_dir: str, name: str, base_rgb: tuple[float, float, float], rough_base: float = 0.5):
    """Painted iron members, one metre long and one member wide: a staggered row of rivets along each edge."""
    w, h = 512, 64
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    wear = np.tile(_fbm(256, 113, ((8, 0.5), (32, 0.5))), (1, 2))[:h, :w] * 0.05
    field = np.full((h, w), 0.4, dtype=np.float32) + wear
    diff = np.ones((h, w, 4), dtype=np.float32)
    diff[:, :, :3] = np.asarray(base_rgb, dtype=np.float32) * (1.0 + wear[:, :, None])
    for row, shift in ((13.0, 0.0), (51.0, 32.0)):
        d = np.hypot((xx - shift + 32.0) % 64.0 - 32.0, yy - row) / 6.5
        head = np.sqrt(np.clip(1.0 - d * d, 0.0, 1.0))
        field += head * 0.5
        diff[:, :, :3] *= (1.0 + 0.16 * head - 0.30 * ((d > 1.0) & (d < 1.4)))[:, :, None]
    rough = np.ones((h, w, 4), dtype=np.float32)
    rough[:, :, :3] = np.clip(rough_base + wear, 0.3, 0.8)[:, :, None]
    return (
        save_image(name + "_D", np.clip(diff, 0.03, 0.9), out_dir, "sRGB"),
        save_image(name + "_R", rough, out_dir, "Non-Color"),
        save_image(name + "_N", height_to_normal(np.clip(field, 0.0, 1.0), 3.0), out_dir, "Non-Color"),
    )


def make_boarded_maps(out_dir: str, name: str, size: int = 256):
    """Off-white painted roof boards, 12 cm wide, with dark joints and weathering."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    boards = 16
    pitch = size / boards
    tone = np.random.default_rng(59).uniform(0.94, 1.03, size=boards).astype(np.float32)[(xx // pitch).astype(np.int32)]
    joint = np.clip(1.0 - np.minimum(xx % pitch, pitch - xx % pitch) / 1.6, 0.0, 1.0)
    wear = _fbm(size, 61, ((4, 0.5), (16, 0.5))) * 0.05
    val = np.clip(0.80 * tone + wear - joint * 0.26, 0.2, 0.92)
    diff = np.ones((size, size, 4), dtype=np.float32)
    diff[:, :, 0], diff[:, :, 1], diff[:, :, 2] = val, val * 0.985, val * 0.95
    return save_image(name + "_D", diff, out_dir, "sRGB"), save_image(name + "_N", height_to_normal(1.0 - joint * 0.6, 1.4), out_dir, "Non-Color")
