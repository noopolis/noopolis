"""Reduce a dressed figure, unwrap the casting and project the uncut folds and face into its tangent normal map."""
import json
import os
from pathlib import Path
import subprocess
import sys
import bmesh
import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from stone_pose import pose, ARMS, POET

OUT = Path(os.environ.get("STONE_CASTS", "/tmp/stone-casts"))
TARGET = {**dict.fromkeys(POET, 2496), "reader": 2480, "mantle": 2450, "book": 1940, "raised": 1900, "seated": 1780,
          "resting": 1610, "reaching": 1680, "rider": 1600}
SIDE = 384


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def surface(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points.tolist(), [], faces.tolist())
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    activate(obj)
    return obj


def apply(obj, kind, **settings):
    modifier = obj.modifiers.new(kind, kind)
    for key, value in settings.items():
        setattr(modifier, key, value)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def cast(kind, kit):
    high = surface(kind, *pose(kind, kit))
    apply(high, "REMESH", mode="VOXEL", voxel_size=.0034 if kind in POET else .0035 if kind in ("reader", "mantle") else .0045)
    apply(high, "SMOOTH", factor=.51, iterations=3)
    # Keep only the connected stone under the breast. Trim any whisker of cloth left outside the cut.
    bm = bmesh.new()
    bm.from_mesh(high.data)
    seed = min(bm.verts, key=lambda v: (v.co.x - .10)**2 + v.co.y**2 + (v.co.z - .53)**2)
    if kind in ("resting", "reaching"):
        seed = min(bm.verts, key=lambda v: (v.co.x - .1)**2 + v.co.y**2 + (v.co.z - .09)**2)
    seen, todo = {seed}, [seed]
    while todo:
        current = todo.pop()
        for edge in current.link_edges:
            other = edge.other_vert(current)
            if other not in seen:
                seen.add(other)
                todo.append(other)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in seen], context="VERTS")
    bm.to_mesh(high.data)
    bm.free()
    high.data.update()
    for poly in high.data.polygons:
        poly.use_smooth = True
    low = high.copy()
    low.data = high.data.copy()
    bpy.context.scene.collection.objects.link(low)
    activate(low)
    # More edges at the lips, fingers and book. Long folds tolerate much larger triangles.
    focus = low.vertex_groups.new(name="face")
    focus.add(list(range(len(low.data.vertices))), 1., "REPLACE")
    focus.add([v.index for v in low.data.vertices if v.co.z > .79 and v.co.x > .02], .35, "REPLACE")
    count = sum(len(p.vertices) - 2 for p in low.data.polygons)
    apply(low, "DECIMATE", ratio=TARGET[kind] / count, vertex_group=focus.name, vertex_group_factor=2.2, use_collapse_triangulate=True)
    apply(low, "TRIANGULATE")
    if len(low.data.polygons) > TARGET[kind] + 4:
        apply(low, "DECIMATE", ratio=TARGET[kind] / len(low.data.polygons), use_collapse_triangulate=True)
    print(kind, len(high.data.polygons), "faces to", len(low.data.polygons), "triangles", flush=True)
    if not 1200 <= len(low.data.polygons) <= 2500:
        raise ValueError(f"{kind} has the wrong number of triangles")
    return high, low


def bake(high, low):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.19, island_margin=.005, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    image = bpy.data.images.new("surface", width=SIDE, height=SIDE, alpha=False, is_data=True)
    image.colorspace_settings.name = "Non-Color"
    material = bpy.data.materials.new("surface")
    material.use_nodes = True
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    material.node_tree.nodes.active = node
    low.data.materials.append(material)
    high.select_set(True)
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", use_selected_to_active=True, margin=3,
                        cage_extrusion=.016, max_ray_distance=.038)
    pixels = np.empty(SIDE * SIDE * 4, np.float32)
    image.pixels.foreach_get(pixels)
    rgb = np.rint(pixels.reshape(SIDE, SIDE, 4)[:, :, :3] * 255).astype("u1")
    if rgb[:, :, 0].std() < 7 or rgb[:, :, 2].mean() < 170:
        raise ValueError("The projection missed the casting")
    return rgb


def save(kind, obj, rgb):
    mesh = obj.data
    mesh.calc_tangents()
    p = np.array([v.co[:] for v in mesh.vertices])
    n = np.array([v.normal[:] for v in mesh.vertices])
    uv = np.array([loop.uv[:] for loop in mesh.uv_layers.active.data])
    indices = np.array([loop.vertex_index for loop in mesh.loops])
    tangent = np.array([(*loop.tangent, loop.bitangent_sign) for loop in mesh.loops])
    print("extents", p.min(0).round(3), p.max(0).round(3), "normal spread", round(rgb[:, :, 0].std(), 2), flush=True)
    np.savez(OUT / (kind + ".npz"), p=p, n=n, faces=indices.reshape(-1, 3), uv=uv, tangent=tangent, rgb=rgb)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    people = json.loads(subprocess.check_output(["node", "--conditions=noopolis-source", str(HERE / "stone_people.mjs")]))
    for name in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ARMS):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sculpt, reduced = cast(name, people)
        save(name, reduced, bake(sculpt, reduced))
    from stone_library import write_library
    write_library(OUT)
    write_library(OUT, phone=True)
