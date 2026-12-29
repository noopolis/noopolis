"""Compose full dense entrance nature + venue + motorcade in Cycles from entrance-spec.json hero camera."""
import argparse
import json
import os
import sys
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from doral_common import (
    add_camera,
    reset_scene,
    save_side_by_side,
    setup_cycles,
    setup_miami_sky,
)

# Shared dense real-world Doral entrance nature layout (Blender +X East, +Y North, +Z Up; origin = Lion Fountain).
# Places lush palm groves close to building wings, two-tier hedges, bromeliad beds, urn pots & Ficus backdrop trees.
DENSE_PALM_GROVES = [
    # South-west grove tight beside clubhouse south wing & porte-cochere
    ("royal-palm-a", (-14.5, -14.8, 0.0), 0.4, 1.02),
    ("royal-palm-b", (-19.2, -16.2, 0.0), 1.9, 1.08),
    ("royal-palm-d", (-11.0, -16.8, 0.0), 3.1, 0.96),
    ("royal-palm-e", (-24.5, -18.5, 0.0), 4.5, 1.04),
    ("date-palm", (-16.2, -18.2, 0.0), 0.8, 0.96),
    # North-west grove flanking clubhouse north wing & porte-cochere.
    ("royal-palm-e", (-14.8, 14.5, 0.0), 2.1, 1.05),
    ("royal-palm-b", (-19.8, 16.0, 0.0), 0.9, 1.08),
    ("royal-palm-c", (-10.2, 16.4, 0.0), 4.8, 0.94),
    ("royal-palm-d", (-24.0, 18.2, 0.0), 1.4, 1.02),
    ("date-palm-b", (-16.5, 18.4, 0.0), 2.7, 0.95),
    # East arrival court flanking groves (Framing foreground left & right without blocking building.)
    ("royal-palm-a", (4.8, 17.5, 0.0), 2.3, 1.00),
    ("royal-palm-c", (8.8, 18.2, 0.0), 5.1, 0.96),
    ("royal-palm-b", (5.6, -17.6, 0.0), 1.2, 1.04),
    ("royal-palm-d", (9.6, -18.0, 0.0), 3.9, 0.98),
    ("coconut-palm", (14.8, 19.5, 0.0), 0.7, 0.95),
    ("coconut-palm", (14.2, -19.8, 0.0), 3.4, 0.92),
]

DENSE_GARDEN_PLACEMENTS = [
    # Two-height hedges framing north & south edges of the arrival court and clubhouse flanks.
    ("doral-hedge", "doral-hedge-near.glb", (-10.8, 16.2, 0.0), 0.20, 1.0),
    ("doral-hedge", "doral-hedge-near.glb", (-15.5, 15.2, 0.0), 0.05, 1.0),
    ("doral-hedge", "doral-hedge-near.glb", (-10.8, -16.4, 0.0), -0.20, 1.0),
    ("doral-hedge", "doral-hedge-near.glb", (-15.5, -15.4, 0.0), -0.05, 1.0),
    ("doral-hedge", "doral-hedge-near.glb", (12.5, 16.8, 0.0), -0.35, 1.0),
    ("doral-hedge", "doral-hedge-near.glb", (12.5, -16.8, 0.0), 0.35, 1.0),
    # Dense tropical bromeliad + fern + SunPatiens beds tucked in front of hedges & palms.
    ("doral-tropical-bed", "doral-tropical-bed-near.glb", (-8.2, 15.4, 0.0), 0.25, 1.0),
    ("doral-tropical-bed", "doral-tropical-bed-near.glb", (-13.2, 14.4, 0.0), 0.12, 1.0),
    ("doral-tropical-bed", "doral-tropical-bed-near.glb", (-8.2, -15.6, 0.0), -0.25, 1.0),
    ("doral-tropical-bed", "doral-tropical-bed-near.glb", (-13.2, -14.6, 0.0), -0.12, 1.0),
    ("doral-tropical-bed", "doral-tropical-bed-near.glb", (6.5, 16.0, 0.0), -0.22, 1.0),
    ("doral-tropical-bed", "doral-tropical-bed-near.glb", (6.5, -16.0, 0.0), 0.22, 1.0),
    # Classical fluted limestone urn planters flanking the porte-cochere drive & kerb corners (clear of police-moto-1).
    ("doral-urn-planter", "doral-urn-planter-near.glb", (-14.2, 8.8, 0.02), 0.0, 1.05),
    ("doral-urn-planter", "doral-urn-planter-near.glb", (-14.2, -11.2, 0.02), 0.0, 1.05),
    ("doral-urn-planter", "doral-urn-planter-near.glb", (16.4, 7.6, 0.02), 0.0, 1.05),
    ("doral-urn-planter", "doral-urn-planter-near.glb", (16.4, -7.6, 0.02), 0.0, 1.05),
    # Lush dark tropical Ficus broadleaf backdrop trees behind the palm groves.
    ("doral-broadleaf-tree", "doral-broadleaf-tree-near.glb", (-18.5, -23.0, 0.0), 0.6, 1.15),
    ("doral-broadleaf-tree", "doral-broadleaf-tree-near.glb", (-19.0, 23.5, 0.0), 2.1, 1.10),
    ("doral-broadleaf-tree", "doral-broadleaf-tree-near.glb", (11.0, -24.5, 0.0), 4.0, 1.05),
    ("doral-broadleaf-tree", "doral-broadleaf-tree-near.glb", (11.5, 24.5, 0.0), 1.3, 1.05),
]


def import_glb(path: str, loc=(0.0, 0.0, 0.0), yaw: float = 0.0, scale: float = 1.0) -> list[bpy.types.Object]:
    if not os.path.exists(path):
        return []
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    for r in roots:
        r.location += Vector(loc)
        r.rotation_euler = Euler((r.rotation_euler.x, r.rotation_euler.y, r.rotation_euler.z + yaw), "XYZ")
        r.scale = Vector((r.scale.x * scale, r.scale.y * scale, r.scale.z * scale))
    return added


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", required=True)
    parser.add_argument("--parts", required=True)
    parser.add_argument("--spec", required=True)
    parser.add_argument("--out", required=True)
    args, _ = parser.parse_known_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    with open(args.spec, "r", encoding="utf-8") as fh:
        spec = json.load(fh)

    reset_scene()
    scene = setup_cycles(samples=64, width=1280, height=800)
    hdri = os.path.join(args.assets, "hdri", "kloofendal_43d_clear_puresky_2k.exr")
    setup_miami_sky(
        hdri,
        sun_elev_deg=spec["sun"]["elevationDeg"],
        sun_azim_deg=spec["sun"]["azimuthDegCWFromNorth"],
        sun_energy=5.4,
        hdri_strength=1.25,
        hdri_rot_deg=spec["sun"]["azimuthDegCWFromNorth"],
    )

    p = args.parts
    # 1. Nature base: paving, flowerbed collar, baked Bermuda lawn, dense gardens, 5 unique palm variants & flat horizon.
    import_glb(os.path.join(p, "entrance-paving", "entrance-paving-near.glb"))
    import_glb(os.path.join(p, "doral-fountain-flowerbed", "doral-fountain-flowerbed-near.glb"))
    for lx, ly in ((0.0, 26.0), (0.0, -26.0), (22.0, -20.0), (22.0, 20.0), (-34.0, 24.0), (-34.0, -24.0)):
        import_glb(os.path.join(p, "doral-lawn", "doral-lawn-near.glb"), loc=(lx, ly, -0.02))
    import_glb(os.path.join(p, "doral-lawn", "doral-lawn-far.glb"), loc=(-80.0, 0.0, -0.95), scale=16.0)

    for pname, loc, yaw, sc in DENSE_PALM_GROVES:
        import_glb(os.path.join(p, pname, f"{pname}-near.glb"), loc=loc, yaw=yaw, scale=sc)
    for folder, fname, loc, yaw, sc in DENSE_GARDEN_PLACEMENTS:
        import_glb(os.path.join(p, folder, fname), loc=loc, yaw=yaw, scale=sc)
    import_glb(os.path.join(p, "doral-street-kit", "doral-street-kit-near.glb"), loc=(10.5, 16.5, 0.0), yaw=1.4)
    import_glb(os.path.join(p, "miami-sky", "miami-horizon-far.glb"))

    # 2. Mount shared peer parts in context (read-only) so we verify nature + building + fountain + vehicles together.
    import_glb(os.path.join(p, "venue-clubhouse", "venue-clubhouse-near.glb"))
    import_glb(os.path.join(p, "venue-porte-cochere", "venue-porte-cochere-near.glb"))
    import_glb(os.path.join(p, "lion-fountain", "lion-fountain-near.glb"))
    for vkey, folder, fname in (
        ("the-beast", "the-beast", "the-beast-near.glb"),
        ("suburban-1", "suburban-escort", "suburban-escort-near.glb"),
        ("suburban-2", "suburban-escort", "suburban-escort-near.glb"),
        ("police-moto-1", "police-motorcycle", "police-motorcycle-near.glb"),
        ("police-moto-2", "police-motorcycle", "police-motorcycle-near.glb"),
    ):
        pl = spec["placementsGltfMeters"].get(vkey)
        if pl:
            gx, gy, gz = pl["pos"]
            import_glb(os.path.join(p, folder, fname), loc=(gx, -gz, gy), yaw=-pl["yawRad"])

    cam_spec = spec["camera"]
    cam = add_camera("EntranceHeroCam", loc=tuple(cam_spec["positionBlender"]), target=tuple(cam_spec["targetBlender"]), lens_mm=cam_spec["lensMm"])
    cam.data.sensor_width = cam_spec["sensorWidthMm"]

    os.makedirs(args.out, exist_ok=True)
    hero_png = os.path.join(args.out, "entrance-nature-hero.png")
    scene.render.filepath = hero_png
    bpy.ops.render.render(write_still=True)
    print("WROTE HERO:", hero_png, flush=True)

    photo_path = spec["photos"].get("lionFountain", "")
    if photo_path and os.path.exists(photo_path):
        comp_png = os.path.join(args.out, "entrance-nature-compare-640.png")
        save_side_by_side(photo_path, hero_png, comp_png, crop_width=640)
        print("WROTE COMPARE:", comp_png, flush=True)


if __name__ == "__main__":
    main()
