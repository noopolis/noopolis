"""Build, render (Cycles Metal GPU), and save the hyper-realistic G20 Plenary Hall (Legends Ballroom).

Matched side-by-side to the summit TV pictures:
  - Curved warm-ivory G20 MIAMI 2026 backdrop wall with sweeping warm silver-taupe ribbons, giant gold/crimson G20 crest,
    raised 3D faceted origami 5-point stars & wide-tracked raised MIAMI 2026 typography
  - Right & left embossed G20 FREEDOM 250 architectural column panels with vertical reveal grooves
  - Deeply pleated bronze-taupe ballroom curtains & 23 organic gravity-draped national flags on brass poles with gold finials
  - Warm satin walnut 39-seat oval plenary table with rounded bullnose lip, metallic trim reveal, vertical walnut apron,
    and cantilevered curved inner walnut peninsula table (matching the foreground table in the main TV view)
  - 39 smooth Subsurf-sculpted cream leather executive armchairs (leather_white PBR) + aides' row
  - Vivid royal-blue G20 nameplates (UNITED KINGDOM, CHINA, UNITED STATES, ITALY, ...), slim curved gooseneck mics with red
    LED rings, leather briefing folders + agenda pages, cobalt-blue glass Saratoga water bottles, porcelain cups on saucers
    and one white thermal tumbler.

Run headless:
  blender --background --python-exit-code 1 --python packages/builder/blender/doral/build_plenary_hall.py
"""

from __future__ import annotations
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import math
from classical_parts import _box_bm, _link
from mathutils import Vector
from plenary_real_size import (
    HALL_SCALE, behind_riser, build_press_riser, hall_point,
    lights_to_real_size, to_real_size,
)
from plenary_materials import (
    BLEND_OUT, RENDERS_DIR, SEAT_PLATE_INDICES, SEAT_START_ANGLE, _build_plenary_materials,
    _seat_angles,
)
from plenary_furniture import _build_oval_tables, _create_cream_armchair_mesh, _create_seat_props_mesh
from plenary_stage import _build_stage_wall_and_room


def _populate_seating_and_props(col: bpy.types.Collection, mats: dict[str, bpy.types.Material]) -> list[tuple[Vector, float, int]]:
    """Place all 39 smooth cream leather armchairs, aides' chairs, and tabletop summit stations along the oval."""
    chair_mesh = _create_cream_armchair_mesh(mats)
    rx, ry = 12.0, 5.8
    angles = _seat_angles(rx, ry, 39, SEAT_START_ANGLE)
    seat_records: list[tuple[Vector, float, int]] = []

    for k, a in enumerate(angles):
        ca, sa = math.cos(a), math.sin(a)
        nx, ny = ca / rx, sa / ry
        nl = math.hypot(nx, ny)
        nx /= nl
        ny /= nl
        # No second row where the press riser starts right behind the leaders
        aide = 4 <= k <= 37 and not behind_riser(HALL_SCALE * (rx * ca + nx * 2.15), HALL_SCALE * (ry * sa + ny * 2.15), 0.45)
        yaw_in = math.atan2(-ny, -nx) - math.pi / 2.0
        ox, oy = rx * ca, ry * sa

        # Leader's smooth cream leather executive armchair
        ch = bpy.data.objects.new(f"Chair_Leader_{k}", chair_mesh)
        ch.location = (ox + nx * 0.54, oy + ny * 0.54, 0.0)
        ch.rotation_euler = (0.0, 0.0, yaw_in)
        _link(ch, col)

        # Second-row aide chair + slim walnut briefing console behind side/south delegates (north stage aisle stays clear)
        if aide:
            ach = bpy.data.objects.new(f"Chair_Aide_{k}", chair_mesh)
            ach.location = (ox + nx * 2.15, oy + ny * 2.15, 0.0)
            ach.rotation_euler = (0.0, 0.0, yaw_in)
            ach.scale = (0.86, 0.86, 0.88)
            _link(ach, col)
            bm_ad = bmesh.new()
            _box_bm(bm_ad, 0.78, 0.34, 0.04, (0.0, 0.0, 0.70), mat_idx=0, bevel=0.008)
            _box_bm(bm_ad, 0.05, 0.28, 0.68, (-0.34, 0.0, 0.34), mat_idx=1)
            _box_bm(bm_ad, 0.05, 0.28, 0.68, ( 0.34, 0.0, 0.34), mat_idx=1)
            _box_bm(bm_ad, 0.26, 0.20, 0.012, (0.0, -0.02, 0.726), mat_idx=2)
            am = bpy.data.meshes.new(f"AideDesk_{k}")
            bm_ad.to_mesh(am)
            bm_ad.free()
            for _m in (mats["walnut"], mats["walnut_dark"], mats["paper_white"]):
                am.materials.append(_m)
            ado = bpy.data.objects.new(f"AideDesk_{k}", am)
            ado.location = (ox + nx * 1.56, oy + ny * 1.56, 0.0)
            ado.rotation_euler = (0.0, 0.0, yaw_in)
            _link(ado, col)

        plate_idx = SEAT_PLATE_INDICES[k % len(SEAT_PLATE_INDICES)]
        # Authentic per-seat props: UK/China/US/Turkiye (hero broadcast row) match the main TV view (seat 1 has the white tumbler,
        # clean walnut tabletop without cobalt bottles blocking faces); Italy & delegate seats match the TV pictures (2 cobalt bottles + cup).
        is_hero_north = plate_idx in (0, 1, 2, 3)
        pmesh = _create_seat_props_mesh(
            f"SeatProps_{k}",
            plate_idx,
            mats,
            with_white_tumbler=(plate_idx == 1),
            with_bottles_and_cup=(not is_hero_north),
        )
        po = bpy.data.objects.new(f"SeatProps_{k}", pmesh)
        po.location = (ox - nx * 0.54, oy - ny * 0.54, 0.75)
        po.rotation_euler = (0.0, 0.0, yaw_in)
        _link(po, col)
        seat_records.append((Vector((ox, oy, 0.75)), yaw_in, plate_idx))
    return seat_records


def _setup_warm_ballroom_lighting(scene: bpy.types.Scene) -> None:
    """Calibrated physical summit broadcast ballroom lighting (SHARED by Cycles GT & GI lightmap bake!):
      - Focused warm blush-pink overhead pool on MIAMI 2026 logo ([224,195,191] -> gentle falloff to [193,161,158] at seam!)
      - Warm rosy column wash ([192,164,159]), rich taupe pleated curtain (~106), vivid full-color KR/MX/NL flags,
        crisp white MIAMI 2026 letters, royal sapphire readable plates (~58), cream chairs (~190), dark glossy walnut (~72).
    """
    world = bpy.data.worlds.new("Plenary_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.95, 0.90, 1.0)
    bg.inputs["Strength"].default_value = 0.08

    def add_spot(name: str, loc: tuple[float, float, float], tgt: tuple[float, float, float], energy: float, rgb: tuple[float, float, float], deg: float, blend: float, rad: float = 0.65) -> None:
        ld = bpy.data.lights.new(name, type="SPOT")
        ld.energy = energy
        ld.color = rgb
        ld.spot_size = math.radians(deg)
        ld.spot_blend = blend
        ld.shadow_soft_size = rad
        lo = bpy.data.objects.new(name, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    def add_area(name: str, loc: tuple[float, float, float], tgt: tuple[float, float, float], sx: float, sy: float, energy: float, rgb: tuple[float, float, float]) -> None:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = sx, sy
        ld.energy = energy
        ld.color = rgb
        lo = bpy.data.objects.new(name, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    # 1. Wide warm blush-pink stage wash peaking at MIAMI 2026 logo (~200) and falling softly (~15%) across right half (~174).
    add_spot("GI_Logo_Spot", (-1.40, 4.45, 3.95), (-1.40, 9.00, 2.05), 1400.0, (1.0, 0.72, 0.70), 102.0, 0.92, rad=0.95)
    # 2. Gentle right-stage blush wash so wall_midR (~182) & wall_farR (~172) stay luminous pink-cream (NOT dark brown.)
    add_spot("GI_Stage_Right", (1.25, 4.55, 3.95), (1.30, 9.00, 2.05), 620.0, (1.0, 0.72, 0.70), 92.0, 0.92, rad=0.90)
    # 3. Left-wall blush fill keeping far-left bright (~192)
    add_spot("GI_Left_Wash", (-4.40, 4.65, 3.95), (-4.10, 9.00, 1.75), 760.0, (1.0, 0.74, 0.72), 86.0, 0.90, rad=0.85)
    # 4. Wide vertical G20 pillar wash (top ~170 -> mid ~162, even warm rose-cream.)
    add_spot("GI_Pillar_Spot", (3.10, 5.20, 4.15), (3.08, 8.75, 2.15), 345.0, (1.0, 0.72, 0.69), 64.0, 0.84, rad=0.60)
    # 5. Overhead delegate-row warm broadcast lights -> warm cream chairs (~190), vivid blue plates (~62) & bright walnut lip.
    for sx_s in (-1.3, 0.35, 2.0):
        add_spot(f"GI_Seat_Spot_{sx_s}", (sx_s, 5.10, 3.65), (sx_s, 6.00, 0.74), 280.0, (1.0, 0.91, 0.86), 78.0, 0.88, rad=0.65)
    # 6. Wide front press fill illuminating walnut apron (~68 with clear wood grain!), bullnose edge (~110) & crisp blue plates.
    add_area("GI_Front_Press_Fill", (0.35, 1.65, 1.48), (0.35, 5.35, 0.52), 7.2, 1.4, 150.0, (1.0, 0.88, 0.83))
    # 7. Dedicated flags & pleated taupe curtain overhead/front wash (curtain ~106 with crisp folds + vivid KR/MX/NL flags.)
    add_spot("GI_Flags_Front", (4.70, 4.65, 3.55), (4.65, 8.85, 1.85), 520.0, (1.0, 0.92, 0.89), 56.0, 0.82, rad=0.55)
    add_spot("GI_Curtain_Graze", (5.10, 7.65, 4.55), (5.10, 9.35, 2.25), 340.0, (1.0, 0.82, 0.78), 68.0, 0.84, rad=0.50)
    # 8. Soft ballroom ring fill for south/east/west delegate seats
    add_area("GI_Room_Fill", (0.0, -4.5, 4.5), (0.0, -5.0, 0.5), 14.0, 8.0, 420.0, (1.0, 0.95, 0.90))
    # 9. Key and wall wash for the south-west seats and the press riser behind them
    add_area("GI_Corner_Key", (-8.4, 0.5, 4.3), (-11.5, -2.3, 1.1), 2.6, 1.6, 55.0, (1.0, 0.90, 0.84))
    add_area("GI_Riser_Wash", (-9.6, -0.6, 4.5), (-12.8, -3.8, 1.2), 5.0, 0.8, 95.0, (1.0, 0.90, 0.84))
    # 10. The chandeliers and wall lamps light the white ceiling evenly from below
    add_area("GI_Ceiling_Up", (0.0, 0.0, 4.35), (0.0, 0.01, 5.35), 30.0, 20.0, 950.0, (1.0, 0.95, 0.89))


def _configure_cycles(scene: bpy.types.Scene, samples: int = 96) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = (dev.type == "METAL")
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.40


def _create_camera(scene: bpy.types.Scene, name: str, pos: tuple[float, float, float], target: tuple[float, float, float], lens_mm: float) -> bpy.types.Object:
    cd = bpy.data.cameras.new(name)
    cd.lens = lens_mm
    cd.sensor_width = 36.0
    cd.clip_start = 0.1
    cd.clip_end = 200.0
    co = bpy.data.objects.new(name, cd)
    co.location = hall_point(pos)
    co.rotation_euler = (hall_point(target) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co)
    return co


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    os.makedirs(RENDERS_DIR, exist_ok=True)

    mats = _build_plenary_materials()
    col = bpy.data.collections.new("Venue_PlenaryHall")
    scene.collection.children.link(col)

    _build_oval_tables(col, mats)
    _build_stage_wall_and_room(col, mats)
    seat_records = _populate_seating_and_props(col, mats)
    to_real_size(col)
    build_press_riser(col, mats)
    _setup_warm_ballroom_lighting(scene)
    lights_to_real_size(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"SAVED {BLEND_OUT} | objects={len(bpy.data.objects)}")

    if os.environ.get("RENDER_CYCLES") != "1":
        return

    samples = int(os.environ.get("SAMPLES", "80"))
    _configure_cycles(scene, samples=samples)

    # Render 1: Exact Eye-Level summit Broadcast View (UK left, CHINA center, US right, G20 column + KR/MX/NL flags right.)
    cam_eye = _create_camera(scene, "Cam_Plenary_Eye", (0.4101, -2.7675, 1.4026), (0.8111, 7.2203, 1.1149), 52.0)
    scene.camera = cam_eye
    out_eye = os.path.join(RENDERS_DIR, "plenary-eye-cycles.png")
    scene.render.filepath = out_eye
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out_eye)

    if os.environ.get("RENDER_EYE_ONLY") == "1":
        return

    # Render 2: Delegate Seat Close-Up (ITALY plate, 2 cobalt Saratoga bottles, porcelain cup, red-LED mic, double gold-band wall.)
    italy_rec = next((r for r in seat_records if r[2] == 14), seat_records[13])
    it_pos, it_yaw, _ = italy_rec
    # Local +Y is inward direction toward table center
    in_dir = Vector((-math.sin(it_yaw), math.cos(it_yaw), 0.0))
    cam_it_pos = it_pos + in_dir * 3.1 + Vector((0.0, 0.0, 0.36))
    cam_it_tgt = it_pos - in_dir * 0.20 + Vector((0.0, 0.0, 0.20))
    cam_it = _create_camera(scene, "Cam_Plenary_Italy_Close", tuple(cam_it_pos), tuple(cam_it_tgt), 78.0)
    scene.camera = cam_it
    out_it = os.path.join(RENDERS_DIR, "plenary-italy-cycles.png")
    scene.render.filepath = out_it
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out_it)

    # Render 3: Wide Press-Riser Overview of the 39-seat Plenary Hall
    cam_wide = _create_camera(scene, "Cam_Plenary_Wide", (-7.8, -8.6, 2.35), (0.8, 3.2, 1.15), 28.0)
    scene.camera = cam_wide
    out_wide = os.path.join(RENDERS_DIR, "plenary-wide-cycles.png")
    scene.render.filepath = out_wide
    bpy.ops.render.render(write_still=True)
    print("RENDERED", out_wide)


if __name__ == "__main__":
    main()
