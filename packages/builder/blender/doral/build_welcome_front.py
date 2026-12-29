"""Build, render (Cycles Metal GPU), bake AO, and export the G20 Welcome Spot Architecture (venue-welcome-front).

Matched to 5 cm from the arrival photos and the garden photo (solved arrival camera from welcome-spec.json):
  - Warm Florida cream colonnade front (#f0e2c6 measured on the photos):
      * Square molded cream piers + fluted Corinthian columns on travertine plinths (bay width 5.20m)
      * 5cm-accurate white commercial French double glass doors (1.92m pair = two 0.96x2.46m leaves, crisp white stiles/rails,
        0.24m kickplate, paired gleaming polished brass vertical pull handles + backplates at z=1.80m!)
      * Flanking tall side windows (1.05m wide, white horizontal low mid-rail at z=1.27m) + continuous upper transoms (top z=3.85m)
      * Deep shaded porch ceiling (z=4.28m) with dark bronze/walnut 5-blade tropical ceiling fans centered per bay (z=3.92m)
      * Warm sunlit cream interior ballroom behind the glass with pale draped curtains & golden chandelier sconces
  - Wide 5-riser red-carpeted ceremonial steps (width 9.20m, y=7.80..9.70m, rise 0.75m)
  - Ornate black wrought-iron railings left & right with baroque S/C-curls, brass accents & spherical finials

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_welcome_front.py
"""

from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import json
from build_family_terrace import _import_glb_into
from materials import build_doral_materials, make_emissive, make_metal, make_scanned_material
from mathutils import Vector
from welcome_fittings import BLEND_OUT, PARTS_ROOT, RENDERS_DIR, SUN_TO, TEX_CACHE
from welcome_facade import _build_welcome_front_geometry
from welcome_lighting import _configure_cycles, _prepare_tinted_scan, _setup_welcome_lighting
from welcome_export import _export_welcome_glbs


def _prepare_proof_foreground(scene: bpy.types.Scene) -> bpy.types.Collection:
    """Import real sibling assets (garden, G20 letters, fountain + courtyard palms for glass reflections) for Cycles ground truth."""
    proof_col = bpy.data.collections.new("Proof_Foreground")
    scene.collection.children.link(proof_col)

    # 1. Garden (plants untouched; only lift carpet to arrival-photo sunlit scarlet + dark soil border)
    g_objs = _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "welcome-ground-garden", "welcome-ground-garden-near.glb"), (0.0, 0.0, 0.0), yaw=0.0, scale=(1.0, 1.0, 1.0))
    for o in g_objs:
        if o.type != "MESH":
            continue
        for m in o.data.materials:
            if not m or not m.use_nodes:
                continue
            low = m.name.lower()
            bs = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bs:
                continue
            if "kerb" in low or "mulch" in low or "travertine" in low:
                for lk in list(bs.inputs["Base Color"].links):
                    m.node_tree.links.remove(lk)
                bs.inputs["Base Color"].default_value = (0.045, 0.032, 0.022, 1.0)
                bs.inputs["Roughness"].default_value = 0.95
            elif "carpet" in low:
                # Real woven fabric scan with near-no grazing Fresnel specular -> exact arrival-photo sunlit scarlet carpet (~120).
                c_scan = make_scanned_material(
                    "Welcome_Foreground_Woven_Carpet", "fabric_pattern_07",
                    scale=3.4, tint=(0.48, 0.0022, 0.0022), tint_mix=0.96,
                    rough_scale=0.94, rough_bias=0.05, normal_strength=0.45, macro_var=0.05, ao_strength=0.22,
                )
                cb = next(n for n in c_scan.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                if "Specular IOR Level" in cb.inputs:
                    cb.inputs["Specular IOR Level"].default_value = 0.015
                if "Sheen Weight" in cb.inputs:
                    cb.inputs["Sheen Weight"].default_value = 0.0
                o.data.materials[list(o.data.materials).index(m)] = c_scan

    # 2. G20 letters: satin warm champagne-gold + vivid crimson-red swoosh + dark crimson grooves
    wg_mat = bpy.data.materials.new("G20_WaveRed_Groove_W")
    wg_mat.use_nodes = True
    wg_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.18, 0.004, 0.004, 1.0)
    wg_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
    l_objs = _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "g20-letters", "g20-letters-near.glb"), (-1.85, 3.05, 0.56), yaw=0.0, scale=(0.66, 0.66, 0.66))
    for o in l_objs:
        if o.type != "MESH":
            continue
        if "wave_white" in o.name.lower():
            o.data.materials.clear()
            o.data.materials.append(wg_mat)
            continue
        for m in o.data.materials:
            if not m or not m.use_nodes:
                continue
            bs = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bs:
                continue
            low = m.name.lower()
            if "gold" in low or "ring" in low:
                bs.inputs["Base Color"].default_value = (0.98, 0.80, 0.24, 1.0)
                bs.inputs["Metallic"].default_value = 0.86
                bs.inputs["Roughness"].default_value = 0.20
            elif "wave" in low or "red" in low:
                bs.inputs["Base Color"].default_value = (0.72, 0.004, 0.003, 1.0)
                bs.inputs["Metallic"].default_value = 0.0
                bs.inputs["Roughness"].default_value = 0.42
                if "Specular IOR Level" in bs.inputs:
                    bs.inputs["Specular IOR Level"].default_value = 0.04

    # 3. Fountain: fix inverted normals & UV-less broken normalMap -> crisp weathered light-grey limestone PBR scan.
    limestone_mat = make_scanned_material(
        "Welcome_Fountain_Limestone_Scan", "pavement_02",
        scale=0.85, tint=(0.76, 0.75, 0.71), tint_mix=0.68,
        rough_scale=0.72, rough_bias=0.14, normal_strength=0.28, macro_var=0.06, ao_strength=0.25,
    )
    spray_mat = bpy.data.materials.new("Welcome_Fountain_Spray")
    spray_mat.use_nodes = True
    sb = spray_mat.node_tree.nodes["Principled BSDF"]
    sb.inputs["Base Color"].default_value = (0.94, 0.96, 0.98, 1.0)
    sb.inputs["Roughness"].default_value = 0.12
    sb.inputs["Alpha"].default_value = 0.62
    f_objs = _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "horse-fountain", "horse-fountain-near.glb"), (-1.42, 6.05, 0.36), yaw=0.0, scale=(1.04, 1.04, 1.04))
    for o in f_objs:
        if o.type != "MESH":
            continue
        if "stream" in o.name.lower() or "drop" in o.name.lower():
            o.data.materials.clear()
            o.data.materials.append(spray_mat)
        elif "poolwater" in o.name.lower():
            continue
        else:
            bm_f = bmesh.new()
            bm_f.from_mesh(o.data)
            bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
            bm_f.to_mesh(o.data)
            bm_f.free()
            o.data.materials.clear()
            o.data.materials.append(limestone_mat)

    # 4. Real Doral courtyard palms STRICTLY BEHIND the camera (y < -18.5m!) so they NEVER block lens or cast shadow on pillar,
    #    yet reflect vivid sky-framed palm fronds cleanly inside every French door glass pane.
    palm_a = os.path.join(PARTS_ROOT, "date-palm", "date-palm-near.glb")
    palm_b = os.path.join(PARTS_ROOT, "royal-palm-a", "royal-palm-a-mid.glb")
    for px, py, sc, yw, pth in [
        (-8.5, -19.5, 1.35, 0.4, palm_a),
        (7.5, -19.0, 1.30, 1.9, palm_a),
        (-2.5, -23.5, 1.45, 0.9, palm_b),
        (4.2, -22.5, 1.40, 2.4, palm_b),
        (-13.0, -21.0, 1.35, 1.3, palm_b),
        (13.5, -21.0, 1.35, 0.6, palm_b),
    ]:
        if os.path.exists(pth):
            _import_glb_into(proof_col, pth, (px, py, 0.0), yaw=yw, scale=(sc, sc, sc))

    return proof_col


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    mats = build_doral_materials()
    # Real Poly Haven CC0 PBR material scans at true physical size (no flat colors.)
    mats["sunlit_pillar"] = make_scanned_material(
        "Welcome_Sunlit_Pillar", "white_plaster_02",
        scale=0.45, tint=(1.0, 0.96, 0.84), tint_mix=0.82,
        rough_scale=0.72, rough_bias=0.14, normal_strength=0.35, macro_var=0.05, ao_strength=0.16,
    )
    mats["cream_stucco"] = make_scanned_material(
        "Welcome_Cream_Stucco", "beige_wall_001",
        scale=0.38, tint=(0.88, 0.79, 0.66), tint_mix=0.66,
        rough_scale=0.78, rough_bias=0.12, normal_strength=0.45, macro_var=0.07, ao_strength=0.26,
    )
    mats["cream_trim"] = make_scanned_material(
        "Welcome_Cream_Trim", "white_plaster_02",
        scale=0.50, tint=(0.90, 0.83, 0.70), tint_mix=0.70,
        rough_scale=0.68, rough_bias=0.12, normal_strength=0.30, macro_var=0.05, ao_strength=0.24,
    )
    mats["travertine"] = make_scanned_material(
        "Welcome_Travertine", "marble_01",
        scale=0.55, tint=(0.86, 0.80, 0.68), tint_mix=0.65,
        rough_scale=0.55, rough_bias=0.12, normal_strength=0.30, macro_var=0.05, ao_strength=0.24,
    )
    mats["porch_soffit"] = make_scanned_material(
        "Welcome_Porch_Soffit", "white_plaster_02",
        scale=0.40, tint=(0.66, 0.54, 0.44), tint_mix=0.78,
        rough_scale=0.85, rough_bias=0.08, normal_strength=0.20, macro_var=0.04, ao_strength=0.22,
    )
    mats["door_white"] = make_scanned_material(
        "Welcome_Door_White", "white_plaster_02",
        scale=0.90, tint=(0.94, 0.91, 0.87), tint_mix=0.88,
        rough_scale=0.32, rough_bias=0.14, normal_strength=0.08, macro_var=0.02, ao_strength=0.14,
    )
    mats["scarlet_carpet"] = make_scanned_material(
        "Welcome_Scarlet_Carpet", "fabric_pattern_07",
        scale=3.2, tint=(0.48, 0.0012, 0.0010), tint_mix=0.96,
        rough_scale=0.94, rough_bias=0.05, normal_strength=0.55, macro_var=0.06, ao_strength=0.28,
    )
    sc_b = next(n for n in mats["scarlet_carpet"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Specular IOR Level" in sc_b.inputs:
        sc_b.inputs["Specular IOR Level"].default_value = 0.015
    if "Sheen Weight" in sc_b.inputs:
        sc_b.inputs["Sheen Weight"].default_value = 0.0
    mats["green_edge"] = make_scanned_material(
        "Welcome_Green_Edge", "fabric_pattern_07",
        scale=2.5, tint=(0.035, 0.085, 0.025), tint_mix=0.88,
        rough_scale=0.90, rough_bias=0.06, normal_strength=0.30, macro_var=0.05, ao_strength=0.20,
    )
    mats["interior_cream"] = make_scanned_material(
        "Welcome_Interior_Cream", "white_plaster_02",
        scale=0.40, tint=(0.030, 0.028, 0.024), tint_mix=0.92,
        rough_scale=0.85, rough_bias=0.08, normal_strength=0.10, macro_var=0.02, ao_strength=0.20,
    )
    mats["interior_curtain"] = make_scanned_material(
        "Welcome_Interior_Curtain", "fabric_pattern_07",
        scale=2.0, tint=(0.065, 0.058, 0.050), tint_mix=0.88,
        rough_scale=0.85, rough_bias=0.06, normal_strength=0.25, macro_var=0.02, ao_strength=0.20,
    )
    mats["warm_glow"] = make_emissive("Welcome_Warm_Glow", (1.0, 0.82, 0.56), strength=1.8)
    mats["fan_bronze"] = make_metal("Welcome_Fan_Bronze", (0.07, 0.055, 0.045), metallic=0.82, roughness=0.34)
    mats["fan_walnut"] = make_scanned_material(
        "Welcome_Fan_Walnut", "wood_table_worn",
        scale=1.2, tint=(0.05, 0.032, 0.020), tint_mix=0.80,
        rough_scale=0.42, rough_bias=0.10, normal_strength=0.25, macro_var=0.03, ao_strength=0.20,
    )
    # Physical architectural float glass: dark interior depth + crisp clear Fresnel reflections of bright sky & palms.
    dglass = bpy.data.materials.new("Welcome_Door_Glass")
    dglass.use_nodes = True
    gb = dglass.node_tree.nodes["Principled BSDF"]
    gb.inputs["Base Color"].default_value = (0.006, 0.009, 0.008, 1.0)
    gb.inputs["Roughness"].default_value = 0.015
    gb.inputs["IOR"].default_value = 1.52
    if "Specular IOR Level" in gb.inputs:
        gb.inputs["Specular IOR Level"].default_value = 0.58
    if "Transmission Weight" in gb.inputs:
        gb.inputs["Transmission Weight"].default_value = 0.14
    if "Coat Weight" in gb.inputs:
        gb.inputs["Coat Weight"].default_value = 0.65
        gb.inputs["Coat IOR"].default_value = 1.56
        gb.inputs["Coat Roughness"].default_value = 0.015
    mats["door_glass"] = dglass
    rglass = bpy.data.materials.new("Welcome_Rotunda_SkyGlass")
    rglass.use_nodes = True
    rb = rglass.node_tree.nodes["Principled BSDF"]
    rb.inputs["Base Color"].default_value = (0.065, 0.24, 0.56, 1.0)
    rb.inputs["Roughness"].default_value = 0.10
    rb.inputs["Metallic"].default_value = 0.16
    mats["rotunda_sky_glass"] = rglass
    for k_m, m_n, col_m, rgh in [
        ("garden_stone", "Welcome_Garden_Stone", (0.94, 0.90, 0.82, 1.0), 0.72),
        ("pool_coping", "Welcome_Pool_Coping", (0.50, 0.45, 0.37, 1.0), 0.68),
        ("pool_water", "Welcome_Pool_Water", (0.24, 0.58, 0.68, 1.0), 0.07),
        ("garden_stone_far", "Welcome_Garden_FarStone", (0.94, 0.90, 0.82, 1.0), 0.72),
        ("card_plants", "Welcome_Card_Plants", (0.19, 0.30, 0.078, 1.0), 0.80),
        ("hedge_tile", "Welcome_Garden_HedgeTile", (0.11, 0.19, 0.048, 1.0), 0.88),
        ("bed_tile", "Welcome_Garden_BedTile", (0.03, 0.08, 0.02, 1.0), 0.88),
        ("mulch", "Welcome_Garden_Mulch", (0.30, 0.09, 0.05, 1.0), 0.95),
        ("kerb_far", "Welcome_Kerb_Far", (0.62, 0.57, 0.48, 1.0), 0.70),
        ("mulch_far", "Welcome_Garden_MulchFar", (0.30, 0.09, 0.05, 1.0), 0.95),
        ("event_runner", "Welcome_Event_Runner", (0.76, 0.105, 0.110, 1.0), 0.95),
    ]:
        gm = bpy.data.materials.new(m_n)
        gm.use_nodes = True
        gbs = gm.node_tree.nodes["Principled BSDF"]
        gbs.inputs["Base Color"].default_value = col_m
        gbs.inputs["Roughness"].default_value = rgh
        mats[k_m] = gm

    col = bpy.data.collections.new("Venue_WelcomeFront")
    scene.collection.children.link(col)
    _build_welcome_front_geometry(col, mats)
    _setup_welcome_lighting(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT}")

    _configure_cycles(scene, samples=int(os.environ.get("SAMPLES", "96")), res=(1280, 854))
    if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
        proof_col = _prepare_proof_foreground(scene)

        if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
            # 1. Render final-quality Cycles path-traced ground truth from EXACT arrival-photo camera (identical to live Builder.)
            cd = bpy.data.cameras.new("Cam_Welcome_Arrival")
            cd.lens = 92.0
            cd.sensor_width = 36.0
            co = bpy.data.objects.new("Cam_Welcome_Arrival", cd)
            co.location = Vector((0.0, -13.40, 1.72))
            co.rotation_euler = (Vector((-0.35, 12.40, 1.48)) - co.location).to_track_quat("-Z", "Y").to_euler()
            scene.collection.objects.link(co)
            scene.camera = co
            out_img = os.path.join(RENDERS_DIR, "welcome-r7-cycles.png")
            scene.render.filepath = out_img
            bpy.ops.render.render(write_still=True)
            print("RENDERED", out_img)

        for o in list(proof_col.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(proof_col)

    if os.environ.get("RENDER_ONLY") == "1":
        return

    info = _export_welcome_glbs(col)
    print("WELCOME_EXPORT_DONE", json.dumps(info["lods"]))


if __name__ == "__main__":
    main()
