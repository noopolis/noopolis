"""Bake 1024-sample Cycles Metal GPU Dual GI Lightmaps (__LmSky + __LmLamp) with OIDN Albedo+Normal
denoise for the Doral Arrival Road still scene (ground, road, kerb, buildings, Porte-Cochere, hedge),
plus Cycles per-vertex lighting (COLOR_0) for grass blades & hedge micro-leaves, with all 23 finished
free-library palms standing in place casting real path-traced canopy shade.

Copies the exact bake & OIDN denoise method from station_bake_utils.py (feat/station-places-cities).
Also renders an Arrival Road Cycles ground-truth reference still (1500x584) from the exact frozen camera.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import json
import math
import station_bake_utils as sbu
from arrival_photo_palms import PALMS_JSON
from mathutils import Vector
from pathlib import Path
from arrival_light_bake import (
    BAKE_DIR, CYCLES_OUT, PARTS, RESECTION_JSON, TRUNK_MATS,
    _bake_dual_gi_for_objects, _import_glb, _is_plant, _lamp_specs, _separate_plants,
    _set_evening_dusk_sky,
)


def _bake_plant_vertex_colors(plant_obj: bpy.types.Object, lamp_specs: list[dict], samples: int = 128) -> None:
    """Bake Cycles path-traced evening sky + warm lamp GI into vertex color attribute 'Color' on plants."""
    mesh = plant_obj.data
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    ca = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    mesh.color_attributes.active_color = ca
    mesh.color_attributes.render_color_index = 0

    scene = bpy.context.scene
    sbu._configure_cycles_gpu(scene)
    _set_evening_dusk_sky(1.65)
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = False
    scene.render.bake.target = "VERTEX_COLORS"

    lamp_col = bpy.data.collections.new("TmpPlantLamps")
    scene.collection.children.link(lamp_col)
    for idx, spec in enumerate(lamp_specs):
        ltype = spec.get("type", "AREA")
        ld = bpy.data.lights.new(f"PlantLamp_{idx}", type=ltype)
        ld.energy = float(spec["energy"])
        ld.color = tuple(spec["color"])
        if ltype == "AREA":
            ld.shape = "RECTANGLE"
            ld.size = float(spec.get("sx", 1.0))
            ld.size_y = float(spec.get("sy", 1.0))
        elif ltype == "POINT":
            ld.shadow_soft_size = float(spec.get("radius", 0.35))
        lo = bpy.data.objects.new(f"PlantLamp_{idx}", ld)
        lo.location = Vector(spec["pos"])
        lamp_col.objects.link(lo)

    print(f"[Doral_ArrivalPlants] Baking per-vertex Cycles GI ({samples} samples)...")
    bpy.ops.object.select_all(action="DESELECT")
    plant_obj.select_set(True)
    bpy.context.view_layer.objects.active = plant_obj
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})

    for lo in list(lamp_col.objects):
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.collections.remove(lamp_col)


def _render_cycles_ground_truth(resection: dict, lamp_specs: list[dict], out_png: Path) -> None:
    """Render Cycles ground-truth reference still (1500x584) from the exact frozen solved camera."""
    scene = bpy.context.scene
    sbu._configure_cycles_gpu(scene)
    _set_evening_dusk_sky(1.65)
    scene.cycles.samples = 96
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.transparent_max_bounces = 16
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.15
    scene.render.resolution_x = 1500
    scene.render.resolution_y = 584
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(out_png)

    cb = resection["camera_bl"]
    cam_d = bpy.data.cameras.new("ArrivalRefCam")
    cam_d.lens_unit = "FOV"
    cam_d.sensor_fit = "VERTICAL"
    cam_d.angle = math.radians(cb["vfov"])
    cam = bpy.data.objects.new("ArrivalRefCam", cam_d)
    scene.collection.objects.link(cam)
    cam.location = Vector((cb["x"], cb["y"], cb["z"]))
    yaw, tilt = cb["yaw"], cb["tilt"]
    fwd = Vector((-math.sin(yaw) * math.cos(tilt), math.cos(yaw) * math.cos(tilt), -math.sin(tilt)))
    cam.rotation_euler = fwd.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    lamp_col = bpy.data.collections.new("TmpRefLamps")
    scene.collection.children.link(lamp_col)
    for idx, spec in enumerate(lamp_specs):
        ltype = spec.get("type", "AREA")
        ld = bpy.data.lights.new(f"RefLamp_{idx}", type=ltype)
        ld.energy = float(spec["energy"])
        ld.color = tuple(spec["color"])
        if ltype == "AREA":
            ld.shape = "RECTANGLE"
            ld.size = float(spec.get("sx", 1.0))
            ld.size_y = float(spec.get("sy", 1.0))
        elif ltype == "POINT":
            ld.shadow_soft_size = float(spec.get("radius", 0.35))
        lo = bpy.data.objects.new(f"RefLamp_{idx}", ld)
        lo.location = Vector(spec["pos"])
        lamp_col.objects.link(lo)

    print(f"[Cycles Ref] Rendering 1500x584 ground-truth reference -> {out_png}")
    out_png.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.render.render(write_still=True)

    scene.camera = None
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cam_d)
    for lo in list(lamp_col.objects):
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.collections.remove(lamp_col)


def _export_with_carriers(objs: list[bpy.types.Object], img_sky: bpy.types.Image, img_lamp: bpy.types.Image, out_glb: Path) -> None:
    col = bpy.data.collections.new("ExportTmp")
    bpy.context.scene.collection.children.link(col)
    c_sky = sbu._add_carrier_quad(col, "__LmSky", img_sky)
    c_lamp = sbu._add_carrier_quad(col, "__LmLamp", img_lamp)

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs + [c_sky, c_lamp]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
    )
    print(f"  Exported baked GLB: {out_glb.name} ({out_glb.stat().st_size / 1024:.0f} KB)")
    bpy.data.objects.remove(c_sky, do_unlink=True)
    bpy.data.objects.remove(c_lamp, do_unlink=True)
    bpy.data.collections.remove(col)


def main() -> None:
    samples = 1024
    for arg in sys.argv:
        if arg.startswith("--samples="):
            samples = int(arg.split("=")[1])

    bpy.ops.wm.read_factory_settings(use_empty=True)
    resection = json.load(open(RESECTION_JSON))
    lamps = _lamp_specs(resection)

    # 1. Load primary lightmap targets (idempotent: strip any prior __Lm* carrier quads)
    def _clean_import(path: Path, loc=(0.0, 0.0, 0.0)):
        ms = _import_glb(path, loc=loc)
        kept = []
        for o in ms:
            if o.name.startswith("__Lm") or any(m and m.name.startswith("__Lm") for m in o.data.materials):
                bpy.data.objects.remove(o, do_unlink=True)
            else:
                kept.append(o)
        return kept

    arr_meshes = _clean_import(PARTS / "entrance-porch/doral-arrival-details-near.glb", loc=(0.0, 0.0, 0.012))
    if len(arr_meshes) == 1:
        arr_main, arr_plants = _separate_plants(arr_meshes[0])
    else:
        arr_plants = next((o for o in arr_meshes if any(m and _is_plant(m.name) for m in o.data.materials)), None)
        arr_main = next((o for o in arr_meshes if o != arr_plants), arr_meshes[0])
    porte_meshes = _clean_import(PARTS / "entrance-porch/doral-porte-cochere-near.glb", loc=(0.0, 0.0, 0.0))

    # 2. Load ALL still occluders & bounce casters (23 finished library palms + fountain + parked cars.)
    # Note: omit entrance-paving so it never coplanar-occludes the curved solved arrival road in doral-arrival-details.
    _import_glb(PARTS / "entrance-porch/doral-lion-fountain-near.glb", loc=(0.0, 0.0, 0.015), scale=1.04)
    for car_part, loc, rz in [
        ("sedan-black/sedan-black-middle.glb", (15.5, -18.8, 0.27), 0.52),
        ("sedan-black/sedan-black-middle.glb", (8.5, -16.4, 0.27), 0.72),
        ("sedan-black/sedan-black-middle.glb", (-2.5, -13.4, 0.27), 1.24),
        ("suv-black/suv-black-middle.glb", (-1.5, 17.5, 0.27), 1.54),
    ]:
        p = PARTS / car_part
        if p.exists():
            _import_glb(p, loc=loc, rot_z=rz)

    for crown in json.load(open(PALMS_JSON)):
        part = crown["part"]
        for o in _import_glb(PARTS / part / f"{part}-near.glb", loc=crown["at"], rot_z=crown["spin"], scale=crown["scale"]):
            wood = {i for i, m in enumerate(o.data.materials) if m and TRUNK_MATS.search(m.name)}
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in wood], context="FACES")
            bm.to_mesh(o.data)
            bm.free()

    # 3. Render Cycles Ground-Truth Reference Still BEFORE stripping carrier offsets
    _render_cycles_ground_truth(resection, lamps, CYCLES_OUT)

    # 4. Bake 1024-sample Dual GI Lightmap (__LmSky + __LmLamp) onto Doral_ArrivalArchGround (2048px)
    # sky_strength=0.90 keeps open-sky road/lawn cleanly unclipped (~0.75) so palm canopy, kerb, hedge & eave shade read richly.
    img_sky_a, img_lamp_a = _bake_dual_gi_for_objects(
        [arr_main], lamps, BAKE_DIR, "arrival", res=2048, sky_strength=0.90, samples=samples,
    )

    # 5. Bake Cycles per-vertex lighting (COLOR_0) onto grass blades & hedge micro-leaves
    if arr_plants is not None:
        _bake_plant_vertex_colors(arr_plants, lamps, samples=min(256, samples))

    # 6. Export lightmapped doral-arrival-details (near/mid/far all reuse the baked UV2 + dual GI carriers.)
    # Shift arr_main & arr_plants back by -0.012 Z so placement offset (+0.012) stays exact.
    for o in [o for o in (arr_main, arr_plants) if o is not None]:
        o.location.z -= 0.012
    export_arr = [o for o in (arr_main, arr_plants) if o is not None]
    for lod in ("near", "mid", "far"):
        _export_with_carriers(export_arr, img_sky_a, img_lamp_a, PARTS / f"entrance-porch/doral-arrival-details-{lod}.glb")

    # 7. Bake 1024-sample Dual GI Lightmap (__LmSky + __LmLamp) onto venue-porte-cochere (1024px)
    porte_targets = [o for o in porte_meshes if o.type == "MESH" and len(o.data.polygons) > 0]
    if porte_targets:
        img_sky_p, img_lamp_p = _bake_dual_gi_for_objects(
            porte_targets, lamps, BAKE_DIR, "porte", res=1024, sky_strength=0.90, samples=samples,
        )
        for lod in ("near", "mid", "far"):
            _export_with_carriers(porte_targets, img_sky_p, img_lamp_p, PARTS / f"entrance-porch/doral-porte-cochere-{lod}.glb")

    print("DONE: 1024-sample Cycles Dual GI Lightmaps + per-vertex plant lighting + Cycles reference complete!")


if __name__ == "__main__":
    main()
