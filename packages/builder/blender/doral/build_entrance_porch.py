"""Build the low, wide Trump National Doral main entrance Porte-Cochere & low clubhouse reception.

Matches the photos:
- Low wide classical cornice beam (eave z=4.15..4.85m, width 34m spanning y=-17..+17m)
- Red Spanish terracotta barrel-tile hipped roof directly above the beam (z=4.85..6.85m, no white balcony rail)
- 12 thick fluted cream Corinthian columns on square plinths supporting the porch beam
- Shaded recessed soffit with 24 warm glowing recessed circular downlights
- Low warm cream 2-storey entrance lobby behind + twin small rooftop chimneys + low north pro-shop pavilion

Exports:
  entrance-porch/doral-porte-cochere-{near,mid,far}.glb

Usage:
  blender --background --factory-startup --python packages/builder/blender/doral/build_entrance_porch.py
"""
import math
import os
import bmesh
import bpy
from mathutils import Matrix, Vector

OUT_DIR = os.path.join(os.environ.get("DORAL_PARTS", ""), "entrance-porch")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _hash2(ix, iy, seed=0):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def make_packed_image(name, size, pixel_fn):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False, float_buffer=False)
    pixels = [0.0] * (size * size * 4)
    idx = 0
    for y in range(size):
        fy = y / float(size)
        for x in range(size):
            fx = x / float(size)
            r, g, b = pixel_fn(x, y, fx, fy)
            pixels[idx] = max(0.0, min(1.0, r))
            pixels[idx + 1] = max(0.0, min(1.0, g))
            pixels[idx + 2] = max(0.0, min(1.0, b))
            pixels[idx + 3] = 1.0
            idx += 4
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def make_tex_mat(name, img, roughness=0.78, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_mat(name, color, roughness=0.75, metallic=0.0, emit=0.0, emit_col=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emit > 0:
        bsdf.inputs["Emission Color"].default_value = (*(emit_col or color), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    return mat


def assign_box_uvs(bm, scale=0.45):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def make_terracotta_mat():
    """Spanish terracotta barrel clay roof tile texture with deep curved tile flute shadows."""
    def px(x, y, fx, fy):
        # Vertical barrel-tile flutes across X, horizontal overlap step courses along Y
        flute = 0.5 + 0.5 * math.sin(fx * math.tau * 12.0)
        course = (fy * 8.0) % 1.0
        lip = 0.55 if course < 0.14 else 1.0
        var = 0.88 + 0.20 * _hash2(x // 10, y // 16, 17)
        sh = (0.58 + 0.42 * flute) * lip * var
        return (0.64 * sh, 0.30 * sh, 0.20 * sh)
    img = make_packed_image("Porch_Terracotta_Tex", 128, px)
    return make_tex_mat("Porch_Terracotta_Tile", img, roughness=0.72)


def make_stucco_mat():
    """Warm South Florida cream-ochre stucco matching the photos."""
    def px(x, y, fx, fy):
        h = 0.6 * _hash2(x // 2, y // 2, 7) + 0.4 * _hash2(x, y, 19)
        v = 0.92 + 0.10 * h
        return (0.82 * v, 0.72 * v, 0.58 * v)
    img = make_packed_image("Porch_Stucco_Tex", 128, px)
    return make_tex_mat("Porch_Warm_Stucco", img, roughness=0.82)


def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx):
    m = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_idx


def add_fluted_column(bm, cx, cy, z0, z1, radius, segs, mat_stone, mat_trim):
    """Thick fluted cream Corinthian column with square base plinth, torus, shaft, and capital."""
    # Square plinth + molded collar
    add_box(bm, cx, cy, z0 + 0.32, radius * 2.55, radius * 2.55, 0.64, mat_trim)
    add_box(bm, cx, cy, z0 + 0.72, radius * 2.25, radius * 2.25, 0.18, mat_stone)
    # Fluted tapered shaft
    z_bot, z_top = z0 + 0.80, z1 - 0.58
    rings = []
    for k in range(3):
        t = k / 2.0
        zz = z_bot + t * (z_top - z_bot)
        r_base = radius * (1.0 - 0.08 * t)
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            flute = 1.0 - (0.045 * (0.5 + 0.5 * math.cos(a * (segs // 2))) if segs >= 16 else 0.0)
            rr = r_base * flute
            ring.append(bm.verts.new((cx + rr * math.cos(a), cy + rr * math.sin(a), zz)))
        rings.append(ring)
    for j in range(len(rings) - 1):
        r0, r1 = rings[j], rings[j + 1]
        for i in range(segs):
            i2 = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[i2], r1[i2], r1[i]))
            f.material_index = mat_stone
            f.smooth = True
    # Carved Corinthian capital flare + abacus slab
    add_box(bm, cx, cy, z1 - 0.34, radius * 2.30, radius * 2.30, 0.44, mat_stone)
    add_box(bm, cx, cy, z1 - 0.08, radius * 2.75, radius * 2.75, 0.16, mat_trim)


def add_hipped_roof(bm, cx, cy, z_eave, z_ridge, sx, sy, ridge_y_len, mat_idx):
    """Clean hipped Spanish terracotta roof directly above the cornice beam."""
    hx, hy = sx * 0.5, sy * 0.5
    ry = ridge_y_len * 0.5
    v0 = bm.verts.new((cx - hx, cy - hy, z_eave))
    v1 = bm.verts.new((cx + hx, cy - hy, z_eave))
    v2 = bm.verts.new((cx + hx, cy + hy, z_eave))
    v3 = bm.verts.new((cx - hx, cy + hy, z_eave))
    r0 = bm.verts.new((cx, cy - ry, z_ridge))
    r1 = bm.verts.new((cx, cy + ry, z_ridge))
    faces = [
        (v1, v2, r1, r0),  # East front slope (facing Lion Fountain.)
        (v3, v0, r0, r1),  # West rear slope
        (v0, v1, r0),      # South hip
        (v2, v3, r1),      # North hip
    ]
    for verts in faces:
        f = bm.faces.new(verts)
        f.material_index = mat_idx


def build_porte_cochere(lod="near"):
    clear_scene()
    col = bpy.context.scene.collection

    # Materials (0..8)
    m_stucco = make_stucco_mat()                                                      # 0 warm cream stucco
    m_trim = make_mat("Porch_Cream_Trim", (0.76, 0.66, 0.52), roughness=0.76)         # 1 molded limestone cornice
    m_tile = make_terracotta_mat()                                                    # 2 red Spanish clay barrel tiles
    m_soffit = make_mat("Porch_Shaded_Soffit", (0.24, 0.165, 0.105), roughness=0.92, emit=0.22, emit_col=(0.65, 0.44, 0.22))  # 3 warm downlight-lit porch soffit
    m_lamp = make_mat("Porch_Ceiling_Downlight", (1.0, 0.72, 0.28), roughness=0.08, emit=6.5, emit_col=(1.0, 0.64, 0.16))    # 4 bright warm amber downlights
    m_glass = make_mat("Porch_Lobby_Glass", (0.04, 0.035, 0.03), roughness=0.06)       # 5 lobby French doors
    m_interior = make_mat("Porch_Lobby_Interior_Warm", (1.0, 0.74, 0.36), roughness=0.75, emit=3.2, emit_col=(1.0, 0.72, 0.28))  # 6 glowing warm lobby behind columns
    m_dark = make_mat("Porch_Bronze_Trim", (0.12, 0.10, 0.08), roughness=0.45, metallic=0.4)  # 7 bronze fixtures
    m_hydrant = make_mat("Porch_Red_Hydrant", (0.68, 0.08, 0.06), roughness=0.42)     # 8 red fire hydrant by Pro-Shop

    bm = bmesh.new()
    col_segs = 20 if lod == "near" else (12 if lod == "mid" else 8)
    tile_step = 0.34 if lod == "near" else (0.72 if lod == "mid" else 1.50)

    # 1. LOW, WIDE PORTE-COCHERE PORCH (x in [-25.0, -10.8], y in [-17.5, +17.5], eave z=4.15..4.88m)
    # Continuous multi-step horizontal cornice beam (no white balcony balustrade.)
    add_box(bm, -17.9, 0.0, 4.46, 14.4, 35.0, 0.56, 1)   # main architrave beam
    add_box(bm, -17.9, 0.0, 4.82, 14.9, 35.6, 0.18, 1)   # projecting cornice molding
    add_box(bm, -17.9, 0.0, 4.16, 13.8, 34.2, 0.08, 3)   # shaded ceiling soffit panel

    # Recessed coffered soffit ceiling cross-beams under canopy
    for y_beam in (-11.0, -4.4, 4.4, 11.0):
        add_box(bm, -17.9, y_beam, 4.08, 13.6, 0.44, 0.16, 3)
    for x_beam in (-11.2, -16.2, -21.2):
        add_box(bm, x_beam, 0.0, 4.08, 0.44, 34.0, 0.16, 3)

    # 24 WARM GLOWING RECESSED CEILING LAMPS clearly visible under the porch beam.
    for lx in (-12.2, -15.4, -18.8, -22.2):
        for ly in (-13.5, -8.5, -4.2, -1.6, 1.6, 4.2, 8.5, 13.5):
            # Recessed bronze ring + warm bright glowing amber downlight lens
            add_box(bm, lx, ly, 4.10, 0.28, 0.28, 0.04, 7)
            add_box(bm, lx, ly, 4.02, 0.22, 0.22, 0.06, 4)

    # 2. RED TERRACOTTA BARREL-TILE HIPPED ROOF DIRECTLY ABOVE THE BEAM (z=4.90..6.85m, no balcony.)
    add_hipped_roof(bm, -17.9, 0.0, 4.90, 6.85, 15.2, 36.0, 22.0, 2)
    # Sculpted half-round red terracotta barrel-tile eave noses along the entire 36m front eave.
    n_tiles = max(12, int(35.6 / tile_step))
    for i in range(n_tiles):
        ty = -17.6 + (i + 0.5) * (35.2 / n_tiles)
        add_box(bm, -10.35, ty, 4.96, 0.36, tile_step * 0.64, 0.16, 2)
        if lod == "near":
            add_box(bm, -10.65, ty, 5.06, 0.55, tile_step * 0.58, 0.13, 2)

    # 3. 12 THICK FLUTED CORINTHIAN COLUMNS (front row at x=-11.5, rear row at x=-22.6)
    front_ys = (-16.2, -10.4, -5.2, 5.2, 10.4, 16.2)
    for cy in front_ys:
        add_fluted_column(bm, -11.5, cy, 0.0, 4.18, 0.42, col_segs, 0, 1)
        add_fluted_column(bm, -22.6, cy, 0.0, 4.18, 0.40, col_segs, 0, 1)

    # 4. LOW WARM-CREAM ENTRANCE RECEPTION BUILDING BEHIND PORTE-COCHERE (x=-25.0..-42.0, z=0..6.4m)
    add_box(bm, -33.5, 0.0, 3.20, 17.0, 42.0, 6.40, 0)
    add_box(bm, -33.5, 0.0, 6.50, 17.6, 42.6, 0.24, 1)
    add_hipped_roof(bm, -33.5, 0.0, 6.62, 8.85, 17.8, 43.0, 28.0, 2)
    # Twin small pale-cream rooftop chimneys & penthouse louver box visible on RIGHT (+Y = North) above porch in the photo
    add_box(bm, -26.5, 5.2, 7.10, 4.0, 6.2, 1.35, 0)
    for chy in (4.0, 5.8):
        add_box(bm, -25.6, chy, 8.10, 0.90, 0.90, 1.15, 0)
        add_box(bm, -25.6, chy, 8.74, 1.12, 1.12, 0.20, 1)

    # Warm glowing recessed lobby windows & main glass entrance doors visible behind the columns
    for wy in (-13.0, -7.8, -2.6, 0.0, 2.6, 7.8, 13.0):
        add_box(bm, -24.92, wy, 1.85, 0.14, 2.2, 3.3, 6)   # warm glowing lobby interior backdrop
        add_box(bm, -24.78, wy, 1.85, 0.06, 2.0, 3.1, 5)   # glossy door glass
        add_box(bm, -24.75, wy, 3.45, 0.18, 2.4, 0.16, 1)  # door header trim

    # 5. LOW SOUTH WING PAVILION (left in the photo) + LOW NORTH PRO-SHOP PAVILION (right in approach photo.)
    # South wing (y = -21..-36, low 1-storey cream facade + terracotta roof)
    add_box(bm, -24.0, -28.0, 2.45, 14.0, 14.0, 4.90, 0)
    add_hipped_roof(bm, -24.0, -28.0, 4.92, 6.75, 14.8, 14.8, 4.0, 2)
    # North Golf Pro-Shop pavilion (y = +23..+39, x = -11..-25, cream colonnade + dark upper clerestory + terracotta roof)
    add_box(bm, -18.0, 31.0, 2.65, 13.0, 16.0, 5.30, 0)
    add_box(bm, -18.0, 31.0, 5.36, 13.4, 16.4, 0.20, 1)
    add_hipped_roof(bm, -18.0, 31.0, 5.46, 7.70, 13.8, 16.8, 7.0, 2)
    # Dark clerestory windows + white portico fascia on Pro-Shop east face
    for cy_win in (27.2, 29.0, 30.8, 32.6, 34.4):
        add_box(bm, -11.42, cy_win, 4.25, 0.16, 1.35, 1.35, 7)
    add_box(bm, -10.8, 30.8, 3.25, 1.8, 9.2, 0.34, 1)
    for py in (26.6, 29.4, 32.2, 35.0):
        add_fluted_column(bm, -10.4, py, 0.0, 3.10, 0.26, max(8, col_segs - 4), 0, 1)
    # Iconic red fire hydrant on lawn edge in front of Pro-Shop
    add_box(bm, -4.5, 23.5, 0.38, 0.26, 0.26, 0.76, 8)

    bm.normal_update()
    assign_box_uvs(bm, scale=0.45)
    me = bpy.data.meshes.new("Doral_LowWidePorteCochere")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Doral_LowWidePorteCochere", me)
    for m in (m_stucco, m_trim, m_tile, m_soffit, m_lamp, m_glass, m_interior, m_dark, m_hydrant):
        obj.data.materials.append(m)
    col.objects.link(obj)

    out_path = os.path.join(OUT_DIR, f"doral-porte-cochere-{lod}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    tris = len(me.polygons)
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported porte-cochere {lod}: {tris} polys, {kb:.0f} KB -> {out_path}")


if __name__ == "__main__":
    for lod in ("near", "mid", "far"):
        build_porte_cochere(lod)
