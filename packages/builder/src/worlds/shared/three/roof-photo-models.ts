// Four shared instanced 3D models for real Amsterdam roof bodies (roof-photos.ts):
//   0: chimney stack (brick shaft, stone coping, twin flue pots)
//   1: framed panel (skylights & solar PV panels with sky-reflecting glass, pitched onto roof slope)
//   2: roof terrace (timber/stone deck, perimeter handrail posts & rails, corner planters)
//   3: roof box (dormers on pitched slopes & HVAC machines on flat roofs)
// Each face uses negative-green palette encoding (r = slot 1..4, g = -shade, b = 0 or -7 for glass)
// so a single draw call per model carries per-instance real colours and true-size XYZ dimensions.

const GLASS = -7;

function pushQuad(
  out: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  d: readonly [number, number, number],
  slot: number,
  shade: number,
  blue = 0,
): void {
  const g = -shade;
  out.push(
    a[0], a[1], a[2], slot, g, blue,
    b[0], b[1], b[2], slot, g, blue,
    c[0], c[1], c[2], slot, g, blue,
    a[0], a[1], a[2], slot, g, blue,
    c[0], c[1], c[2], slot, g, blue,
    d[0], d[1], d[2], slot, g, blue,
  );
}

function pushBox(
  out: number[],
  x0: number, x1: number,
  y0: number, y1: number,
  z0: number, z1: number,
  slot: number,
  shade = 1,
  topSlot = slot,
  topBlue = 0,
): void {
  // Top (+Y)
  pushQuad(out, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], topSlot, shade, topBlue);
  // Front (+Z)
  pushQuad(out, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], slot, shade * 0.96);
  // Back (-Z)
  pushQuad(out, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], slot, shade * 0.92);
  // Right (+X)
  pushQuad(out, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], slot, shade * 0.94);
  // Left (-X)
  pushQuad(out, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], slot, shade * 0.94);
}

function buildStackModel(): Float32Array {
  const out: number[] = [];
  // Brick/plaster shaft extending slightly below y=0 so chimneys seat cleanly into sloped roofs.
  pushBox(out, -0.46, 0.46, -0.18, 0.82, -0.46, 0.46, 1, 1.0);
  // Overhanging coping cap.
  pushBox(out, -0.52, 0.52, 0.80, 0.90, -0.52, 0.52, 2, 1.02);
  // Twin flue pots on top.
  pushBox(out, -0.30, -0.08, 0.89, 1.02, -0.14, 0.14, 3, 0.95);
  pushBox(out, 0.08, 0.30, 0.89, 1.02, -0.14, 0.14, 3, 0.95);
  return new Float32Array(out);
}

function buildPanelModel(): Float32Array {
  const out: number[] = [];
  // Outer metal curb / mounting base.
  pushBox(out, -0.50, 0.50, 0.0, 0.82, -0.50, 0.50, 1, 0.94);
  // Crisp raised bezel border around the 4 edges.
  const b = 0.065;
  pushBox(out, -0.50, 0.50, 0.82, 1.00, 0.50 - b, 0.50, 1, 1.0);
  pushBox(out, -0.50, 0.50, 0.82, 1.00, -0.50, -0.50 + b, 1, 1.0);
  pushBox(out, -0.50, -0.50 + b, 0.82, 1.00, -0.50 + b, 0.50 - b, 1, 1.0);
  pushBox(out, 0.50 - b, 0.50, 0.82, 1.00, -0.50 + b, 0.50 - b, 1, 1.0);
  // Recessed sky-reflecting glass / PV cell surface (lampFlag = 5).
  pushQuad(
    out,
    [-0.50 + b, 0.92, 0.50 - b],
    [0.50 - b, 0.92, 0.50 - b],
    [0.50 - b, 0.92, -0.50 + b],
    [-0.50 + b, 0.92, -0.50 + b],
    2,
    1.0,
    GLASS,
  );
  // Slim center mullion / cell seam bars.
  pushBox(out, -0.018, 0.018, 0.92, 0.99, -0.50 + b, 0.50 - b, 3, 0.96);
  pushBox(out, -0.50 + b, 0.50 - b, 0.92, 0.98, -0.014, 0.014, 3, 0.96);
  return new Float32Array(out);
}

function buildTerraceModel(): Float32Array {
  const out: number[] = [];
  // Wooden or stone terrace deck plinth (slot 1).
  pushBox(out, -0.50, 0.50, 0.0, 0.09, -0.50, 0.50, 1, 1.0);
  // Subtle deck plank shadow strips across the top (slot 4).
  for (let i = -3; i <= 3; i++) {
    const z = i * 0.125;
    pushQuad(out, [-0.47, 0.095, z + 0.008], [0.47, 0.095, z + 0.008], [0.47, 0.095, z - 0.008], [-0.47, 0.095, z - 0.008], 4, 0.85);
  }
  // Perimeter handrails: top rail (y = 0.94..1.00) and mid rail (y = 0.50..0.55) in slot 2.
  const t = 0.022, r = 0.485;
  for (const [y0, y1] of [[0.94, 1.00], [0.50, 0.55]] as const) {
    pushBox(out, -r, r, y0, y1, r - t, r, 2, 1.0);
    pushBox(out, -r, r, y0, y1, -r, -r + t, 2, 1.0);
    pushBox(out, -r, -r + t, y0, y1, -r + t, r - t, 2, 1.0);
    pushBox(out, r - t, r, y0, y1, -r + t, r - t, 2, 1.0);
  }
  // Corner and midpoint balustrade posts (slot 2).
  const p = 0.025;
  for (const px of [-r + p, 0, r - p]) {
    for (const pz of [-r + p, 0, r - p]) {
      if (px === 0 && pz === 0) continue;
      pushBox(out, px - p, px + p, 0.08, 0.96, pz - p, pz + p, 2, 0.95);
    }
  }
  // Two low corner planter boxes with greenery (slot 3).
  pushBox(out, -0.44, -0.22, 0.09, 0.42, -0.44, -0.24, 3, 0.95);
  pushBox(out, 0.22, 0.44, 0.09, 0.42, 0.24, 0.44, 3, 0.95);
  return new Float32Array(out);
}

function buildBoxModel(): Float32Array {
  const out: number[] = [];
  // Main enclosure / dormer cheeks (extends -0.20 below y=0 so dormers seat cleanly into pitched slopes).
  pushBox(out, -0.47, 0.47, -0.20, 0.88, -0.47, 0.47, 1, 1.0);
  // Overhanging top cap / dormer flat roof (slot 2).
  pushBox(out, -0.52, 0.52, 0.86, 1.00, -0.51, 0.54, 2, 1.0);
  // Top recessed vent / cap detail (slot 3).
  pushQuad(out, [-0.28, 1.006, 0.28], [0.28, 1.006, 0.28], [0.28, 1.006, -0.28], [-0.28, 1.006, -0.28], 3, 0.88);
  // Front window surround or HVAC grille frame (slot 4).
  pushBox(out, -0.40, 0.40, 0.16, 0.78, 0.46, 0.50, 4, 1.0);
  // Front recessed glazing / louvre face (slot 3 with sky glint).
  pushQuad(out, [-0.33, 0.22, 0.504], [0.33, 0.22, 0.504], [0.33, 0.72, 0.504], [-0.33, 0.72, 0.504], 3, 1.0, GLASS);
  // Center front mullion bar (slot 4).
  pushBox(out, -0.022, 0.022, 0.22, 0.72, 0.50, 0.518, 4, 0.98);
  return new Float32Array(out);
}

/** Shared instanced roof body geometries (4 models -> at most 4 draw calls for all 6 roof body classes). */
export const ROOF_PHOTO_MODELS: readonly Float32Array[] = [
  buildStackModel(),    // 0: chimney
  buildPanelModel(),    // 1: skylight & solar panel
  buildTerraceModel(),  // 2: roof terrace with rails
  buildBoxModel(),      // 3: HVAC machine & dormer
];
