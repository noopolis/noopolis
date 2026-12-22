"""Upper Stadtbahn hall (+10 m, Gleise 11-16): curved 321 m steel-and-glass barrel vault, over the track deck of hbf_platforms.py."""
import math
import bpy
from mathutils import Vector
from hbf_mesh import (
    EW_LEN, PLAT_SBAHN_Z, PLAT_Z, STADTBAHN_Z, VAULT_CROWN_Z, VAULT_EAVE_Z,
    MeshBucket, add_citylight_vitrine, add_ticket_machine, curve_dt, curve_frame, curve_t,
    to_blender, vault_half_w, vault_pt,
)
from hbf_platforms import build_track_deck

__all__ = [
    "EW_LEN", "PLAT_SBAHN_Z", "PLAT_Z", "STADTBAHN_Z", "VAULT_CROWN_Z", "VAULT_EAVE_Z",
    "MeshBucket", "add_citylight_vitrine", "add_ticket_machine", "curve_dt", "curve_frame",
    "curve_t", "to_blender", "vault_half_w", "vault_pt", "build_upper_stadtbahn",
]


def _build_curved_barrel_vault(b: MeshBucket, phone: bool) -> None:
    """321 m curved tubular-steel & greenish-clear float-glass grid-shell barrel vault clear of all live tracks."""
    half_len = EW_LEN * 0.5
    arch_count = 16 if phone else 28
    arch_steps = 14 if phone else 28
    tube_segs = 5 if phone else 6

    for k in range(arch_count + 1):
        s = -half_len + EW_LEN * k / arch_count
        is_primary = (k % 2 == 0)
        is_portal = abs(abs(s) - 20.5) < 6.0 or abs(abs(s) - 39.5) < 6.0
        r_chord = 0.38 if is_portal else (0.24 if is_primary else 0.075)
        mat_arch = "steel_structural" if (is_portal or is_primary) else "steel_dark"
        prev_hi = prev_lo = None
        for i in range(arch_steps + 1):
            q = -1.0 + 2.0 * i / arch_steps
            p_hi = vault_pt(s, q, 0.14)
            drop = 1.45 * (1.0 - q * q)
            p_lo = vault_pt(s, q, -drop)
            if prev_hi is not None:
                b.tube(mat_arch, prev_hi, p_hi, r_chord, tube_segs)
                if is_primary and not phone and abs(q) < 0.96:
                    b.tube("steel_structural", prev_lo, p_lo, 0.085, 5)
            if is_primary and not phone and i % 2 == 0 and 0 < i < arch_steps:
                b.tube("steel_structural", p_lo, p_hi, 0.068, 5)
                b.box("steel_structural", p_hi, (0.52, 0.52, 0.20), bevel=0.02)
            prev_hi, prev_lo = p_hi, p_lo

    for s_portal in (-20.5, 20.5):
        for i in range(arch_steps):
            q0, q1 = -1.0 + 2.0 * i / arch_steps, -1.0 + 2.0 * (i + 1) / arch_steps
            b.tube("steel_structural", vault_pt(s_portal, q0, -0.30), vault_pt(s_portal, q1, -0.30), 0.52, 8)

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

    # Outer vault columns stand strictly outside all live tracks (|off| >= 35.2 m).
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


def build_upper_stadtbahn(col: bpy.types.Collection, mats: dict[str, bpy.types.Material], phone: bool = False) -> list[bpy.types.Object]:
    bucket = MeshBucket(col, mats)
    _build_curved_barrel_vault(bucket, phone)
    build_track_deck(bucket, phone)
    return bucket.finalize("Upper", uv_tile_m=2.4)
