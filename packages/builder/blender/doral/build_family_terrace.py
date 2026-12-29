"""Build, render (Cycles Metal GPU), bake AO, and export the PnP-solved G20 Family Photo Terrace & South Clubhouse.

Matched via 16-point PnP camera solve (RMS 4.68 px @ 1280x720, terrace-spec.json) to the photo:
  - Camera low on the right (pos=(4.751,-8.282,2.250), yaw=-20.30 deg, pitch=+0.92 deg, roll=+0.34 deg, lens=24.67mm)
  - Flared 6-step red-carpeted ceremonial staircase angled across the frame, smooth velvet carpet with crisp step
    risers and gentle cloth folds (zero water-wave bump), sweeping curved ornate wrought-iron railings left & right
  - Models' official g20-letters GLB (flat front, sharp edges, equal-height G-2-0, dark navy MIAMI 2026 base) at the
    foot of the stairs and mounted on the twin boxwood hedges
  - Long, low, TWO-storey warm cream South Clubhouse partly in soft bounce shade (west-southwest sun):
      * Flat 2-storey left wing with giant-order tall cream pillars, recessed 2nd-floor balcony balustrade, flat roof rail
      * Single curved Crystal Ballroom balcony on the right (center=(7.08,29.23), R=17.26m) with ~40 dense national flags
        and one low curved rotunda drum behind the flags (top cornice z=9.72m), then open sky
  - Real sibling assets: nature's leaf-card doral-hedge, date-palm & date-palm-b, models' cast-iron-lamp,
    yellow-tinted garden-umbrella cluster on left, and classical limestone bowl overflowing with red poinsettias.

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_family_terrace.py
"""

from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import json
import math
from materials import build_doral_materials, make_scanned_material
from mathutils import Matrix, Vector
from terrace_fittings import (
    BLEND_OUT, CAM_LENS, CAM_PITCH, CAM_POS, CAM_ROLL,
    CAM_YAW, PARTS_ROOT, RENDERS_DIR, Z_TOP, _build_curved_wrought_rail,
    _import_glb_into,
)
from terrace_geometry import _build_family_terrace_geometry, _setup_shaded_cream_miami_lighting
from terrace_export import _configure_cycles, _export_terrace_glbs


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    def _folded_velvet_carpet() -> bpy.types.Material:
        # Smooth plush scarlet event carpet with ultra-subtle soft cloth pile variation (no stripes, no water-wave bump.)
        m = bpy.data.materials.new("Terrace_Scarlet_Carpet")
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        b.inputs["Roughness"].default_value = 0.94
        if "Specular IOR Level" in b.inputs:
            b.inputs["Specular IOR Level"].default_value = 0.06
        if "Sheen Weight" in b.inputs:
            b.inputs["Sheen Weight"].default_value = 0.0
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n_soft = nt.nodes.new("ShaderNodeTexNoise")
        n_soft.inputs["Scale"].default_value = 0.45
        n_soft.inputs["Detail"].default_value = 3.0
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.25
        ramp.color_ramp.elements[0].color = (0.20, 0.0005, 0.0008, 1.0)
        ramp.color_ramp.elements[1].position = 0.78
        ramp.color_ramp.elements[1].color = (0.27, 0.0012, 0.0016, 1.0)
        nt.links.new(tc.outputs["Object"], n_soft.inputs["Vector"])
        nt.links.new(n_soft.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
        n_grain = nt.nodes.new("ShaderNodeTexNoise")
        n_grain.inputs["Scale"].default_value = 220.0
        n_grain.inputs["Detail"].default_value = 6.0
        bmp = nt.nodes.new("ShaderNodeBump")
        bmp.inputs["Strength"].default_value = 0.025
        bmp.inputs["Distance"].default_value = 0.004
        nt.links.new(tc.outputs["Object"], n_grain.inputs["Vector"])
        nt.links.new(n_grain.outputs["Fac"], bmp.inputs["Height"])
        nt.links.new(bmp.outputs["Normal"], b.inputs["Normal"])
        return m

    def _solid_mat(name: str, rgb: tuple[float, float, float], rough: float, bump_s: float = 0.0, bump_str: float = 0.0, metal: float = 0.0) -> bpy.types.Material:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*rgb, 1.0)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        if "Sheen Weight" in b.inputs:
            b.inputs["Sheen Weight"].default_value = 0.0
        if bump_s > 0.0:
            ns = nt.nodes.new("ShaderNodeTexNoise")
            ns.inputs["Scale"].default_value = bump_s
            ns.inputs["Detail"].default_value = 5.0
            bmp = nt.nodes.new("ShaderNodeBump")
            bmp.inputs["Strength"].default_value = bump_str
            bmp.inputs["Distance"].default_value = 0.012
            nt.links.new(ns.outputs["Fac"], bmp.inputs["Height"])
            nt.links.new(bmp.outputs["Normal"], b.inputs["Normal"])
        return m

    mats = build_doral_materials()
    mats["scarlet_carpet"] = _folded_velvet_carpet()
    mats["scarlet_riser"] = _solid_mat("Terrace_Scarlet_Carpet_Riser", (0.14, 0.0005, 0.0007), 0.94, 180.0, 0.025)
    # Real Poly Haven scanned sunlit Florida warm champagne-cream stucco & limestone trim (NEVER flat grey.)
    mats["cream_stucco"] = make_scanned_material(
        "Terrace_Cream_Stucco", "beige_wall_001", scale=0.35, tint=(0.92, 0.80, 0.62), tint_mix=0.80,
        rough_scale=0.80, rough_bias=0.14, normal_strength=0.25, macro_var=0.02, ao_strength=0.18,
    )
    mats["cream_trim"] = make_scanned_material(
        "Terrace_Cream_Trim", "white_plaster_02", scale=0.45, tint=(0.95, 0.85, 0.69), tint_mix=0.84,
        rough_scale=0.72, rough_bias=0.12, normal_strength=0.16, macro_var=0.02, ao_strength=0.15,
    )
    mats["gallery_wall_warm"] = _solid_mat("Terrace_Gallery_Wall_Warm", (0.36, 0.31, 0.25), 0.86)
    mats["gallery_door_glow"] = _solid_mat("Terrace_Gallery_Door_Glow", (0.22, 0.17, 0.14), 0.18, metal=0.14)
    bs_gd = next(n for n in mats["gallery_door_glow"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if "Emission Strength" in bs_gd.inputs:
        bs_gd.inputs["Emission Color"].default_value = (1.0, 0.84, 0.62, 1.0)
        bs_gd.inputs["Emission Strength"].default_value = 0.14
    mats["sky_glass"] = _solid_mat("Terrace_Sky_Glass", (0.44, 0.62, 0.80), 0.06, metal=0.36)
    mats["green_screen"] = _solid_mat("Terrace_Green_Screen", (0.045, 0.105, 0.055), 0.82)
    mats["poinsettia_red"] = _solid_mat("Terrace_Poinsettia_Red", (0.48, 0.004, 0.006), 0.54, 30.0, 0.12)
    mats["poinsettia_leaf"] = _solid_mat("Terrace_Poinsettia_Leaf", (0.025, 0.078, 0.018), 0.78, 30.0, 0.14)

    col = bpy.data.collections.new("Venue_FamilyTerrace")
    scene.collection.children.link(col)
    _build_family_terrace_geometry(col, mats)
    _setup_shaded_cream_miami_lighting(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT}")

    # Exact 16-point PnP solved camera from terrace-spec.json (RMS 4.68 px @ 1280x720.)
    _configure_cycles(scene, samples=int(os.environ.get("SAMPLES", "72")))
    if os.environ.get("RENDER_CYCLES") == "1" or os.environ.get("RENDER_ONLY") == "1":
        proof_col = bpy.data.collections.new("Proof_Palms")
        scene.collection.children.link(proof_col)
        _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "date-palm", "date-palm-near.glb"), (-8.6, 8.8, Z_TOP), yaw=0.25, scale=(1.15, 1.15, 1.15))
        _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "date-palm-b", "date-palm-b-near.glb"), (-22.0, 11.5, Z_TOP), yaw=1.8, scale=(0.62, 0.62, 0.62))
        _import_glb_into(proof_col, os.path.join(PARTS_ROOT, "date-palm-b", "date-palm-b-near.glb"), (6.8, -1.6, Z_TOP + 0.6), yaw=2.2, scale=(1.05, 1.05, 1.05))
        cd = bpy.data.cameras.new("Cam_Family_Photo")
        cd.lens = CAM_LENS
        cd.sensor_width = 36.0
        co = bpy.data.objects.new("Cam_Family_Photo", cd)
        co.location = CAM_POS
        cyw, syw = math.cos(CAM_YAW), math.sin(CAM_YAW)
        cp, sp = math.cos(CAM_PITCH), math.sin(CAM_PITCH)
        cr, sr = math.cos(CAM_ROLL), math.sin(CAM_ROLL)
        fwd = Vector((syw * cp, cyw * cp, sp))
        r0 = Vector((cyw, -syw, 0.0))
        u0 = r0.cross(fwd)
        right = r0 * cr + u0 * sr
        up = -r0 * sr + u0 * cr
        rot_m = Matrix((
            (right.x, up.x, -fwd.x, 0.0),
            (right.y, up.y, -fwd.y, 0.0),
            (right.z, up.z, -fwd.z, 0.0),
            (0.0, 0.0, 0.0, 1.0),
        ))
        co.rotation_euler = rot_m.to_euler()
        scene.collection.objects.link(co)
        scene.camera = co
        out_img = os.path.join(RENDERS_DIR, "family-terrace-cycles.png")
        scene.render.filepath = out_img
        bpy.ops.render.render(write_still=True)
        print("RENDERED", out_img)
        for o in list(proof_col.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(proof_col)

    if os.environ.get("RENDER_ONLY") == "1":
        return

    info = _export_terrace_glbs(col)
    print("TERRACE_EXPORT_DONE", json.dumps(info["lods"]))


if __name__ == "__main__":
    main()
