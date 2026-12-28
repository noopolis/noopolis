"""Puts every picture and lamp that glows into one atlas, so that all glowing parts of a group cost one draw.

Two corner values travel in the colour layer: red holds how strongly the part glows (as a share of STRONGEST), green its baked shade.
"""
import bpy
import numpy as np

from hbf_graphics import save_and_load_image

STRONGEST = 4.5
WIDTH, GAP, SWATCH = 2048, 8, 16
SIGN_TINT = (0.62, 0.90, 1.0)
# Start of the material name and its glow. The first match counts.
GLOWS = (("HbfBanner", 0.28), ("HbfPoster", 0.55), ("Hbfshop_", 0.48), ("HbfInfo", 0.76), ("HbfHMarker", 0.25), ("HbfSector", 0.95), ("HbfSignal", 0.95),
         ("HbfSignDir", 0.92), ("HbfSign", 0.85), ("HbfWarmShop", 2.6), ("HbfWarmShelf", 0.92), ("HbfWarmAmberLed", None), ("HbfLedWhite", None),
         ("HbfDbBlue", 0.5), ("HbfOfficeWall", None), ("HbfTaxiSign", None))


def _node(mat: bpy.types.Material, kind: str) -> bpy.types.Node | None:
    return next((n for n in mat.node_tree.nodes if n.type == kind), None)


def glow_of(mat: bpy.types.Material) -> float | None:
    """How strongly a material glows, or None when it has no place in the atlas."""
    for start, glow in GLOWS:
        if mat.name.startswith(start):
            return _node(mat, "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value if glow is None else glow
    return None


def _encode(linear: np.ndarray) -> np.ndarray:
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.maximum(linear, 1e-6) ** (1 / 2.4) - 0.055)


def _picture(mat: bpy.types.Material) -> np.ndarray:
    """The picture of a material, or a small field of its plain colour."""
    tex = _node(mat, "TEX_IMAGE")
    if tex is None:
        rgb = _node(mat, "BSDF_PRINCIPLED").inputs["Base Color"].default_value[:3]
        return np.broadcast_to(_encode(np.array(rgb, dtype=np.float32)), (SWATCH, SWATCH, 3)).copy()
    w, h = tex.image.size
    pixels = np.empty(w * h * 4, dtype=np.float32)
    tex.image.pixels.foreach_get(pixels)
    out = pixels.reshape(h, w, 4)[:, :, :3]
    if mat.name.startswith("HbfSign"):  # Daylight tone of the blue panels
        linear = np.where(out <= 0.04045, out / 12.92, ((out + 0.055) / 1.055) ** 2.4)
        out = _encode(linear * np.array(SIGN_TINT, dtype=np.float32))
    return out


class GlowAtlas:
    def __init__(self, mats: list[bpy.types.Material], out_dir: str) -> None:
        pictures = sorted(((m.name, _picture(m)) for m in mats), key=lambda p: (-p[1].shape[0], -p[1].shape[1], p[0]))
        self.cells: dict[str, tuple[float, float, float, float]] = {}
        shelves: list[list[int]] = []  # Bottom, height and used width of each row
        placed = []
        for name, pic in pictures:
            h, w = pic.shape[0] + 2 * GAP, pic.shape[1] + 2 * GAP
            row = next((r for r in shelves if h <= r[1] and r[2] + w <= WIDTH), None)
            if row is None:
                row = [sum(r[1] for r in shelves), h, 0]
                shelves.append(row)
            placed.append((name, pic, row[2] + GAP, row[0] + GAP))
            row[2] += w
        height = -(-sum(r[1] for r in shelves) // 64) * 64
        sheet = np.zeros((height, WIDTH, 4), dtype=np.float32)
        sheet[:, :, 3] = 1.0
        for name, pic, x, y in placed:
            h, w = pic.shape[:2]
            sheet[y - GAP:y + h + GAP, x - GAP:x + w + GAP, :3] = np.pad(pic, ((GAP, GAP), (GAP, GAP), (0, 0)), mode="edge")
            self.cells[name] = (x / WIDTH, y / height, w / WIDTH, h / height)
        self.material = self._material(save_and_load_image("GlowD", sheet, out_dir, "sRGB"))

    @staticmethod
    def _material(image: bpy.types.Image) -> bpy.types.Material:
        mat = bpy.data.materials.new("HbfGlow")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        tex, corner, mix = (nt.nodes.new(f"ShaderNode{kind}") for kind in ("TexImage", "VertexColor", "Mix"))
        tex.image, corner.layer_name = image, "Color"
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        nt.links.new(tex.outputs["Color"], mix.inputs["A"])
        nt.links.new(corner.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = STRONGEST
        bsdf.inputs["Roughness"].default_value = 0.26
        return mat

    def repaint(self, obj: bpy.types.Object) -> None:
        mesh, mat = obj.data, obj.data.materials[0]
        x, y, w, h = self.cells[mat.name]
        uv = mesh.uv_layers[0] if mesh.uv_layers else mesh.uv_layers.new(name="UVMap")
        at = np.empty(len(uv.data) * 2, dtype=np.float32)
        uv.data.foreach_get("uv", at)
        at = at.reshape(-1, 2)
        if _node(mat, "TEX_IMAGE") is None:
            at[:] = 0.5
        elif at.min() < -0.001 or at.max() > 1.001:
            raise RuntimeError(f"{obj.name} repeats its picture, which has no place in the atlas")
        uv.data.foreach_set("uv", (at * (w, h) + (x, y)).astype(np.float32).ravel())
        shade = np.ones((len(mesh.loops), 4), dtype=np.float32)
        old = mesh.color_attributes.get("Color")
        if old is not None and old.domain == "CORNER":
            old.data.foreach_get("color", shade.ravel())
            shade = shade.reshape(-1, 4)
        corner = np.stack((np.full(len(shade), glow_of(mat) / STRONGEST), shade[:, 0], np.zeros(len(shade)), np.ones(len(shade))), axis=1)
        for layer in list(mesh.color_attributes):
            mesh.color_attributes.remove(layer)
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        layer.data.foreach_set("color", corner.astype(np.float32).ravel())
        mesh.color_attributes.active_color = layer
        mesh.color_attributes.render_color_index = 0
        mesh.materials.clear()
        mesh.materials.append(self.material)
