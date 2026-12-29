"""The surfaces that the Berlin station halls share: slabs, platform edges, concrete, track bed, stone, windows, paint."""
import bpy
import numpy as np

from station_pbr_maps import _fbm as _smooth, height_to_normal, make_pbr_material, save_image
from station_signs import SWATCHES


def noise(size: int, seed: int, octaves) -> np.ndarray:
    """Smooth noise around a half."""
    return np.clip(0.5 + 0.36 * _smooth(size, seed, octaves), 0.0, 1.0)


def slab_field(h: int, w: int, rows: int, cols: int, seed: int):
    """Tone of each slab, joint lines and a height field for a floor of `rows` by `cols` slabs."""
    yy, xx = np.mgrid[0:h, 0:w]
    tone = np.random.default_rng(seed).uniform(-0.022, 0.022, size=(rows, cols))[yy * rows // h, xx * cols // w]
    joint = ((yy * rows % h) < rows * 1.6) | ((xx * cols % w) < cols * 1.6)
    return tone.astype(np.float32), joint


def glowing(mat: bpy.types.Material, img: bpy.types.Image) -> bpy.types.Material:
    nt = mat.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Emission Color"])
    return mat


class Surfaces:
    """The pictures and materials of one hall. `prefix` starts their names, `tex` is the folder of the pictures."""

    def __init__(self, prefix: str, tex: str) -> None:
        self.prefix, self.tex = prefix, tex

    def plain(self, name: str, colour, rough: float, metal: float = 0.0, **more) -> bpy.types.Material:
        return make_pbr_material(self.prefix + name, base_color=colour, roughness=rough, metallic=metal, **more)

    def picture(self, name: str, rgb: np.ndarray) -> bpy.types.Image:
        out = np.ones((*rgb.shape[:2], 4), dtype=np.float32)
        out[:, :, :3] = np.clip(rgb, 0.0, 1.0)
        return save_image(self.prefix + name, out, self.tex, "sRGB")

    def grey(self, name: str, value: np.ndarray) -> bpy.types.Image:
        return save_image(self.prefix + name, np.dstack([np.clip(value, 0.0, 1.0)] * 3 + [np.ones_like(value)]).astype(np.float32), self.tex, "Non-Color")

    def slab_maps(self):
        """Pale sandstone-coloured slabs of 50 by 60 cm, worn, with dark joints: 3 by 3 m."""
        n = 1024
        tone, joint = slab_field(n, n, 5, 6, 3)
        wear = noise(n, 5, ((4, 0.4), (12, 0.3), (64, 0.3)))
        grain = np.random.default_rng(6).normal(0, 0.012, (n, n)).astype(np.float32)
        base = 0.58 + tone + (wear - 0.5) * 0.10 + grain
        rgb = np.dstack([base, base * 0.975, base * 0.93])
        rgb[joint] *= 0.70
        return self.picture("Slabs_D", rgb), self.grey("Slabs_R", np.where(joint, 0.85, 0.46 + (wear - 0.5) * 0.25)), save_image(self.prefix + "Slabs_N", height_to_normal(np.where(joint, 0.3, 0.8).astype(np.float32), 0.8), self.tex, "Non-Color")

    def edge_maps(self):
        """The outer metre of a platform, 4.5 m long: pale and dark blocks in turn, slabs, and the dark band to walk behind."""
        h, w = 1024, 1024
        yy, xx = np.mgrid[0:h, 0:w]
        d, along = yy / h * 1.13, xx / w * 4.5
        wear = noise(1024, 8, ((6, 0.5), (48, 0.5)))
        base = 0.57 + (wear - 0.5) * 0.12
        rgb = np.dstack([base, base * 0.975, base * 0.93])
        dark = np.dstack([base * 0.76, base * 0.74, base * 0.71])
        blocks = (d < 0.30) & ((along % 2.25) < 1.12)
        band = d > 0.83
        rgb[blocks | band] = dark[blocks | band]
        rgb[band] *= 1.12
        joint = (np.abs(d - 0.30) < 0.005) | (np.abs(d - 0.83) < 0.005) | ((d < 0.30) & (((along % 1.125) < 0.012))) | ((d >= 0.30) & (d < 0.83) & ((along % 0.5) < 0.011))
        rgb[joint] *= 0.62
        return self.picture("Edge_D", rgb), self.grey("Edge_R", np.where(joint, 0.85, 0.5))

    def concrete_maps(self, tone: float):
        """Old dark cast concrete in blocks of 60 cm, with soot running down."""
        n = 512
        yy, xx = np.mgrid[0:n, 0:n]
        wear = noise(n, 21, ((4, 0.4), (16, 0.35), (64, 0.25)))
        val = 0.48 + (wear - 0.5) * 0.18
        joint = (xx * 4 % n) < 8
        val = np.where(joint, val * 0.7, val) * tone
        return self.picture("Concrete_D", np.dstack([val, val * 0.99, val * 0.97])), save_image(self.prefix + "Concrete_N", height_to_normal(np.where(joint, 0.4, 0.75).astype(np.float32) + (wear - 0.5) * 0.4, 1.0), self.tex, "Non-Color")

    def bed_maps(self, tone: float):
        """The track between its rails: dark sleepers every 60 cm in dark, oiled stones."""
        n = 512
        yy, xx = np.mgrid[0:n, 0:n]
        stones = noise(n, 31, ((48, 0.5), (96, 0.5)))
        val = 0.17 + (stones - 0.5) * 0.16
        sleeper = ((xx * 4 / n) % 1.0) < 0.42
        val = np.where(sleeper, 0.21 + (noise(n, 32, ((8, 0.5), (64, 0.5))) - 0.5) * 0.08, val) * tone
        return self.picture("Bed_D", np.dstack([val, val * 0.92, val * 0.84])), save_image(self.prefix + "Bed_N", height_to_normal(np.where(sleeper, 0.7, stones * 0.7).astype(np.float32), 1.6), self.tex, "Non-Color")

    def stone_maps(self):
        """The brown stone of the ground floor, in courses of half a metre: 3 by 3 m."""
        n = 512
        tone, joint = slab_field(n, n, 6, 3, 71)
        wear = noise(n, 72, ((4, 0.5), (32, 0.5)))
        val = 0.40 + tone * 0.6 + (wear - 0.5) * 0.10
        val = np.where(joint, val * 0.85, val)
        return self.picture("Stone_D", np.dstack([val, val * 0.90, val * 0.87]))

    def window_map(self, lit: bool):
        """Four tall windows of the ground floor side by side: dark glass, a pale rail at a third of the height, a door leaf."""
        n = 512
        yy, xx = np.mgrid[0:n, 0:n]
        f, s = yy / n, (xx * 4 / n) % 1.0
        tone = np.random.default_rng(81).uniform(0.5, 1.0, 4)[xx * 4 // n]
        bar = (s < 0.05) | (s > 0.95) | (np.abs(f - 0.36) < 0.012) | (np.abs(f - 0.68) < 0.008) | (np.abs(s - 0.5) < 0.02)
        rail = (np.abs(f - 0.42) < 0.045) & ~bar
        if lit:
            warm = tone * (0.35 + 0.65 * np.clip(1.4 - np.abs(f - 0.55) * 2.0, 0.0, 1.0)) * np.where(f > 0.36, 1.0, 0.7)
            return self.picture("BaseWindow_E", np.where(bar, 0.0, warm)[..., None] * np.array([1.0, 0.86, 0.62]))
        val = np.where(bar, 0.17, np.where(rail, 0.52, 0.07 + 0.05 * tone))
        return self.picture("BaseWindow_D", np.dstack([val, val, val]))

    def paint(self) -> bpy.types.Material:
        """The one small picture that all plain paints share. No black: the bake divides the light by the colour that it meets."""
        swatch = np.full((256, 256, 3), 0.5, dtype=np.float32)
        for i, paint in enumerate(SWATCHES):
            swatch[:, i * 8:i * 8 + 8] = [int(paint[k:k + 2], 16) / 255 for k in (0, 2, 4)]
        return make_pbr_material(self.prefix + "Paint", self.picture("Paint_D", swatch), roughness=0.45)

    def floors(self, soot: float = 1.0) -> dict[str, bpy.types.Material]:
        """Platforms and tracks. `soot` darkens the concrete and the bed under it."""
        named = lambda name, *maps, **more: make_pbr_material(self.prefix + name, *maps, **more)
        slabs, edge, concrete, bed = self.slab_maps(), self.edge_maps(), self.concrete_maps(soot), self.bed_maps(soot)
        return {
            "slabs": named("Slabs", *slabs, normal_strength=0.5),
            "edge": named("Edge", *edge),
            "concrete": named("Concrete", concrete[0], None, concrete[1], roughness=0.86),
            "bed": named("Bed", bed[0], None, bed[1], roughness=0.92),
            "rail": self.plain("Rail", (0.075, 0.060, 0.050), 0.8, 0.1),
            "hood": self.plain("Hood", (0.36, 0.31, 0.24), 0.7),
            "railtop": self.plain("RailTop", (0.27, 0.27, 0.28), 0.32, 0.7),
        }

    def signs(self) -> dict[str, bpy.types.Material]:
        """Boards, lettering and lamps, which the light map leaves out."""
        return {
            "paint": self.paint(),
            "clothwhite": self.plain("Cloth_led", (0.62, 0.63, 0.64), 0.8),
            "signink": self.plain("SignInk_led", (0.02, 0.035, 0.09), 0.6),
            "signblue": self.plain("SignBlue_led", (0.012, 0.020, 0.12), 0.4, emission_color=(0.030, 0.045, 0.36), emission_strength=0.75),
            "signwhite": self.plain("SignWhite", (0.9, 0.9, 0.9), 0.4, emission_color=(0.95, 0.96, 1.0), emission_strength=0.9),
            "panel": self.plain("Panel_led", (0.9, 0.9, 0.88), 0.4, emission_color=(1.0, 0.99, 0.96), emission_strength=0.9),
            "lamp": self.plain("Lamp_Glow", (1.0, 0.94, 0.8), 0.4, emission_color=(1.0, 0.9, 0.7), emission_strength=2.4),
        }
