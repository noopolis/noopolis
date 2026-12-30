"""Finer positions in the compressed model files.

The exporter keeps 12 bits for each position: 8 mm steps at 10 metres from the origin, 16 mm at 20 metres. Flutes,
balusters and letters look ragged there. 16 bits give 0.5 mm and cost a few percent more bytes.
"""
from __future__ import annotations


def keep_fine_positions(bits: int = 16) -> None:
    """Call once before exporting; all other values keep the precision of the exporter."""
    from io_scene_gltf2.io.exp import meshopt

    usual = meshopt.EXP_FILTER_BITS
    encode = meshopt.MeshoptEncoder.encode_attribute

    def encode_attribute(name, data, stride, settings):
        meshopt.EXP_FILTER_BITS = bits if name == "POSITION" else usual
        return encode(name, data, stride, settings)

    meshopt.MeshoptEncoder.encode_attribute = staticmethod(encode_attribute)
