"""Evening light for the arrival houses: sky and lamps in two pictures, as for the drive itself.

Run after build_arrival_houses.py: blender -b --factory-startup --python bake_arrival_houses.py [-- --samples=512]
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bake_arrival_lightmap import PARTS, RESECTION_JSON, _bake_dual_gi_for_objects, _export_with_carriers, _import_glb, _lamp_specs

FOLDER = PARTS / "doral-arrival-houses"
WARM = (1.0, 0.70, 0.34)
# Small lamps in the shade of the canopy, at the lobby door and beside the wall lanterns: position, power
LAMPS = [
    ((-12.5, -9.0, 3.6), 95.0), ((-16.0, -2.5, 3.6), 95.0), ((-19.5, 3.5, 3.6), 95.0), ((-20.0, -13.0, 3.6), 80.0), ((-26.0, -2.0, 3.6), 80.0),
    ((-33.5, 9.0, 3.2), 70.0), ((-35.5, 14.5, 3.2), 70.0),
]


def _one_hue(image: bpy.types.Image) -> None:
    """Keeps the brightness of every texel and one shared hue: the small card blocks smear the hue of one wall into the next."""
    pixels = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(pixels)
    colour = pixels.reshape(-1, 4)[:, :3]
    bright = colour @ np.array((0.2126, 0.7152, 0.0722), np.float32)
    colour[:] = np.clip(bright[:, None] * (colour.sum(0) / bright.sum()), 0.0, 1.0)
    image.pixels.foreach_set(pixels)
    image.save()


def main() -> None:
    samples = next((int(a.split("=")[1]) for a in sys.argv if a.startswith("--samples=")), 512)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    houses = [o for o in _import_glb(FOLDER / "doral-arrival-houses-unlit.glb") if o.type == "MESH"]
    # Lawn and drive only throw light back
    bpy.ops.mesh.primitive_plane_add(size=500, location=(0, 0, -0.04))
    ground = bpy.data.materials.new("Ground_Bounce")
    ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.13, 0.14, 0.11, 1.0)
    bpy.context.active_object.data.materials.append(ground)
    street = [s for s in _lamp_specs(json.load(open(RESECTION_JSON))) if s["pos"][2] > 6.5]
    small = [{"type": "POINT", "pos": p, "radius": 0.25, "energy": e, "color": WARM} for p, e in (*LAMPS, *json.load(open(FOLDER / "lamps.json")))]
    sky, lamp = _bake_dual_gi_for_objects(houses, street + small, FOLDER / "lightmaps", "houses", res=2048, sky_strength=0.90, samples=samples)
    for image in (sky, lamp):
        _one_hue(image)
    _export_with_carriers(houses, sky, lamp, FOLDER / "doral-arrival-houses-near.glb")
    print("HOUSES_LIT")


if __name__ == "__main__":
    main()
