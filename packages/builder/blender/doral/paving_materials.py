"""Photo-scanned PBR materials for Doral entrance paving, kerbs and cast-iron drains."""
import glob, os, bpy
from doral_common import make_pbr_material

def _find(assets_dir: str, folder: str, pat: str) -> str:
    hits = sorted(glob.glob(os.path.join(assets_dir, "textures", folder, pat)))
    if not hits:
        raise FileNotFoundError(f"Missing texture {folder}/{pat}")
    return hits[0]


def _load_resized_image(path: str, max_dim: int = 1024, non_color: bool = False) -> bpy.types.Image:
    """Load texture and cap resolution to max_dim so GLB stays compact (~1 MB) while keeping >512 px/m tiled."""
    img = bpy.data.images.load(path, check_existing=True)
    if img.size[0] > max_dim or img.size[1] > max_dim:
        img.scale(max_dim, max_dim)
        img.pack()
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    return img


def make_court_paver_material(assets_dir: str, name: str) -> bpy.types.Material:
    """Warm weathered grey-taupe resort stone pavers (matches Doral entrance photos) with tyre tracks & wear."""
    tex_set = "concrete_pavers_02"
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    # 1024px covers ~1.67m x 1.67m => ~615 px/m (exceeds 512 px/m!) across 30m court.
    mp.inputs["Scale"].default_value = (18.0, 18.0, 1.0)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    diff = nt.nodes.new("ShaderNodeTexImage")
    diff.image = _load_resized_image(_find(assets_dir, tex_set, "*Diffuse*"), 1024, False)
    nt.links.new(mp.outputs["Vector"], diff.inputs["Vector"])

    ao = nt.nodes.new("ShaderNodeTexImage")
    ao.image = _load_resized_image(_find(assets_dir, tex_set, "*AO*"), 1024, True)
    nt.links.new(mp.outputs["Vector"], ao.inputs["Vector"])

    rough = nt.nodes.new("ShaderNodeTexImage")
    rough.image = _load_resized_image(_find(assets_dir, tex_set, "*Rough*"), 1024, True)
    nt.links.new(mp.outputs["Vector"], rough.inputs["Vector"])

    norm = nt.nodes.new("ShaderNodeTexImage")
    norm.image = _load_resized_image(_find(assets_dir, tex_set, "*nor_gl*"), 1024, True)
    nt.links.new(mp.outputs["Vector"], norm.inputs["Vector"])

    # Multiply deep stone joint AO + calibrate to sun-baked Florida limestone taupe-grey.
    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.60
    nt.links.new(diff.outputs["Color"], mix_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mix_ao.inputs["B"])

    # Desaturate slightly & calibrate to sun-baked Florida limestone taupe-grey (matches real Doral motor court!).
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = 0.58
    hsv.inputs["Value"].default_value = 0.98
    nt.links.new(mix_ao.outputs["Result"], hsv.inputs["Color"])

    tint = nt.nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    tint.blend_type = "MULTIPLY"
    tint.inputs["Factor"].default_value = 1.0
    nt.links.new(hsv.outputs["Color"], tint.inputs["A"])
    tint.inputs["B"].default_value = (0.95, 0.94, 0.91, 1.0)

    # Curved motorcade tyre-wear tracks around the roundabout loop (r=9.2m and r=11.0m) + macro weathering.
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep.outputs["X"], comb.inputs["X"])
    nt.links.new(sep.outputs["Y"], comb.inputs["Y"])
    vlen = nt.nodes.new("ShaderNodeVectorMath")
    vlen.operation = "LENGTH"
    nt.links.new(comb.outputs["Vector"], vlen.inputs[0])

    sub = nt.nodes.new("ShaderNodeMath")
    sub.operation = "SUBTRACT"
    sub.inputs[1].default_value = 10.0
    nt.links.new(vlen.outputs["Value"], sub.inputs[0])
    absv = nt.nodes.new("ShaderNodeMath")
    absv.operation = "ABSOLUTE"
    nt.links.new(sub.outputs["Value"], absv.inputs[0])
    track_band = nt.nodes.new("ShaderNodeMapRange")
    track_band.inputs["From Min"].default_value = 0.25
    track_band.inputs["From Max"].default_value = 2.4
    track_band.inputs["To Min"].default_value = 0.78
    track_band.inputs["To Max"].default_value = 1.0
    nt.links.new(absv.outputs["Value"], track_band.inputs["Value"])

    # Anti-tiling macro stain / sun-bleaching noise (no repetition across wide court!).
    macro = nt.nodes.new("ShaderNodeTexNoise")
    macro.inputs["Scale"].default_value = 0.16
    macro.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], macro.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value = 0.84
    mr.inputs["To Max"].default_value = 1.14
    nt.links.new(macro.outputs["Fac"], mr.inputs["Value"])

    wear_mul = nt.nodes.new("ShaderNodeMath")
    wear_mul.operation = "MULTIPLY"
    nt.links.new(track_band.outputs["Result"], wear_mul.inputs[0])
    nt.links.new(mr.outputs["Result"], wear_mul.inputs[1])

    col_final = nt.nodes.new("ShaderNodeMix")
    col_final.data_type = "RGBA"
    col_final.blend_type = "MULTIPLY"
    col_final.inputs["Factor"].default_value = 1.0
    nt.links.new(tint.outputs["Result"], col_final.inputs["A"])
    nt.links.new(wear_mul.outputs["Value"], col_final.inputs["B"])
    nt.links.new(col_final.outputs["Result"], bsdf.inputs["Base Color"])

    rmod = nt.nodes.new("ShaderNodeMath")
    rmod.operation = "MULTIPLY"
    nt.links.new(rough.outputs["Color"], rmod.inputs[0])
    nt.links.new(track_band.outputs["Result"], rmod.inputs[1])
    rclamp = nt.nodes.new("ShaderNodeMapRange")
    rclamp.inputs["To Min"].default_value = 0.36
    rclamp.inputs["To Max"].default_value = 0.90
    nt.links.new(rmod.outputs["Value"], rclamp.inputs["Value"])
    nt.links.new(rclamp.outputs["Result"], bsdf.inputs["Roughness"])

    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.15
    nt.links.new(norm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_compact_pbr(assets_dir: str, folder: str, name: str, uv_scale=(1.0, 1.0), tint=(1.0, 1.0, 1.0), rough_bias=0.05) -> bpy.types.Material:
    mat = make_pbr_material(name, os.path.join(assets_dir, "textures", folder), uv_scale=uv_scale, tint=tint, rough_bias=rough_bias, normal_strength=0.95, macro_variation=0.10)
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > 1024:
            node.image.scale(1024, 1024)
            node.image.pack()
    return mat


def make_cast_iron_material(name: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.08, 0.085, 0.09, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.84
    bsdf.inputs["Roughness"].default_value = 0.42
    return mat


