import json
import math
import os
import re
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

THIS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(THIS_DIR))
import station_bake_utils as sbu  # noqa: E402
from arrival_photo_palms import PALMS_JSON  # noqa: E402

PARTS = Path(os.environ.get("DORAL_PARTS", ""))
RESECTION_JSON = PARTS / "entrance-builder-verify/arrival-camera-resection.json"
BAKE_DIR = PARTS / "entrance-porch/lightmaps"
CYCLES_OUT = PARTS / "entrance-builder-verify/arrival-r10-cycles.png"

PLANT_MATS = {
    "Arrival_GrassBlade_Mid",
    "Arrival_GrassBlade_Tip",
    "Arrival_GrassBlade_Base",
    "Arrival_HedgeMicroLeaf",
    "Arrival_BedLeaf_Deep",
    "Arrival_BedLeaf_Light",
    "Arrival_HotelFloralCurb",
    "Arrival_HotelGoldHedge",
    "Arrival_WhitePostBlooms",
}
EMISSIVE_OR_GLASS = {
    "Arrival_LampPost_WarmGlow",
    "ProShop_LobbyWarm",
    "ProShop_ReflectiveGlass",
}

def _is_plant(name: str) -> bool:
    return name in PLANT_MATS or name.startswith("Arrival_Person")


# Every crown stands on a trunk read from the photo, without its own.
TRUNK_MATS = re.compile(r"trunk|^MI_MWPalmTree_Bark", re.I)


def _import_glb(path: Path, loc=(0.0, 0.0, 0.0), rot_z=0.0, scale=1.0, lean=(0.0, 0.0)) -> list[bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    added = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    for r in roots:
        r.location = (r.location.x + loc[0], r.location.y + loc[1], r.location.z + loc[2])
        r.rotation_euler = Euler((lean[0], lean[1], rot_z), "XYZ")
        r.scale = (r.scale.x * scale, r.scale.y * scale, r.scale.z * scale)
    bpy.context.view_layer.update()
    return [o for o in added if o.type == "MESH"]


def _set_evening_dusk_sky(strength: float) -> None:
    """Soft overcast evening twilight sky, sun just below the horizon (subtle WNW warm horizon glow,
    zero harsh noon beams -> real soft shade under palms, porch, roof eaves, hedge, and kerb!)."""
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("DoralEveningBakeWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")

    # The photo looks at the bright part of the evening sky: most light comes low from the west-southwest, a weaker
    # rest from everywhere. Flat open ground gets the same light as before, so the colours keep their level.
    nodes, link = nt.nodes, nt.links
    base, lobe, power = 0.26, 2.6, 2.0
    towards = Vector((-0.80, -0.30, 0.75)).normalized()
    level = _ground_light(towards, base, lobe, power)

    def math_node(op, a, b):
        node = nodes.new("ShaderNodeMath")
        node.operation = op
        for socket, value in zip(node.inputs, (a, b)):
            if isinstance(value, float):
                socket.default_value = value
            else:
                link.new(value, socket)
        return node.outputs["Value"]
    dot = nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = towards
    link.new(nodes.new("ShaderNodeTexCoord").outputs["Generated"], dot.inputs[0])
    glow = math_node("POWER", math_node("MAXIMUM", dot.outputs["Value"], 0.0), power)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (0.90, 0.96, 1.08, 1.0)
    mix.inputs["B"].default_value = (1.05, 0.99, 0.92, 1.0)
    link.new(glow, mix.inputs["Factor"])
    link.new(mix.outputs["Result"], bg.inputs["Color"])
    amount = math_node("ADD", math_node("MULTIPLY", glow, lobe), base)
    link.new(math_node("MULTIPLY", amount, strength * 0.87 / level), bg.inputs["Strength"])
    link.new(bg.outputs["Background"], out.inputs["Surface"])


def _ground_light(towards: Vector, base: float, lobe: float, power: float) -> float:
    """Light of that sky on flat open ground, 1.0 for an even sky of strength 1."""
    total, steps = 0.0, 96
    for i in range(steps):
        z = (i + 0.5) / steps
        r = math.sqrt(1 - z * z)
        for k in range(steps):
            a = (k + 0.5) / steps * math.tau
            d = max(0.0, r * math.cos(a) * towards.x + r * math.sin(a) * towards.y + z * towards.z)
            total += (base + lobe * d ** power) * z
    return total * 2.0 / (steps * steps)


def _lamp_specs(resection: dict) -> list[dict]:
    lx, ly, _ = resection["lamp_base"]
    return [
        # Warm glowing ceiling downlights inside the Porte-Cochere porch (2700K golden glow)
        {"type": "AREA", "pos": (-16.0, -8.0, 4.35), "rot": (0.0, 0.0, 0.0), "sx": 4.2, "sy": 4.2, "energy": 3600.0, "color": (1.0, 0.74, 0.36)},
        {"type": "AREA", "pos": (-16.0,  0.0, 4.35), "rot": (0.0, 0.0, 0.0), "sx": 4.2, "sy": 4.2, "energy": 3600.0, "color": (1.0, 0.74, 0.36)},
        {"type": "AREA", "pos": (-16.0,  8.0, 4.35), "rot": (0.0, 0.0, 0.0), "sx": 4.2, "sy": 4.2, "energy": 3200.0, "color": (1.0, 0.74, 0.36)},
        # Warm entrance porch & valet lobby lamps visible behind the palms
        {"type": "POINT", "pos": (-8.0,  7.5, 3.35), "radius": 0.65, "energy": 2400.0, "color": (1.0, 0.72, 0.34)},
        {"type": "POINT", "pos": (-7.0, -21.2, 2.85), "radius": 0.55, "energy": 1800.0, "color": (1.0, 0.74, 0.36)},
        # Subtle warm interior spill under Pro-Shop arches
        {"type": "POINT", "pos": (12.0, 16.5, 3.10), "radius": 0.55, "energy": 1200.0, "color": (1.0, 0.76, 0.42)},
        # The street lamp with four globes on the kerb
        {"type": "POINT", "pos": (lx, ly, 7.0), "radius": 0.45, "energy": 2400.0, "color": (1.0, 0.78, 0.40)},
        # The next lamp of the drive, behind the photo camera
        {"type": "POINT", "pos": (66.0, 6.5, 7.0), "radius": 0.45, "energy": 2400.0, "color": (1.0, 0.78, 0.40)},
    ]


def _separate_plants(arrival_obj: bpy.types.Object) -> tuple[bpy.types.Object, bpy.types.Object | None]:
    """Splits grass blades & hedge micro-leaves onto their own mesh so ground & buildings get 100%
    of the 2048x2048 UV2 lightmap texels while plants get Cycles per-vertex lighting (COLOR_0)."""
    plant_mat_indices = {
        i for i, m in enumerate(arrival_obj.data.materials) if m and _is_plant(m.name)
    }
    if not plant_mat_indices:
        return arrival_obj, None

    bpy.ops.object.select_all(action="DESELECT")
    arrival_obj.select_set(True)
    bpy.context.view_layer.objects.active = arrival_obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")

    has_plant_faces = False
    for p in arrival_obj.data.polygons:
        if p.material_index in plant_mat_indices:
            p.select = True
            has_plant_faces = True

    if not has_plant_faces:
        return arrival_obj, None

    before = set(bpy.data.objects)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    added = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    plant_obj = added[0] if added else None
    if plant_obj:
        plant_obj.name = "Doral_ArrivalPlants"
        arrival_obj.name = "Doral_ArrivalArchGround"
        print(f"  Split arrival-details -> ArchGround={len(arrival_obj.data.polygons)} polys, Plants={len(plant_obj.data.polygons)} polys")
    return arrival_obj, plant_obj


def _bake_dual_gi_for_objects(
    targets: list[bpy.types.Object],
    lamp_specs: list[dict],
    out_dir: Path,
    prefix: str,
    res: int = 2048,
    sky_strength: float = 1.65,
    samples: int = 1024,
) -> tuple[bpy.types.Image, bpy.types.Image]:
    """Exact 1024-sample Cycles Metal GPU dual GI lightmap baker + OIDN (Albedo+Normal) denoise."""
    out_dir.mkdir(parents=True, exist_ok=True)

    # Smart-UV unwrap UVMap_Light (channel 1) on all targets
    bpy.ops.object.select_all(action="DESELECT")
    for o in targets:
        mesh = o.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        lm_uv = mesh.uv_layers.get("UVMap_Light") or mesh.uv_layers.new(name="UVMap_Light")
        mesh.uv_layers.active = lm_uv
        mesh.uv_layers.active_index = 1
        o.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.004,
        area_weight=1.0,
        correct_aspect=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    scene = bpy.context.scene
    sbu._configure_cycles_gpu(scene)
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.008
    scene.cycles.transparent_max_bounces = 16
    scene.render.bake.target = "IMAGE_TEXTURES"
    scene.render.bake.margin = 10
    scene.render.bake.margin_type = "EXTEND"

    lamp_col = bpy.data.collections.new("TmpBakeLamps")
    scene.collection.children.link(lamp_col)
    for idx, spec in enumerate(lamp_specs):
        ltype = spec.get("type", "AREA")
        ld = bpy.data.lights.new(f"BakeLamp_{idx}", type=ltype)
        ld.energy = float(spec["energy"])
        ld.color = tuple(spec["color"])
        if ltype == "AREA":
            ld.shape = "RECTANGLE"
            ld.size = float(spec.get("sx", 1.0))
            ld.size_y = float(spec.get("sy", 1.0))
        elif ltype == "POINT":
            ld.shadow_soft_size = float(spec.get("radius", 0.35))
        lo = bpy.data.objects.new(f"BakeLamp_{idx}", ld)
        lo.location = Vector(spec["pos"])
        lo.rotation_euler = tuple(spec.get("rot", (0.0, 0.0, 0.0)))
        lamp_col.objects.link(lo)

    def _bake_raw(img_name: str, bake_type: str, pass_filter: set[str], n_samples: int, sky_val: float, lamps_on: bool) -> bpy.types.Image:
        img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=True)
        try:
            img.colorspace_settings.name = "Non-Color" if bake_type == "NORMAL" else "Linear Rec.709"
        except Exception:
            pass
        scene.cycles.samples = n_samples
        scene.cycles.use_denoising = False
        _set_evening_dusk_sky(sky_val)
        lamp_col.hide_render = not lamps_on

        tmp_nodes = []
        seen = set()
        for o in targets:
            for mat in o.data.materials:
                if mat and mat.use_nodes and mat not in seen:
                    seen.add(mat)
                    nt = mat.node_tree
                    node = nt.nodes.new("ShaderNodeTexImage")
                    node.image = img
                    nt.nodes.active = node
                    tmp_nodes.append((nt, node))

        bpy.ops.object.select_all(action="DESELECT")
        for o in targets:
            o.data.uv_layers.active_index = 1
            o.select_set(True)
        bpy.context.view_layer.objects.active = targets[0]
        if bake_type == "NORMAL":
            scene.render.bake.normal_space = "OBJECT"
            bpy.ops.object.bake(type="NORMAL", use_clear=True, margin=10)
        else:
            bpy.ops.object.bake(type="DIFFUSE", pass_filter=pass_filter, use_clear=True, margin=10)

        for nt, node in tmp_nodes:
            nt.nodes.remove(node)
        return img

    print(f"[{prefix}] Baking Albedo & Normal guides ({res}px)...")
    albedo_img = _bake_raw(f"{prefix}_LmAlbedo", "DIFFUSE", {"COLOR"}, 4, 0.0, False)
    normal_img = _bake_raw(f"{prefix}_LmNormal", "NORMAL", set(), 4, 0.0, False)
    print(f"[{prefix}] Baking Sky GI ({samples} samples, Cycles Metal GPU)...")
    sky_raw = _bake_raw(f"{prefix}_LmSkyRaw", "DIFFUSE", {"DIRECT", "INDIRECT"}, samples, sky_strength, False)
    print(f"[{prefix}] Baking Warm Porch/Street Lamp GI ({samples} samples, Cycles Metal GPU)...")
    lamp_raw = _bake_raw(f"{prefix}_LmLampRaw", "DIFFUSE", {"DIRECT", "INDIRECT"}, samples, 0.0, True)

    print(f"[{prefix}] Running OIDN (HDR + Albedo + Normal) denoise...")
    img_sky = sbu._oidn_denoise_lightmap(sky_raw, albedo_img, normal_img, str(out_dir / f"{prefix}_LmSky.png"), res)
    img_lamp = sbu._oidn_denoise_lightmap(lamp_raw, albedo_img, normal_img, str(out_dir / f"{prefix}_LmLamp.png"), res)

    for raw in (albedo_img, normal_img, sky_raw, lamp_raw):
        bpy.data.images.remove(raw)
    for o in targets:
        o.data.uv_layers.active_index = 0
    for lo in list(lamp_col.objects):
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.collections.remove(lamp_col)
    return img_sky, img_lamp
