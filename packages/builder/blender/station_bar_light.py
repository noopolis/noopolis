"""Light map strips for the thousands of thin members of a station roof."""
import bpy
import numpy as np


def pack_bars(bars: list[bpy.types.Object], others: list[bpy.types.Object], res: int) -> None:
    """Gives every thin member of a `Bars` mesh its own strip of the light map (two texels a side, four a metre), along the
    lower edge of the atlas, and moves the islands of all other meshes above them."""
    side_px, metre_px, gap = 2.0, 4.0, 1.0
    row_px = side_px * 4 + gap
    x, row = 0.0, 0
    for o in bars:
        mesh = o.data
        ids = np.empty(len(mesh.polygons), dtype=np.int32)
        mesh.attributes["bar"].data.foreach_get("value", ids)
        strip = np.empty(len(mesh.loops) * 2, dtype=np.float32)
        mesh.uv_layers["Bar"].data.foreach_get("uv", strip)
        strip = strip.reshape(-1, 2)
        loops = np.repeat(ids, 4)
        lengths = np.zeros(int(o["bars"]), dtype=np.float32)
        np.maximum.at(lengths, loops, strip[:, 0])
        at = np.empty((len(lengths), 2), dtype=np.float32)
        for k, length in enumerate(lengths):
            wide = max(2.0, float(length) * metre_px) + 1.0 + gap
            if x + wide > res:
                x, row = 0.0, row + 1
            at[k] = (x, row * row_px)
            x += wide
        span = np.maximum(2.0, lengths * metre_px)[loops]
        uv = np.empty_like(strip)
        uv[:, 0] = at[loops, 0] + 0.5 + strip[:, 0] / np.maximum(lengths, 1e-4)[loops] * span
        uv[:, 1] = at[loops, 1] + strip[:, 1] * side_px
        mesh.uv_layers["UVMap_Light"].data.foreach_set("uv", (uv / res).ravel())
        mesh.uv_layers.remove(mesh.uv_layers["Bar"])
        mesh.attributes.remove(mesh.attributes["bar"])
    floor = (row + 1) * row_px / res if bars else 0.0
    print(f"Light map: thin members take {floor:.2f} of it")
    assert floor < 0.6, "too many thin members for one light map"
    for o in others:
        layer = o.data.uv_layers["UVMap_Light"].data
        uv = np.empty(len(layer) * 2, dtype=np.float32)
        layer.foreach_get("uv", uv)
        uv[1::2] = floor + uv[1::2] * (1.0 - floor)
        layer.foreach_set("uv", uv)
