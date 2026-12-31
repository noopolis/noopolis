"""Terrace geometry for Doral."""
from __future__ import annotations
import bmesh
import bpy
import math
import os
from classical_parts import _box_bm, _link
from mathutils import Vector
from terrace_fittings import (
    HDRI_EXR, PARTS_ROOT, RCX, RCY, R_BAL,
    Z_BAL2, Z_TOP, _add_poinsettia_bowl, _build_curved_wrought_rail, _import_glb_into,
)
from terrace_clubhouse import _build_south_clubhouse_and_rotunda


def _build_family_terrace_geometry(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> None:
    """Build flared 6-step red-carpet staircase, cheek walls, curved baroque iron rails, flower bowls,
    models' official g20-letters, real leaf hedges, lamp posts, yellow umbrellas, and PnP-matched South Clubhouse.
    """
    bm = bmesh.new()
    # 1. Broad lush dark-red velvet carpeted arrival forecourt with SOFT PHYSICAL CLOTH FOLDS (not a flat red sheet.)
    nx_c, ny_c = 44, 24
    c_grid = []
    for iy in range(ny_c + 1):
        vy = iy / ny_c
        yc = -12.5 + vy * 12.6
        row = []
        for ix in range(nx_c + 1):
            ux = ix / nx_c
            xc = -11.5 + ux * 23.0
            # Soft natural velvet carpet undulations & gentle diagonal footstep/runner creases.
            fold_z = (
                0.011 * math.sin(xc * 1.15 + yc * 0.75) * math.cos(yc * 0.65 - xc * 0.40)
                + 0.007 * math.sin(xc * 2.4 - yc * 1.8)
                + 0.004 * math.cos(xc * 4.2 + yc * 2.9)
            )
            row.append(bm.verts.new((xc, yc, 0.015 + fold_z)))
        c_grid.append(row)
    for iy in range(ny_c):
        for ix in range(nx_c):
            fc = bm.faces.new((c_grid[iy][ix], c_grid[iy][ix + 1], c_grid[iy + 1][ix + 1], c_grid[iy + 1][ix]))
            fc.material_index = 0
            fc.smooth = True

    # 2. Flared 6-step ceremonial staircase with CLEAN smooth draped scarlet carpet (no dark blotches.)
    n_steps = 6
    step_h = Z_TOP / n_steps
    n_sx = 24
    for i in range(n_steps):
        t0, t1 = i / n_steps, (i + 1) / n_steps
        xL = -6.95 + t0 * (-5.90 - (-6.95))
        xR = 6.45 + t0 * (4.66 - 6.45)
        y0 = t0 * 2.35
        y1 = t1 * 2.35 + 0.015
        z0 = i * step_h
        z1 = (i + 1) * step_h
        rb, rt, tb = [], [], []
        for ix in range(n_sx + 1):
            u = ix / n_sx
            xs = xL + u * (xR - xL)
            # Subtle organic carpet runner ripple without jagged folds that cause dark blotches
            fold_y = 0.005 * math.sin(xs * 1.8 + i * 1.2)
            fold_z = 0.004 * math.sin(xs * 1.6 - i * 1.0)
            rb.append(bm.verts.new((xs, y0 + fold_y * 0.5, z0)))
            rt.append(bm.verts.new((xs, y0 + fold_y, z1 + fold_z * 0.5)))
            tb.append(bm.verts.new((xs, y1, z1 + fold_z)))
        for ix in range(n_sx):
            fr = bm.faces.new((rb[ix], rb[ix + 1], rt[ix + 1], rt[ix]))
            fr.material_index = 5
            fr.smooth = False
            ft = bm.faces.new((rt[ix], rt[ix + 1], tb[ix + 1], tb[ix]))
            ft.material_index = 0
            ft.smooth = False
        _box_bm(bm, (xR - xL) - 0.05, (y1 - y0) - 0.03, z1 - 0.015, (0.5 * (xL + xR), 0.5 * (y0 + y1) + 0.02, (z1 - 0.015) * 0.5), mat_idx=2)

    # Upper red-carpet landing cleanly 3.5cm above sunlit cream terrace deck (no coplanar bake Z-fighting.)
    _box_bm(bm, 54.0, 28.0, Z_TOP - 0.06, (-2.0, 16.3, (Z_TOP - 0.06) * 0.5), mat_idx=2)
    _box_bm(bm, 11.4, 9.5, 0.04, (-0.6, 7.1, Z_TOP + 0.005), mat_idx=0, bevel=0.006)

    # 3. Smooth continuous sloped white cheek walls cleanly BEHIND both curved iron rails + right-edge poinsettia bowl.
    def _add_sloped_cheek(p_a: tuple[float, float], p_b: tuple[float, float], h_a: float, h_b: float, thick: float, out_sign: float) -> None:
        dx, dy = p_b[0] - p_a[0], p_b[1] - p_a[1]
        L = math.hypot(dx, dy)
        # Outward normal pointing away from the stairs
        nx, ny = (dy / L) * out_sign, (-dx / L) * out_sign
        v0 = bm.verts.new((p_a[0], p_a[1], 0.0))
        v1 = bm.verts.new((p_b[0], p_b[1], 0.0))
        v2 = bm.verts.new((p_b[0], p_b[1], h_b))
        v3 = bm.verts.new((p_a[0], p_a[1], h_a))
        v4 = bm.verts.new((p_a[0] + nx * thick, p_a[1] + ny * thick, 0.0))
        v5 = bm.verts.new((p_b[0] + nx * thick, p_b[1] + ny * thick, 0.0))
        v6 = bm.verts.new((p_b[0] + nx * thick, p_b[1] + ny * thick, h_b))
        v7 = bm.verts.new((p_a[0] + nx * thick, p_a[1] + ny * thick, h_a))
        for quad in [(v0, v1, v2, v3), (v5, v4, v7, v6), (v3, v2, v6, v7), (v4, v0, v3, v7), (v1, v5, v6, v2)]:
            f = bm.faces.new(quad)
            f.material_index = 1

    # Right smooth sloped cheek wall sitting cleanly OUTSIDE right iron rail + exact ray-solved right-edge poinsettia urn.
    _add_sloped_cheek((6.68, -0.05), (4.92, 2.38), 1.02, 1.85, 0.45, out_sign=1.0)
    _box_bm(bm, 4.5, 0.55, 1.32, (8.9, 0.15, 0.66), mat_idx=1, bevel=0.02)
    _box_bm(bm, 0.88, 0.88, 1.84, (7.02, -0.35, 0.92), mat_idx=1, bevel=0.02)
    _add_poinsettia_bowl(bm, 7.00, -0.35, 1.84, m_stone=1, m_red=4, m_leaf=3)

    # Left smooth sloped cheek wall cleanly OUTSIDE (-0.18m left of) the left iron rail + horizontal retaining wall
    _add_sloped_cheek((-7.18, 0.48), (-6.12, 2.60), 1.02, 1.82, 0.45, out_sign=-1.0)
    _box_bm(bm, 9.5, 0.55, 1.28, (-11.9, 1.40, 0.64), mat_idx=1, bevel=0.02)

    mesh = bpy.data.meshes.new("Family_Terrace_Stairs_And_Walls")
    bm.to_mesh(mesh)
    bm.free()
    for _m in [mats["scarlet_carpet"], mats["cream_trim"], mats["travertine"], mats["poinsettia_leaf"], mats["poinsettia_red"], mats["scarlet_riser"]]:
        mesh.materials.append(_m)
    _link(bpy.data.objects.new("Family_Terrace_Stairs_And_Walls", mesh), col)

    # 4. Sweeping curved ornate wrought-iron scrollwork balustrades on exact PnP rail posts + far-left cheek finial post.
    _build_curved_wrought_rail(col, "Terrace_Wrought_Rail_R", Vector((6.45, 0.0, 0.0)), Vector((4.66, 2.22, 0.98)), 1.06, mats)
    _build_curved_wrought_rail(col, "Terrace_Wrought_Rail_L", Vector((-6.95, 0.48, 0.0)), Vector((-5.90, 2.55, 0.98)), 1.04, mats)
    _build_curved_wrought_rail(col, "Terrace_Wrought_Post_FarL", Vector((-8.65, 0.52, 0.0)), Vector((-8.55, 0.54, 0.0)), 1.04, mats)

    # 5. Models' official G20 MIAMI 2026 letters with rich glowing burnt copper-orange gold & vivid crimson-red swoosh.
    wave_groove_mat = bpy.data.materials.new("G20_WaveRed_Groove")
    wave_groove_mat.use_nodes = True
    wg_bs = wave_groove_mat.node_tree.nodes["Principled BSDF"]
    wg_bs.inputs["Base Color"].default_value = (0.20, 0.002, 0.002, 1.0)
    wg_bs.inputs["Roughness"].default_value = 0.55

    def _style_g20_metal_swoosh(objs_g: list[bpy.types.Object]) -> None:
        for o in objs_g:
            if o.type != "MESH":
                continue
            if "wave_white" in o.name.lower():
                o.data.materials.clear()
                o.data.materials.append(wave_groove_mat)
                continue
            for m in o.data.materials:
                if not m or not m.use_nodes:
                    continue
                bs = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if not bs:
                    continue
                low = m.name.lower()
                if "gold" in low or "ring" in low:
                    bs.inputs["Base Color"].default_value = (0.94, 0.22, 0.015, 1.0)
                    bs.inputs["Metallic"].default_value = 0.42
                    bs.inputs["Roughness"].default_value = 0.28
                elif "wave" in low or "red" in low:
                    bs.inputs["Base Color"].default_value = (0.86, 0.004, 0.003, 1.0)
                    bs.inputs["Metallic"].default_value = 0.0
                    bs.inputs["Roughness"].default_value = 0.42

    g20_near = os.path.join(PARTS_ROOT, "g20-letters", "g20-letters-near.glb")
    g20_mid = os.path.join(PARTS_ROOT, "g20-letters", "g20-letters-middle.glb")
    _style_g20_metal_swoosh(_import_glb_into(col, g20_near, (-0.78, -1.82, 0.0), yaw=0.0, scale=(0.71, 0.71, 0.71)))
    _style_g20_metal_swoosh(_import_glb_into(col, g20_mid, (5.96, 2.60, 1.81), yaw=math.radians(-16.0), scale=(0.58, 0.58, 0.58)))
    _style_g20_metal_swoosh(_import_glb_into(col, g20_mid, (-7.85, 3.65, 1.56), yaw=math.radians(8.0), scale=(0.56, 0.56, 0.56)))

    # 6. Build exact PnP-matched low 2-storey South Clubhouse & single curved Crystal Ballroom flag balcony.
    _build_south_clubhouse_and_rotunda(col, mats)

    # 7. Real sibling leaf hedges with sunlit top crown + deep shaded leaves (matches photo p10/50/90!), lamp & umbrellas.
    hedge_glb = os.path.join(PARTS_ROOT, "doral-hedge", "doral-hedge-near.glb")
    _import_glb_into(col, hedge_glb, (6.05, 3.45, Z_TOP), yaw=math.radians(-16.0), scale=(1.18, 0.85, 1.16), hedge_palette=True)
    _import_glb_into(col, hedge_glb, (-8.10, 4.35, Z_TOP), yaw=math.radians(4.0), scale=(1.15, 0.85, 1.05), hedge_palette=True)
    _import_glb_into(col, hedge_glb, (-13.5, 4.55, Z_TOP), yaw=0.0, scale=(1.22, 0.85, 0.92), hedge_palette=True)
    _import_glb_into(col, hedge_glb, (-11.6, 1.95, Z_TOP - 0.14), yaw=0.0, scale=(1.58, 0.76, 0.64), hedge_palette=True)

    lamp_glb = os.path.join(PARTS_ROOT, "cast-iron-lamp", "cast-iron-lamp-near.glb")
    _import_glb_into(col, lamp_glb, (-14.2, 7.6, Z_TOP), yaw=0.2, scale=(1.15, 1.15, 1.15))

    umb_glb = os.path.join(PARTS_ROOT, "garden-umbrella", "garden-umbrella-near.glb")
    yellow_canopy = (0.88, 0.72, 0.24)
    _import_glb_into(col, umb_glb, (-15.2, 6.2, Z_TOP), yaw=0.2, scale=(1.15, 1.15, 1.15), tint_canopy=yellow_canopy)
    _import_glb_into(col, umb_glb, (-18.4, 5.4, Z_TOP), yaw=0.9, scale=(1.12, 1.12, 1.12), tint_canopy=yellow_canopy)


def _setup_shaded_cream_miami_lighting(scene: bpy.types.Scene) -> None:
    """Bright sunlit Miami morning sky + warm front-angled sun matching the photo:
    South Clubhouse glows warm sunlit Florida cream (~200-220) while recessed colonnade stays in deep cool shade!
    """
    world = bpy.data.worlds.new("Terrace_Miami_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.85
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    if os.path.exists(HDRI_EXR):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(HDRI_EXR, check_existing=True)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(155.0))
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])

    # Warm front-angled Miami sun shining ONTO the +Y South Clubhouse facade (warm champagne cream + crisp deep gallery shade.)
    sun_d = bpy.data.lights.new("Miami_Raking_Sun", type="SUN")
    sun_d.energy = 4.4
    sun_d.color = (1.0, 0.90, 0.74)
    sun_d.angle = math.radians(2.2)
    sun_o = bpy.data.objects.new("Miami_Raking_Sun", sun_d)
    sun_o.rotation_euler = Vector((0.34, 0.64, -0.68)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun_o)

    # Restrained interior gallery lights so recessed colonnade reads in deep realistic shade behind sunlit columns.
    for gx in (-20.0, -13.0, -6.0):
        for gz in (Z_TOP + 2.35, Z_BAL2 + 1.95):
            ld = bpy.data.lights.new(f"GalLamp_W_{int(gx)}_{int(gz)}", type="POINT")
            ld.energy = 24.0
            ld.color = (1.0, 0.84, 0.62)
            ld.shadow_soft_size = 0.65
            lo = bpy.data.objects.new(f"GalLamp_W_{int(gx)}_{int(gz)}", ld)
            lo.location = (gx, 16.8, gz)
            scene.collection.objects.link(lo)
    for k in range(5):
        a = math.radians(-122.0) + (k / 4.0) * math.radians(52.0)
        for gz in (Z_TOP + 2.35, Z_BAL2 + 1.95):
            ld = bpy.data.lights.new(f"GalLamp_R_{k}_{int(gz)}", type="POINT")
            ld.energy = 28.0
            ld.color = (1.0, 0.86, 0.66)
            ld.shadow_soft_size = 0.65
            lo = bpy.data.objects.new(f"GalLamp_R_{k}_{int(gz)}", ld)
            lo.location = (RCX + math.cos(a) * (R_BAL - 1.9), RCY + math.sin(a) * (R_BAL - 1.9), gz)
            scene.collection.objects.link(lo)
