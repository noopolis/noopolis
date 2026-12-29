"""PBR material library for Trump National Doral built from CC0 photo-scanned maps."""
from __future__ import annotations

import os
import bpy

PBR_ROOT = os.environ.get("DORAL_SOURCES", "") + "/pbr"


def _load_image(path: str, colorspace: str = "sRGB") -> bpy.types.Image | None:
    if not os.path.exists(path):
        return None
    name = os.path.basename(os.path.dirname(path)) + "_" + os.path.basename(path)
    img = bpy.data.images.get(name)
    if img is None:
        img = bpy.data.images.load(path, check_existing=True)
        img.name = name
    img.colorspace_settings.name = colorspace
    return img


def _pbr_set(folder: str) -> dict[str, bpy.types.Image | None]:
    d = os.path.join(PBR_ROOT, folder)
    return {
        "diff": _load_image(os.path.join(d, "diff.jpg"), "sRGB"),
        "rough": _load_image(os.path.join(d, "rough.jpg"), "Non-Color"),
        "nor": _load_image(os.path.join(d, "nor_gl.jpg"), "Non-Color"),
        "ao": _load_image(os.path.join(d, "ao.jpg"), "Non-Color"),
    }


def make_scanned_material(
    name: str,
    folder: str,
    *,
    scale: float = 0.35,
    tint: tuple[float, float, float] = (1.0, 1.0, 1.0),
    tint_mix: float = 0.0,
    rough_bias: float = 0.0,
    rough_scale: float = 1.0,
    normal_strength: float = 0.65,
    macro_var: float = 0.08,
    ao_strength: float = 0.45,
    box_blend: float = 0.25,
    use_uv: bool = False,
) -> bpy.types.Material:
    """Create a tile-free PBR material using scanned maps plus world-space macro breakup."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    src_socket = tex_coord.outputs["UV"] if use_uv else tex_coord.outputs["Object"]
    nt.links.new(src_socket, mapping.inputs["Vector"])

    maps = _pbr_set(folder)

    def add_img(img: bpy.types.Image | None) -> bpy.types.Node | None:
        if img is None:
            return None
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        if not use_uv:
            node.projection = "BOX"
            node.projection_blend = box_blend
        nt.links.new(mapping.outputs["Vector"], node.inputs["Vector"])
        return node

    diff_n = add_img(maps["diff"])
    rough_n = add_img(maps["rough"])
    nor_n = add_img(maps["nor"])
    ao_n = add_img(maps["ao"])

    # Color chain: scanned diffuse -> tint -> macro dirt/weathering -> cavity AO.
    col_out = None
    if diff_n is not None:
        col_out = diff_n.outputs["Color"]
        if tint_mix > 0.0:
            mix_tint = nt.nodes.new("ShaderNodeMix")
            mix_tint.data_type = "RGBA"
            mix_tint.blend_type = "MIX"
            mix_tint.inputs["Factor"].default_value = tint_mix
            mix_tint.inputs["B"].default_value = (*tint, 1.0)
            nt.links.new(col_out, mix_tint.inputs["A"])
            col_out = mix_tint.outputs["Result"]
        elif tint != (1.0, 1.0, 1.0):
            mul_tint = nt.nodes.new("ShaderNodeMix")
            mul_tint.data_type = "RGBA"
            mul_tint.blend_type = "MULTIPLY"
            mul_tint.inputs["Factor"].default_value = 1.0
            mul_tint.inputs["B"].default_value = (*tint, 1.0)
            nt.links.new(col_out, mul_tint.inputs["A"])
            col_out = mul_tint.outputs["Result"]
    else:
        bsdf.inputs["Base Color"].default_value = (*tint, 1.0)

    # Low-frequency world-space weathering to kill visible tiling and add subtropical aging.
    if col_out is not None and macro_var > 0.0:
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 0.08
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.65
        nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.25
        ramp.color_ramp.elements[0].color = (1.0 - macro_var, 1.0 - macro_var * 1.05, 1.0 - macro_var * 1.12, 1.0)
        ramp.color_ramp.elements[1].position = 0.78
        ramp.color_ramp.elements[1].color = (1.0 + macro_var * 0.35, 1.0 + macro_var * 0.3, 1.0 + macro_var * 0.25, 1.0)
        nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

        mul_macro = nt.nodes.new("ShaderNodeMix")
        mul_macro.data_type = "RGBA"
        mul_macro.blend_type = "MULTIPLY"
        mul_macro.inputs["Factor"].default_value = 1.0
        nt.links.new(col_out, mul_macro.inputs["A"])
        nt.links.new(ramp.outputs["Color"], mul_macro.inputs["B"])
        col_out = mul_macro.outputs["Result"]

    if col_out is not None and ao_n is not None and ao_strength > 0.0:
        mul_ao = nt.nodes.new("ShaderNodeMix")
        mul_ao.data_type = "RGBA"
        mul_ao.blend_type = "MULTIPLY"
        mul_ao.inputs["Factor"].default_value = ao_strength
        nt.links.new(col_out, mul_ao.inputs["A"])
        nt.links.new(ao_n.outputs["Color"], mul_ao.inputs["B"])
        col_out = mul_ao.outputs["Result"]

    if col_out is not None:
        nt.links.new(col_out, bsdf.inputs["Base Color"])

    if rough_n is not None:
        math_m = nt.nodes.new("ShaderNodeMath")
        math_m.operation = "MULTIPLY_ADD"
        math_m.use_clamp = True
        math_m.inputs[1].default_value = rough_scale
        math_m.inputs[2].default_value = rough_bias
        nt.links.new(rough_n.outputs["Color"], math_m.inputs[0])
        nt.links.new(math_m.outputs["Value"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = max(0.05, min(0.95, 0.55 + rough_bias))

    if nor_n is not None and normal_strength > 0.0:
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(nor_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_architectural_glass(name: str = "Doral_Glass") -> bpy.types.Material:
    """Luxury resort glass: reflects cerulean Miami sky & palms while showing dark rooms, drapes & warm chandeliers inside."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    trans.inputs["Color"].default_value = (0.14, 0.16, 0.17, 1.0)
    glossy = nt.nodes.new("ShaderNodeBsdfGlossy")
    glossy.inputs["Color"].default_value = (0.82, 0.90, 1.0, 1.0)
    glossy.inputs["Roughness"].default_value = 0.014
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.28
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.24, 0.24, 0.24, 1.0)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.86, 0.86, 0.86, 1.0)
    nt.links.new(lw.outputs["Fresnel"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix.inputs[1])
    nt.links.new(glossy.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def make_metal(
    name: str,
    color: tuple[float, float, float],
    metallic: float = 0.92,
    roughness: float = 0.32,
) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def make_emissive(
    name: str,
    color: tuple[float, float, float],
    strength: float = 12.0,
) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    bsdf.inputs["Roughness"].default_value = 0.18
    return mat


def make_cloth_color(name: str, color: tuple[float, float, float], roughness: float = 0.82) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = make_scanned_material(
        name,
        "fabric_pattern_07",
        scale=1.8,
        tint=color,
        tint_mix=0.0,
        rough_bias=roughness - 0.55,
        rough_scale=0.5,
        normal_strength=0.45,
        macro_var=0.05,
        ao_strength=0.35,
    )
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.35
    return mat


def build_doral_materials() -> dict[str, bpy.types.Material]:
    """Return the calibrated set of photorealistic Trump National Doral materials (warm white in sun, no green cast)."""
    return {
        # Warm Florida cream stucco measured from the photos (#f0e2c6, no grey concrete.)
        "stucco": make_scanned_material(
            "Doral_Cream_Stucco", "white_plaster_02",
            scale=0.22, tint=(0.94, 0.88, 0.77), tint_mix=0.86,
            rough_scale=0.78, rough_bias=0.14, normal_strength=0.42, macro_var=0.04, ao_strength=0.30,
        ),
        # Warm cream carved limestone for Corinthian columns, balusters, statues, cornices (#f6ecda)
        "trim": make_scanned_material(
            "Doral_Carved_Limestone", "white_plaster_02",
            scale=0.38, tint=(0.97, 0.93, 0.85), tint_mix=0.88,
            rough_scale=0.70, rough_bias=0.08, normal_strength=0.38, macro_var=0.03, ao_strength=0.30,
        ),
        # Warm golden travertine stone for column plinths, terrace slabs, steps (#ebdab8)
        "travertine": make_scanned_material(
            "Doral_Travertine", "marble_01",
            scale=0.30, tint=(0.92, 0.84, 0.71), tint_mix=0.80,
            rough_scale=0.66, rough_bias=0.08, normal_strength=0.34, macro_var=0.04, ao_strength=0.30,
        ),
        # Warm cream coffered soffit under porte-cochere ceiling catching golden bounced paving light
        "soffit": make_scanned_material(
            "Doral_Coffered_Soffit", "white_plaster_02",
            scale=0.32, tint=(0.96, 0.90, 0.79), tint_mix=0.84,
            rough_scale=0.82, rough_bias=0.12, normal_strength=0.22, macro_var=0.03, ao_strength=0.32,
        ),
        # Sun-baked Spanish terracotta barrel roof tiles
        "terracotta": make_scanned_material(
            "Doral_Terracotta_Tiles", "clay_roof_tiles_02",
            scale=0.62, tint=(0.82, 0.36, 0.18), tint_mix=0.42,
            rough_scale=0.76, rough_bias=0.06, normal_strength=1.50, macro_var=0.12, ao_strength=0.72,
            use_uv=True,
        ),
        # Terracotta ridge tiles
        "ridge": make_scanned_material(
            "Doral_Terracotta_Ridge", "roof_tiles_14",
            scale=0.70, tint=(0.78, 0.34, 0.16), tint_mix=0.45,
            rough_scale=0.74, rough_bias=0.08, normal_strength=1.0, macro_var=0.08, ao_strength=0.58,
        ),
        # Flat pale limestone roof deck
        "roof_deck": make_scanned_material(
            "Doral_Roof_Deck", "pavement_02",
            scale=0.18, tint=(0.88, 0.84, 0.77), tint_mix=0.45,
            rough_scale=0.90, rough_bias=0.12, normal_strength=0.45, macro_var=0.10, ao_strength=0.45,
        ),
        # Warm stone motor-court pavers
        "paving": make_scanned_material(
            "Doral_Court_Paving", "pavement_02",
            scale=0.42, tint=(0.92, 0.85, 0.74), tint_mix=0.28,
            rough_scale=0.85, rough_bias=0.08, normal_strength=0.85, macro_var=0.12, ao_strength=0.55,
        ),
        # Warm travertine arrival porch stones
        "porch_stone": make_scanned_material(
            "Doral_Porch_Stone", "rock_tile_floor",
            scale=0.48, tint=(0.92, 0.85, 0.73), tint_mix=0.38,
            rough_scale=0.70, rough_bias=0.06, normal_strength=0.72, macro_var=0.09, ao_strength=0.50,
        ),
        "glass": make_architectural_glass("Doral_Glass"),
        "window_frame": make_scanned_material(
            "Doral_Window_Frame", "white_plaster_02",
            scale=0.6, tint=(0.97, 0.94, 0.89), tint_mix=0.78,
            rough_scale=0.42, rough_bias=0.02, normal_strength=0.15, macro_var=0.03, ao_strength=0.25,
        ),
        # Deep shaded luxury lobby/room interior behind reflective glass (never washes out.)
        "interior_wall": make_scanned_material(
            "Doral_Interior_Warm", "beige_wall_001",
            scale=0.3, tint=(0.055, 0.048, 0.038), tint_mix=0.85,
            rough_scale=0.92, rough_bias=0.1, normal_strength=0.2, macro_var=0.04, ao_strength=0.3,
        ),
        "curtain": make_cloth_color("Doral_Curtain_Cream", (0.44, 0.38, 0.30), roughness=0.88),
        "carpet_red": make_cloth_color("Doral_VIP_Carpet", (0.56, 0.055, 0.075), roughness=0.90),
        "bronze": make_metal("Doral_Aged_Bronze", (0.09, 0.075, 0.055), metallic=0.88, roughness=0.34),
        "iron": make_metal("Doral_Wrought_Iron", (0.045, 0.045, 0.05), metallic=0.85, roughness=0.38),
        "brass": make_metal("Doral_Polished_Brass", (0.86, 0.67, 0.28), metallic=0.96, roughness=0.20),
        "lantern_glow": make_emissive("Doral_Lantern_Glow", (1.0, 0.78, 0.42), strength=16.0),
        "chandelier_glow": make_emissive("Doral_Chandelier_Glow", (1.0, 0.82, 0.48), strength=7.5),
        "foliage_dark": make_cloth_color("Doral_Planter_Foliage", (0.06, 0.17, 0.05), roughness=0.58),
        "flower_red": make_cloth_color("Doral_Flower_Red", (0.64, 0.07, 0.11), roughness=0.70),
    }
