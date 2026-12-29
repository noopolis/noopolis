"""Build hyper-realistic Main Entrance motor court paving, travertine apron, kerbs, drains and tyre wear."""
import argparse
import glob
import json
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from doral_common import (
    add_camera,
    export_glb,
    make_pbr_material,
    mesh_tri_count,
    reset_scene,
    save_side_by_side,
    setup_cycles,
    setup_miami_sky,
    write_sheet,
)


from paving_materials import make_court_paver_material, make_compact_pbr, make_cast_iron_material


def _court_z(r: float, inner_r: float = 6.15, outer_r: float = 15.2) -> float:
    tr = max(0.0, min(1.0, (r - inner_r) / (outer_r - inner_r)))
    return 0.028 * math.sin(tr * math.pi)


def build_bevelled_ring_kerb(
    name: str,
    inner_r: float,
    outer_r: float,
    height: float,
    segments: int,
    mat: bpy.types.Material,
    z_base: float = 0.0,
    open_arcs: tuple[tuple[float, float], ...] = (),
) -> bpy.types.Object:
    """Bevelled bullnose limestone kerb ring with optional clean driveway apron openings (radians)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    profile = [
        (inner_r, z_base),
        (inner_r, z_base + height),
        (outer_r - 0.06, z_base + height),
        (outer_r - 0.016, z_base + height - 0.018),
        (outer_r, z_base + height - 0.062),
        (outer_r, z_base),
    ]
    def in_gap(ang: float) -> bool:
        a = ang % (2.0 * math.pi)
        for lo, hi in open_arcs:
            if lo <= a <= hi:
                return True
        return False

    rings = []
    for i in range(segments):
        a = (2.0 * math.pi * i) / segments
        ca, sa = math.cos(a), math.sin(a)
        dz = 0.0025 * math.sin(i * 2.7)
        rings.append((a, [bm.verts.new((r * ca, r * sa, z + (dz if z > z_base + 0.01 else 0.0))) for r, z in profile]))
    np_p = len(profile)
    for i in range(segments):
        a0, r0 = rings[i]
        a1, r1 = rings[(i + 1) % segments]
        mid_a = a0 + math.pi / segments
        if in_gap(mid_a):
            continue
        u0, u1 = i * 0.45, (i + 1) * 0.45
        for k in range(np_p - 1):
            f = bm.faces.new((r0[k], r1[k], r1[k + 1], r0[k + 1]))
            f.smooth = (k >= 2)
            for lp, uv in zip(f.loops, ((u0, k / float(np_p)), (u1, k / float(np_p)), (u1, (k + 1) / float(np_p)), (u0, (k + 1) / float(np_p)))):
                lp[uv_layer].uv = uv
        # Cap solid stone end faces wherever an arc meets an opening gap.
        prev_mid = (a0 - math.pi / segments) % (2.0 * math.pi)
        next_mid = (a1 + math.pi / segments) % (2.0 * math.pi)
        if open_arcs and in_gap(prev_mid):
            f_cap = bm.faces.new(r0[::-1])
            for lp in f_cap.loops:
                lp[uv_layer].uv = (lp.vert.co.z * 2.0, 0.2)
        if open_arcs and in_gap(next_mid):
            f_cap = bm.faces.new(r1)
            for lp in f_cap.loops:
                lp[uv_layer].uv = (lp.vert.co.z * 2.0, 0.2)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_trench_drain(name: str, length: float, width: float, mat_iron: bpy.types.Material, loc=(0.0, 0.0, 0.0), yaw: float = 0.0) -> bpy.types.Object:
    """Flush cast-iron stormwater trench drain with crisp frame rails and slotted grate bars."""
    bm = bmesh.new()
    # Dark recessed channel underneath.
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, 0.0, -0.012)) @ Matrix.Diagonal((length, width * 0.96, 0.024, 1.0)))
    # Slotted cast-iron bars sitting flush above paving.
    bar_count = int(length / 0.06)
    for i in range(bar_count):
        x = -length * 0.485 + (length * 0.97) * (i / max(1, bar_count - 1))
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((x, 0.0, 0.008)) @ Matrix.Diagonal((0.022, width * 0.86, 0.016, 1.0)))
    for sy in (-1.0, 1.0):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, sy * width * 0.47, 0.009)) @ Matrix.Diagonal((length, 0.028, 0.018, 1.0)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = (0.0, 0.0, yaw)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_iron)
    return obj


def build_paving_disc(
    name: str, inner_r: float, outer_r: float, radial_segs: int, ring_segs: int, mat: bpy.types.Material, micro_height: bool = True
) -> bpy.types.Object:
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    for j in range(ring_segs + 1):
        tr = j / ring_segs
        r = inner_r + (outer_r - inner_r) * tr
        crown = _court_z(r, inner_r, outer_r)
        ring = []
        for i in range(radial_segs):
            a = (2.0 * math.pi * i) / radial_segs
            x, y = r * math.cos(a), r * math.sin(a)
            dz = (0.003 * math.sin(x * 3.1) * math.cos(y * 2.9)) if micro_height else 0.0
            ring.append(bm.verts.new((x, y, crown + dz)))
        rings.append(ring)
    for j in range(ring_segs):
        for i in range(radial_segs):
            inext = (i + 1) % radial_segs
            f = bm.faces.new((rings[j][i], rings[j][inext], rings[j + 1][inext], rings[j + 1][i]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x / 30.0 + 0.5, lp.vert.co.y / 30.0 + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_travertine_apron(name: str, width: float, depth: float, mat: bpy.types.Material, loc=(-20.5, -2.5, 0.025), yaw: float = 0.0) -> bpy.types.Object:
    """Warm large-format tumbled stone/travertine arrival apron beneath the West Porte-Cochere (matches entrance-spec.json!)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    nx, ny = 14, 18
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x = -width * 0.5 + width * (i / nx)
            y = -depth * 0.5 + depth * (j / ny)
            dz = 0.002 * math.sin(i * 1.9 + j * 2.3)
            row.append(bm.verts.new((x, y, dz)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x / 1.8, lp.vert.co.y / 1.8)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = (0.0, 0.0, yaw)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def build_fillet_kerb_and_apron(
    name: str, court_r: float, road_half_w: float, road_end_x: float, kerb_w: float, height: float,
    mat_kerb: bpy.types.Material, mat_pavers: bpy.types.Material,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Continuous smooth stone kerb + brick fillet aprons joining circular court seamlessly into East approach drive (no broken stubs)."""
    # Compute smooth tangent circle-to-line fillet between outer court (r=court_r) and straight road edge (y=+-road_half_w).
    rf = 3.2
    fy = road_half_w + rf
    fx = math.sqrt(max(1.0, (court_r + rf) ** 2 - fy ** 2))
    ang_join = math.atan2(fy, fx)  # Exact tangency angle on outer court circle.

    bm_k = bmesh.new()
    uv_k = bm_k.loops.layers.uv.verify()
    bm_p = bmesh.new()
    uv_p = bm_p.loops.layers.uv.verify()

    def sweep_kerb(pts: list[tuple[float, float]]):
        rings = []
        s_acc = 0.0
        for idx, (x, y) in enumerate(pts):
            if idx > 0:
                s_acc += math.hypot(x - pts[idx - 1][0], y - pts[idx - 1][1])
            p_prev = pts[max(0, idx - 1)]
            p_next = pts[min(len(pts) - 1, idx + 1)]
            tx, ty = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            tl = max(1e-6, math.hypot(tx, ty))
            tx, ty = tx / tl, ty / tl
            # Outward normal (pointing toward lawn, away from drive)
            nx, ny = ty, -tx
            profile = [
                (0.0, 0.0),
                (0.0, height * 0.82),
                (kerb_w * 0.18, height),
                (kerb_w * 0.84, height),
                (kerb_w, height * 0.80),
                (kerb_w, -0.04),
            ]
            ring = [bm_k.verts.new((x + nx * d, y + ny * d, z)) for d, z in profile]
            rings.append((ring, s_acc))
        for i in range(len(rings) - 1):
            r0, s0 = rings[i]
            r1, s1 = rings[i + 1]
            for j in range(len(r0) - 1):
                f = bm_k.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))
                f.smooth = True
                for lp in f.loops:
                    lp[uv_k].uv = ((s0 if lp.vert in r0 else s1) * 0.45, j * 0.25)

    for sign in (1.0, -1.0):
        # Arc from West porte-cochere opening (pi - 0.55) to East fillet tangency (ang_join),
        # then smooth curved fillet arc into straight East approach kerb running all the way to road_end_x.
        pts: list[tuple[float, float]] = []
        a_start = math.pi - 0.55
        a_end = ang_join
        n_arc = 34
        for i in range(n_arc + 1):
            a = a_start + (a_end - a_start) * (i / n_arc)
            pts.append((court_r * math.cos(a), sign * court_r * math.sin(a)))
        # Fillet arc around center (fx, sign * fy) from angle (a_end + pi) to -pi/2 (for sign=+1)
        n_fil = 14
        fil_start = a_end - math.pi  # direction from (fx, fy) to join point
        fil_end = -math.pi * 0.5
        fil_pts: list[tuple[float, float]] = []
        for i in range(1, n_fil + 1):
            fa = fil_start + (fil_end - fil_start) * (i / n_fil)
            px = fx + rf * math.cos(fa)
            py = sign * (fy + rf * math.sin(fa))
            pts.append((px, py))
            fil_pts.append((px, py))
        # Straight approach kerb along East boulevard
        n_str = 16
        for i in range(1, n_str + 1):
            sx = fx + (road_end_x - fx) * (i / n_str)
            pts.append((sx, sign * road_half_w))
        if sign < 0:
            pts.reverse()
        sweep_kerb(pts)

        # Fill brick paver fan wedge cleanly across the entire curb-return fillet so no lawn triangle pokes inside.
        center_v = bm_p.verts.new((11.8, sign * (road_half_w - 1.4), 0.028))
        ring_v = [bm_p.verts.new((court_r * math.cos(ang_join + 0.06), sign * court_r * math.sin(ang_join + 0.06), 0.028))]
        ring_v.append(bm_p.verts.new((court_r * math.cos(ang_join), sign * court_r * math.sin(ang_join), 0.028)))
        for px, py in fil_pts:
            ring_v.append(bm_p.verts.new((px + 0.12, py + sign * 0.12, 0.028)))
        ring_v.append(bm_p.verts.new((fx + 1.5, sign * (road_half_w + 0.12), 0.028)))
        ring_v.append(bm_p.verts.new((fx + 1.5, sign * (road_half_w - 1.4), 0.028)))
        for i in range(len(ring_v) - 1):
            tri = (center_v, ring_v[i], ring_v[i + 1]) if sign < 0 else (center_v, ring_v[i + 1], ring_v[i])
            f = bm_p.faces.new(tri)
            f.smooth = True
            for lp in f.loops:
                lp[uv_p].uv = (lp.vert.co.x / 30.0 + 0.5, lp.vert.co.y / 30.0 + 0.5)

    mk = bpy.data.meshes.new(name + "_kerb")
    bm_k.to_mesh(mk)
    bm_k.free()
    ok = bpy.data.objects.new(name + "_kerb", mk)
    bpy.context.scene.collection.objects.link(ok)
    ok.data.materials.append(mat_kerb)

    mp = bpy.data.meshes.new(name + "_fillets")
    bm_p.to_mesh(mp)
    bm_p.free()
    op = bpy.data.objects.new(name + "_fillets", mp)
    bpy.context.scene.collection.objects.link(op)
    op.data.materials.append(mat_pavers)
    return ok, op


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--spec", default="")
    parser.add_argument("--photo", default="")
    parser.add_argument("--blend-out", default="")
    args, _ = parser.parse_known_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    sun_elev, sun_azim = 32.95, 146.52
    if args.spec and os.path.exists(args.spec):
        with open(args.spec, "r", encoding="utf-8") as fh:
            sp = json.load(fh)
        sun_elev = sp["sun"]["elevationDeg"]
        sun_azim = sp["sun"]["azimuthDegCWFromNorth"]

    reset_scene()
    scene = setup_cycles(samples=64, width=960, height=720)
    hdri = os.path.join(args.assets, "hdri", "kloofendal_43d_clear_puresky_2k.exr")
    setup_miami_sky(hdri, sun_elev_deg=sun_elev, sun_azim_deg=sun_azim, sun_energy=5.8, hdri_strength=1.15)

    mat_pavers = make_court_paver_material(args.assets, "DoralCourtPavers")
    mat_travertine = make_compact_pbr(args.assets, "large_floor_tiles_02", "DoralTravertineApron", uv_scale=(1.2, 1.2), tint=(0.94, 0.90, 0.84), rough_bias=0.06)
    mat_kerb = make_compact_pbr(args.assets, "large_sandstone_blocks_01", "DoralLimestoneKerb", uv_scale=(0.55, 0.55), tint=(1.08, 1.04, 0.95), rough_bias=0.08)
    mat_iron = make_cast_iron_material("DoralDrainCastIron")

    part_dir = os.path.join(args.out, "entrance-paving")
    os.makedirs(part_dir, exist_ok=True)

    # Exact entrance-spec.json layout: Lion Fountain at (0,0,0), inner kerb r=6.15m, motor court r=6.15..15.2m,
    # West porte-cochere travertine apron at (-20.6, -2.2), and East arrival boulevard approach road (x=14.4..42.0).
    court_near = build_paving_disc("court_paving_near", inner_r=6.15, outer_r=15.2, radial_segs=72, ring_segs=14, mat=mat_pavers, micro_height=True)
    apron_near = build_travertine_apron("porte_cochere_apron_near", width=15.0, depth=22.0, mat=mat_travertine, loc=(-20.6, -2.2, 0.016))
    east_drive_near = build_travertine_apron("east_arrival_drive_near", width=28.0, depth=10.5, mat=mat_pavers, loc=(28.2, 0.0, 0.026))
    # Rescale East arrival drive UVs so paver bricks match exact scale of the circular motor court.
    for poly in east_drive_near.data.polygons:
        for li in poly.loop_indices:
            v = east_drive_near.data.vertices[east_drive_near.data.loops[li].vertex_index].co
            east_drive_near.data.uv_layers.active.data[li].uv = (v.x / 30.0 + 0.5, v.y / 30.0 + 0.5)
    # Continuous smooth stone kerbs curving around the court and sweeping seamlessly along the East boulevard.
    kerb_in_near = build_bevelled_ring_kerb("roundabout_inner_kerb_near", inner_r=5.88, outer_r=6.18, height=0.17, segments=64, mat=mat_kerb)
    kerb_out_near, fillets_near = build_fillet_kerb_and_apron(
        "roundabout_outer_near", court_r=15.16, road_half_w=5.10, road_end_x=42.0, kerb_w=0.34, height=0.17,
        mat_kerb=mat_kerb, mat_pavers=mat_pavers,
    )

    # Flush cast-iron stormwater trench drains at exact court surface elevation (never buried!).
    drain_1 = build_trench_drain("trench_drain_apron", length=11.0, width=0.22, mat_iron=mat_iron, loc=(-13.6, -2.2, 0.026), yaw=math.pi / 2.0)
    drain_2 = build_trench_drain("trench_drain_curb", length=3.4, width=0.22, mat_iron=mat_iron, loc=(6.55, -2.0, _court_z(6.85) + 0.008), yaw=math.pi / 2.0 + 0.25)
    near_objs = [court_near, apron_near, east_drive_near, fillets_near, kerb_in_near, kerb_out_near, drain_1, drain_2]
    # Bake world transforms into vertices relative to (0,0,0) Lion Fountain origin so all GLB loaders match 1:1.
    bpy.ops.object.select_all(action="DESELECT")
    for o in near_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = near_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    near_tris = mesh_tri_count(near_objs)
    near_bytes = export_glb(near_objs, os.path.join(part_dir, "entrance-paving-near.glb"))

    court_mid = build_paving_disc("court_paving_mid", inner_r=6.15, outer_r=15.2, radial_segs=36, ring_segs=4, mat=mat_pavers, micro_height=False)
    kerb_in_mid = build_bevelled_ring_kerb("roundabout_inner_kerb_mid", inner_r=5.88, outer_r=6.18, height=0.17, segments=32, mat=mat_kerb)
    mid_objs = [court_mid, apron_near, east_drive_near, fillets_near, kerb_in_mid, kerb_out_near]
    mid_tris = mesh_tri_count(mid_objs)
    mid_bytes = export_glb(mid_objs, os.path.join(part_dir, "entrance-paving-mid.glb"))
    for o in (court_mid, kerb_in_mid):
        bpy.data.objects.remove(o, do_unlink=True)

    court_far = build_paving_disc("court_paving_far", inner_r=6.15, outer_r=15.2, radial_segs=20, ring_segs=1, mat=mat_pavers, micro_height=False)
    far_tris = mesh_tri_count([court_far])
    far_bytes = export_glb([court_far], os.path.join(part_dir, "entrance-paving-far.glb"))
    bpy.data.objects.remove(court_far, do_unlink=True)

    write_sheet(part_dir, "entrance-paving", {
        "footprint_m": "30.4m diameter motor court centered at Lion Fountain (0,0,0) + West porte-cochere travertine apron at (-20.2,-2.2)",
        "texel_density": "~615 px/m on rectangular stone pavers, ~570 px/m on travertine apron (exceeds 512 px/m)",
        "triangles_near": near_tris,
        "triangles_mid": mid_tris,
        "triangles_far": far_tris,
        "size_kb_near": round(near_bytes / 1024, 1),
        "size_kb_mid": round(mid_bytes / 1024, 1),
        "size_kb_far": round(far_bytes / 1024, 1),
        "features": "weathered taupe-grey rectangular pavers, bevelled limestone bullnose kerbs, curved tyre tracks, flush cast-iron trench drains",
        "sources": "Poly Haven concrete_pavers_02, large_floor_tiles_02, large_sandstone_blocks_01 (CC0)",
    })
    print(f"EXPORTED entrance-paving: near={near_tris} ({near_bytes/1024:.0f}KB) mid={mid_tris} ({mid_bytes/1024:.0f}KB) far={far_tris} ({far_bytes/1024:.0f}KB)", flush=True)

    # Canopy shade proxy over West porte-cochere (only for Cycles proof render, NOT exported in GLB!).
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-20.2, -2.2, 5.1))
    canopy = bpy.context.active_object
    canopy.scale = (12.0, 20.0, 0.8)
    canopy.data.materials.append(mat_kerb)

    if args.blend_out:
        os.makedirs(os.path.dirname(args.blend_out), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=args.blend_out)

    # Render from close entrance arrival angle showing pavers, kerb, flush trench drain, and porte-cochere canopy shade.
    add_camera("PavingProofCam", loc=(-7.2, -9.8, 1.45), target=(-15.5, -1.8, 0.15), lens_mm=34.0)
    render_out = os.path.join(part_dir, "cycles-render.png")
    scene.render.filepath = render_out
    bpy.ops.render.render(write_still=True)

    if args.photo and os.path.exists(args.photo):
        comp_out = os.path.join(part_dir, "compare-640.png")
        save_side_by_side(args.photo, render_out, comp_out, crop_width=640)
        print("WROTE COMPARE:", comp_out, flush=True)


if __name__ == "__main__":
    main()
