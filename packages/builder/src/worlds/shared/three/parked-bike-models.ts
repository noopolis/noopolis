// Detailed parked Amsterdam bicycles in the same glossy-enamel, chrome, rubber, leather, wood, rust and dust
// style as the street cars: tubular frames, spoked wheels with rims and dusty tyres, contoured saddles with
// springs, chain/ring/U-locks, slatted front baskets, wooden bakfiets cargo box, and off-state glass headlamps.
// Metres (+Y up, y = 0 at ground), six floats/vertex: xyz + rgb (b = -5-b clearcoat, -7-b chrome/glass).
// Each model stays strictly inside the baked Amsterdam street-prop slab envelope so zero parked bikes clip.
type Colour = readonly [r: number, g: number, b: number];
type Point = readonly [x: number, y: number, z: number];
type Lod = "far" | "mid" | "near";

const rgb = (n: number): Colour => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
const gloss = (n: number): Colour => { const [r, g, b] = rgb(n); return [r, g, -5 - b]; };
const chrome = (n: number): Colour => { const [r, g, b] = rgb(n); return [r, g, -7 - b]; };

const TYRE = rgb(0x111214), TYRE_DUST = rgb(0x1b1c1e);
const RIM = gloss(0x52575e), SPOKE = rgb(0x464a50), SPOKE_MID = rgb(0x363a40), HUB = gloss(0x5a6068), CHROME = chrome(0xa8afb6);
const STEEL_DARK = gloss(0x282c31), BOX_RAIL = gloss(0x1a1c20), LAMP_GLASS = chrome(0x52585c), RUBY_OFF = gloss(0x5a1012);
const GRIP = rgb(0x1a1a1c), LOCK_SLEEVE = rgb(0x17181a), LOCK_BRASS = chrome(0xb69444), LOCK_RED = rgb(0x942422);
const RUST = rgb(0x6c3a1f), RUST_DARK = rgb(0x4f2c18), DUST = rgb(0x4a4640);
const SADDLE_BLACK = rgb(0x202124), SADDLE_BROWN = rgb(0x4f2f1b), SADDLE_TAN = rgb(0x7c4f2a);
const BASKET_WIRE = gloss(0x25282c), BASKET_WICKER = rgb(0x8a6944), BASKET_WICKER_DARK = rgb(0x694d2f);
const WOOD_LIGHT = rgb(0x8b6540), WOOD_MID = rgb(0x735131), WOOD_DARK = rgb(0x583d25), WHITE_TIP = gloss(0xd8d5cc);

interface BikeSpec {
  readonly style: "omafiets" | "vintage" | "road" | "cargo";
  readonly frame: Colour;
  readonly fender: Colour;
  readonly saddle: Colour;
  readonly basket?: "wire" | "wicker" | undefined;
  readonly lock: "chain" | "ulock";
  readonly rusty: boolean;
  readonly size: readonly [number, number, number];
}

const SPECS: Readonly<Record<string, BikeSpec>> = {
  "bike-omafiets": { style: "omafiets", frame: gloss(0x191d21), fender: gloss(0x1c2024), saddle: SADDLE_BROWN, basket: "wire", lock: "chain", rusty: true, size: [1.84, 0.62, 1.12] },
  "bike-omafiets-green": { style: "omafiets", frame: gloss(0x1c3a29), fender: gloss(0x1a3425), saddle: SADDLE_TAN, basket: "wicker", lock: "chain", rusty: false, size: [1.84, 0.62, 1.12] },
  "bike-omafiets-red": { style: "omafiets", frame: gloss(0x5f1c1d), fender: gloss(0x521819), saddle: SADDLE_BLACK, lock: "chain", rusty: true, size: [1.84, 0.62, 1.12] },
  "bike-vintage": { style: "vintage", frame: gloss(0x293b3e), fender: gloss(0x6e747b), saddle: SADDLE_TAN, basket: "wire", lock: "chain", rusty: true, size: [1.82, 0.60, 1.08] },
  "bike-vintage-blue": { style: "vintage", frame: gloss(0x1e3556), fender: gloss(0x1b2e4a), saddle: SADDLE_BROWN, basket: "wicker", lock: "chain", rusty: false, size: [1.82, 0.60, 1.08] },
  "bike-road": { style: "road", frame: gloss(0x2d3238), fender: gloss(0x24282d), saddle: SADDLE_BLACK, lock: "ulock", rusty: false, size: [1.80, 0.58, 1.06] },
  "bike-road-cream": { style: "road", frame: gloss(0xc8bea6), fender: gloss(0xb8ae96), saddle: SADDLE_TAN, lock: "ulock", rusty: false, size: [1.80, 0.58, 1.06] },
  "bike-cargo": { style: "cargo", frame: gloss(0x1e252d), fender: gloss(0x1a2027), saddle: SADDLE_BROWN, lock: "chain", rusty: true, size: [2.27, 0.61, 1.06] },
};

class BikeMesh {
  readonly out: number[] = [];
  tri(a: Point, b: Point, c: Point, col: Colour): void {
    this.out.push(a[0], a[1], a[2], col[0], col[1], col[2], b[0], b[1], b[2], col[0], col[1], col[2], c[0], c[1], c[2], col[0], col[1], col[2]);
  }
  quad(a: Point, b: Point, c: Point, d: Point, col: Colour): void { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: Colour, top = col): void {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
  }
  tube(a: Point, b: Point, r0: number, r1: number, sides: number, col: Colour, cap = true): void {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    const ref: Point = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let sx = uy * ref[2] - uz * ref[1], sy = uz * ref[0] - ux * ref[2], sz = ux * ref[1] - uy * ref[0];
    const sn = Math.hypot(sx, sy, sz) || 1;
    sx /= sn; sy /= sn; sz /= sn;
    const tx = sy * uz - sz * uy, ty = sz * ux - sx * uz, tz = sx * uy - sy * ux;
    const ring = (p: Point, r: number): Point[] => Array.from({ length: sides }, (_, i) => {
      const ang = (i / sides) * Math.PI * 2, ca = Math.cos(ang) * r, sa = Math.sin(ang) * r;
      return [p[0] + sx * ca + tx * sa, p[1] + sy * ca + ty * sa, p[2] + sz * ca + tz * sa];
    });
    const p = ring(a, r0), q = ring(b, r1);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.quad(p[i]!, q[i]!, q[j]!, p[j]!, col);
      if (cap) { this.tri(a, p[j]!, p[i]!, col); this.tri(b, q[i]!, q[j]!, col); }
    }
  }
  pipe(pts: readonly Point[], r: number, sides: number, col: Colour): void {
    for (let i = 0; i + 1 < pts.length; i++) this.tube(pts[i]!, pts[i + 1]!, r, r, sides, col, i === 0 || i + 2 === pts.length);
  }
  torusXY(cx: number, cy: number, cz: number, R: number, r: number, segs: number, tube: number, colourAt: (ti: number) => Colour, rz = r): void {
    const pt = (si: number, ti: number): Point => {
      const a = (si / segs) * Math.PI * 2, b = (ti / tube) * Math.PI * 2, rad = R + Math.cos(b) * r;
      return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, cz + Math.sin(b) * rz];
    };
    for (let si = 0; si < segs; si++) for (let ti = 0; ti < tube; ti++)
      this.quad(pt(si, ti), pt(si + 1, ti), pt(si + 1, ti + 1), pt(si, ti + 1), colourAt(ti));
  }
  // Hairline steel spoke (DoubleSide shader): thin 2 mm crossed blade at near, tapered needle at mid.
  spoke(a: Point, b: Point, halfW: number, col: Colour, needle: boolean): void {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const tx = (-dy / len) * halfW * 0.82, ty = (dx / len) * halfW * 0.82, tz = halfW * 0.58;
    const a0: Point = [a[0] - tx, a[1] - ty, a[2] - tz], a1: Point = [a[0] + tx, a[1] + ty, a[2] + tz];
    if (needle) { this.tri(a0, a1, b, col); return; }
    this.quad(a0, a1, [b[0] + tx, b[1] + ty, b[2] + tz], [b[0] - tx, b[1] - ty, b[2] - tz], col);
  }
  fender(cx: number, cy: number, cz: number, R: number, hw: number, thick: number, a0: number, a1: number, segs: number, col: Colour, tipCol?: Colour): void {
    const ring = (a: number): [Point, Point, Point, Point] => {
      const ca = Math.cos(a), sa = Math.sin(a), rIn = R - thick;
      return [[cx + ca * R, cy + sa * R, cz - hw], [cx + ca * R, cy + sa * R, cz + hw], [cx + ca * rIn, cy + sa * rIn, cz + hw], [cx + ca * rIn, cy + sa * rIn, cz - hw]];
    };
    for (let i = 0; i < segs; i++) {
      const p = ring(a0 + (a1 - a0) * (i / segs)), q = ring(a0 + (a1 - a0) * ((i + 1) / segs));
      const midA = a0 + (a1 - a0) * ((i + 0.5) / segs);
      const c = tipCol && i === 0 ? tipCol : Math.sin(midA) < -0.25 ? DUST : col;
      for (let k = 0; k < 4; k++) this.quad(p[k]!, q[k]!, q[(k + 1) % 4]!, p[(k + 1) % 4]!, c);
      if (i === 0) this.quad(p[0]!, p[3]!, p[2]!, p[1]!, c);
      if (i + 1 === segs) this.quad(q[0]!, q[1]!, q[2]!, q[3]!, c);
    }
  }
}

function addWheel(m: BikeMesh, cx: number, cy: number, cz: number, R: number, tyreR: number, hubHalf: number, lod: Lod, spec: BikeSpec): void {
  // Real Dutch city tyre: 37-40 mm wide black rubber, narrow grey steel rim, 36 fine 2 mm crossed spokes fading with distance.
  const segs = lod === "near" ? 18 : lod === "mid" ? 12 : 10, tube = lod === "near" ? 6 : lod === "mid" ? 4 : 3;
  m.torusXY(cx, cy, cz, R - tyreR, tyreR, segs, tube, (ti) => {
    const ang = ((ti + 0.5) / tube) * Math.PI * 2;
    return Math.cos(ang) > 0.55 ? TYRE_DUST : TYRE;
  }, tube === 4 ? tyreR : tyreR / 0.866);
  const rimTubeR = 0.0052, rimR = R - tyreR * 2.0 - rimTubeR * 0.72;
  if (lod !== "far") m.torusXY(cx, cy, cz, rimR, rimTubeR, segs, 4, () => RIM);
  m.tube([cx, cy, cz - hubHalf], [cx, cy, cz + hubHalf], 0.017, 0.017, lod === "near" ? 8 : 5, HUB);
  if (spec.rusty && lod === "near") {
    m.tube([cx, cy, cz - hubHalf - 0.006], [cx, cy, cz - hubHalf], 0.009, 0.009, 5, RUST);
    m.tube([cx, cy, cz + hubHalf], [cx, cy, cz + hubHalf + 0.006], 0.009, 0.009, 5, RUST);
  }
  if (lod === "far") return;
  const spokes = lod === "near" ? 36 : 18, halfW = lod === "near" ? 0.00095 : 0.0006, col = lod === "near" ? SPOKE : SPOKE_MID;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, side = i % 2 === 0 ? 1 : -1;
    const zFlange = cz + side * (hubHalf * 0.62), cross = ((i >> 1) % 2 === 0 ? 1 : -1) * 0.28, aRim = a + cross;
    m.spoke(
      [cx + Math.cos(a) * 0.015, cy + Math.sin(a) * 0.015, zFlange],
      [cx + Math.cos(aRim) * (rimR - 0.002), cy + Math.sin(aRim) * (rimR - 0.002), cz],
      halfW, col, lod === "mid",
    );
  }
}

function addSaddle(m: BikeMesh, x0: number, x1: number, sy: number, cz: number, hw: number, dir: number, lod: Lod, spec: BikeSpec): void {
  const xm = (x0 + x1) * 0.5, rear0 = dir > 0 ? x0 : xm - 0.01, rear1 = dir > 0 ? xm + 0.01 : x1;
  const nose0 = dir > 0 ? xm : x0, nose1 = dir > 0 ? x1 : xm;
  m.box(rear0, rear1, sy, sy + 0.042, cz - hw, cz + hw, spec.saddle);
  m.box(nose0, nose1, sy + 0.006, sy + 0.038, cz - hw * 0.42, cz + hw * 0.42, spec.saddle);
  if (lod === "near" && spec.style !== "road") {
    const spX = dir > 0 ? x0 + 0.045 : x1 - 0.045;
    for (const side of [-1, 1]) m.tube([spX, sy - 0.036, cz + side * hw * 0.52], [spX, sy + 0.004, cz + side * hw * 0.52], 0.011, 0.011, 5, spec.rusty ? RUST : CHROME);
  }
}

function addBasket(m: BikeMesh, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, lod: Lod, kind: "wire" | "wicker"): void {
  const r = kind === "wicker" ? 0.009 : 0.006, main = kind === "wicker" ? BASKET_WICKER : BASKET_WIRE, accent = kind === "wicker" ? BASKET_WICKER_DARK : BASKET_WIRE;
  m.box(x0, x1, y0, y0 + 0.012, z0, z1, accent, main);
  const corners: [number, number][] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  for (const [cx, cz] of corners) m.tube([cx, y0, cz], [cx, y1, cz], r, r, 4, main);
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i]!, [bx, bz] = corners[(i + 1) % 4]!;
    m.tube([ax, y1, az], [bx, y1, bz], r * 1.1, r * 1.1, 4, main);
    if (lod !== "far") {
      m.tube([ax, (y0 + y1) * 0.5, az], [bx, (y0 + y1) * 0.5, bz], r * 0.85, r * 0.85, 4, accent);
      if (lod === "near") for (const t of [0.33, 0.67])
        m.tube([ax + (bx - ax) * t, y0 + 0.008, az + (bz - az) * t], [ax + (bx - ax) * t, y1, az + (bz - az) * t], r * 0.72, r * 0.72, 4, accent);
    }
  }
}

function addChainLock(m: BikeMesh, x: number, y: number, cz: number, zSpan: number, lod: Lod): void {
  if (lod === "far") return;
  const s = lod === "near" ? 5 : 4;
  m.pipe([[x, y, cz + zSpan], [x - 0.04, y - 0.08, cz + zSpan], [x - 0.02, y - 0.16, cz - zSpan], [x + 0.02, y - 0.08, cz - zSpan], [x, y, cz + zSpan]], 0.011, s, LOCK_SLEEVE);
  m.box(x - 0.045, x - 0.01, y - 0.14, y - 0.10, cz + zSpan * 0.3, cz + zSpan + 0.008, LOCK_BRASS);
}

function buildOmafiets(spec: BikeSpec, lod: Lod): Float32Array {
  // Baked Amsterdam omafiets faces -X (front wheel at -0.565, rear at +0.585, centreline z = +0.015).
  const m = new BikeMesh(), s = lod === "near" ? 6 : 4, cz = 0.015, R = 0.32, tyreR = 0.0195;
  const frontX = -0.56, rearX = 0.56, bbX = 0.08, bbY = 0.30, tr = 0.014;
  const seatX = 0.24, seatY = 0.76, headBX = -0.40, headBY = 0.62, headTX = -0.34, headTY = 0.86;
  addWheel(m, frontX, R, cz, R, tyreR, 0.017, lod, spec);
  addWheel(m, rearX, R, cz, R, tyreR, 0.017, lod, spec);
  m.tube([bbX, bbY, cz], [seatX, seatY, cz], tr, tr, s, spec.frame);
  m.tube([headBX, headBY, cz], [headTX, headTY, cz], tr * 1.12, tr * 1.12, s, spec.frame);
  m.pipe([[headBX + 0.01, headBY + 0.03, cz], [-0.14, 0.44, cz], [bbX, bbY, cz]], tr, s, spec.frame);
  m.pipe([[headTX - 0.01, headTY - 0.06, cz], [-0.10, 0.55, cz], [seatX - 0.05, 0.50, cz]], tr * 0.88, s, spec.frame);
  const stayCol = spec.rusty ? RUST_DARK : spec.frame;
  for (const side of [-1, 1]) {
    const zf = cz + side * 0.018;
    m.tube([headBX, headBY, cz + side * 0.012], [frontX, R, zf], 0.010, 0.008, s, spec.frame);
    m.tube([bbX, bbY, cz + side * 0.016], [rearX, R, zf], 0.009, 0.008, 4, stayCol);
    m.tube([seatX, seatY - 0.05, cz + side * 0.012], [rearX, R, zf], 0.008, 0.007, 4, spec.frame);
  }
  const fSegs = lod === "near" ? 10 : lod === "mid" ? 6 : 4;
  m.fender(rearX, R, cz, R + 0.018, 0.022, 0.009, -Math.PI * 0.08, Math.PI * 0.86, fSegs, spec.fender, WHITE_TIP);
  m.fender(frontX, R, cz, R + 0.018, 0.022, 0.009, Math.PI * 0.34, Math.PI * 1.02, fSegs, spec.fender);
  m.box(bbX - 0.04, rearX + 0.01, bbY - 0.06, bbY + 0.065, cz + 0.010, cz + 0.021, spec.fender, spec.frame);
  if (lod !== "far") {
    m.box(bbX - 0.03, rearX - 0.01, bbY - 0.066, bbY - 0.046, cz + 0.011, cz + 0.021, DUST);
    m.tube([bbX, bbY, cz + 0.022], [0.22, 0.22, cz + 0.045], 0.008, 0.007, 4, CHROME);
    m.tube([bbX, bbY, cz - 0.022], [-0.08, 0.22, cz - 0.040], 0.008, 0.007, 4, CHROME);
    m.box(0.18, 0.26, 0.205, 0.232, 0.055, 0.165, GRIP);
    m.box(-0.12, -0.03, 0.205, 0.232, -0.140, -0.010, GRIP);
    m.tube([0.21, 0.27, 0.035], [0.22, 0.01, 0.115], 0.008, 0.007, 4, STEEL_DARK);
  }
  m.tube([seatX, seatY - 0.01, cz], [0.28, 0.82, cz], 0.012, 0.012, s, CHROME);
  addSaddle(m, 0.17, 0.42, 0.82, cz, 0.082, -1, lod, spec);
  const stemX = -0.26, stemY = 1.02;
  m.tube([headTX, headTY, cz], [stemX, stemY, cz], 0.013, 0.012, s, CHROME);
  for (const side of [-1, 1]) {
    m.pipe([[stemX, stemY, cz], [stemX - 0.01, stemY + 0.045, cz + side * 0.16], [stemX + 0.05, stemY + 0.05, cz + side * 0.26]], 0.011, s, CHROME);
    m.tube([stemX + 0.04, stemY + 0.05, cz + side * 0.24], [stemX + 0.09, stemY + 0.045, cz + side * 0.275], 0.015, 0.015, s, GRIP);
  }
  if (lod === "near") m.tube([stemX, stemY + 0.055, cz + 0.11], [stemX, stemY + 0.09, cz + 0.11], 0.020, 0.016, 6, CHROME);
  const rackY = 0.675, rackCol = spec.rusty ? RUST_DARK : spec.frame;
  for (const side of [-1, 1]) {
    m.tube([0.24, rackY, cz + side * 0.036], [0.84, rackY, cz + side * 0.036], 0.007, 0.007, 4, spec.frame);
    m.tube([0.80, rackY, cz + side * 0.036], [rearX, R, cz + side * 0.018], 0.006, 0.006, 4, rackCol);
  }
  m.tube([0.84, rackY, cz - 0.036], [0.84, rackY, cz + 0.036], 0.007, 0.007, 4, spec.frame);
  if (lod !== "far") {
    const lx = -0.45, ly = 0.72;
    m.tube([-0.36, ly - 0.02, cz], [lx + 0.02, ly, cz], 0.005, 0.005, 4, CHROME);
    m.tube([lx + 0.03, ly, cz], [lx - 0.025, ly, cz], 0.026, 0.030, lod === "near" ? 8 : 6, CHROME);
    m.tube([lx - 0.022, ly, cz], [lx - 0.032, ly, cz], 0.027, 0.023, lod === "near" ? 8 : 6, LAMP_GLASS);
    m.box(0.84, 0.87, 0.49, 0.545, cz - 0.015, cz + 0.015, RUBY_OFF);
    m.pipe([[0.42, 0.57, cz - 0.026], [0.39, 0.61, cz], [0.42, 0.57, cz + 0.026]], 0.010, 4, LOCK_SLEEVE);
    m.box(0.41, 0.44, 0.55, 0.58, cz + 0.022, cz + 0.038, LOCK_RED);
  }
  if (spec.basket) addBasket(m, -0.71, -0.37, 0.75, 0.99, -0.075, 0.112, lod, spec.basket);
  addChainLock(m, headTX - 0.04, headTY - 0.06, cz, 0.020, lod);
  return Float32Array.from(m.out);
}

function buildForwardBike(spec: BikeSpec, lod: Lod): Float32Array {
  const m = new BikeMesh(), s = lod === "near" ? 6 : 4, road = spec.style === "road";
  const R = 0.32, tyreR = road ? 0.0185 : 0.0195, rearX = -0.56, frontX = road ? 0.58 : 0.56;
  const bbX = -0.07, bbY = 0.295, tr = 0.014, seatX = -0.24, seatY = road ? 0.75 : 0.78;
  const headBX = 0.40, headBY = 0.62, headTX = 0.31, headTY = road ? 0.83 : 0.86;
  addWheel(m, rearX, R, 0, R, tyreR, 0.017, lod, spec);
  addWheel(m, frontX, R, 0, R, tyreR, 0.017, lod, spec);
  m.tube([bbX, bbY, 0], [seatX, seatY, 0], tr, tr, s, spec.frame);
  m.tube([headBX, headBY, 0], [headTX, headTY, 0], tr * 1.12, tr * 1.12, s, spec.frame);
  m.tube([headBX - 0.01, headBY + 0.02, 0], [bbX, bbY, 0], tr, tr, s, spec.frame);
  m.tube([headTX - 0.01, headTY - 0.03, 0], [seatX, seatY - 0.02, 0], tr * 0.92, tr * 0.92, s, spec.frame);
  const stayCol = spec.rusty ? RUST_DARK : spec.frame;
  for (const side of [-1, 1]) {
    const zf = side * 0.019;
    m.tube([headBX, headBY, side * 0.012], [frontX, R, zf], 0.010, 0.008, s, spec.frame);
    m.tube([bbX, bbY, side * 0.016], [rearX, R, zf], 0.009, 0.008, 4, stayCol);
    m.tube([seatX, seatY - 0.04, side * 0.012], [rearX, R, zf], 0.008, 0.007, 4, spec.frame);
  }
  if (!road) {
    const fSegs = lod === "near" ? 10 : lod === "mid" ? 6 : 4;
    m.fender(rearX, R, 0, R + 0.018, 0.022, 0.009, Math.PI * 0.14, Math.PI * 1.10, fSegs, spec.fender, WHITE_TIP);
    m.fender(frontX, R, 0, R + 0.018, 0.022, 0.009, -Math.PI * 0.02, Math.PI * 0.66, fSegs, spec.fender);
    m.box(rearX - 0.01, bbX + 0.05, bbY - 0.058, bbY + 0.060, 0.012, 0.034, spec.fender, spec.frame);
    if (lod !== "far") {
      m.tube([bbX, bbY, 0.036], [0.06, 0.22, 0.065], 0.008, 0.007, 4, CHROME);
      m.tube([bbX, bbY, -0.026], [-0.22, 0.36, -0.060], 0.008, 0.007, 4, CHROME);
      m.box(0.02, 0.12, 0.205, 0.235, 0.070, 0.155, GRIP);
      m.box(-0.27, -0.17, 0.345, 0.375, -0.148, -0.045, GRIP);
    }
    const rackY = 0.72, rackCol = spec.rusty ? RUST_DARK : spec.frame;
    for (const side of [-1, 1]) {
      m.tube([-0.24, rackY, side * 0.042], [-0.84, rackY, side * 0.042], 0.007, 0.007, 4, spec.frame);
      m.tube([-0.80, rackY, side * 0.042], [rearX, R, side * 0.019], 0.006, 0.006, 4, rackCol);
    }
    m.tube([-0.84, rackY, -0.042], [-0.84, rackY, 0.042], 0.007, 0.007, 4, spec.frame);
    m.tube([seatX, seatY, 0], [-0.28, 0.87, 0], 0.012, 0.012, s, CHROME);
    addSaddle(m, -0.42, -0.18, 0.87, 0, 0.076, 1, lod, spec);
    const stemX = 0.26, stemY = 0.99;
    m.tube([headTX, headTY, 0], [stemX, stemY, 0], 0.013, 0.012, s, CHROME);
    for (const side of [-1, 1]) {
      m.pipe([[stemX, stemY, 0], [stemX + 0.01, stemY + 0.04, side * 0.17], [stemX - 0.06, stemY + 0.045, side * 0.26]], 0.011, s, CHROME);
      m.tube([stemX - 0.05, stemY + 0.045, side * 0.24], [stemX - 0.11, stemY + 0.04, side * 0.275], 0.015, 0.015, s, GRIP);
    }
    if (lod !== "far") {
      m.tube([0.39, 0.70, 0], [0.45, 0.70, 0], 0.024, 0.028, lod === "near" ? 8 : 6, CHROME);
      m.tube([0.448, 0.70, 0], [0.458, 0.70, 0], 0.025, 0.021, lod === "near" ? 8 : 6, LAMP_GLASS);
      m.box(-0.86, -0.83, 0.49, 0.54, -0.015, 0.015, RUBY_OFF);
      m.pipe([[-0.40, 0.57, -0.026], [-0.37, 0.61, 0], [-0.40, 0.57, 0.026]], 0.010, 4, LOCK_SLEEVE);
      m.box(-0.42, -0.39, 0.55, 0.58, 0.022, 0.040, LOCK_RED);
    }
    if (spec.basket) addBasket(m, 0.28, 0.43, 0.91, 1.03, -0.17, 0.17, lod, spec.basket);
    addChainLock(m, headTX - 0.03, headTY - 0.08, 0, 0.018, lod);
  } else {
    if (lod !== "far") {
      m.tube([bbX, bbY, 0.022], [bbX, bbY, 0.036], 0.070, 0.070, lod === "near" ? 10 : 6, CHROME);
      m.tube([bbX, bbY, 0.038], [-0.07, 0.22, 0.065], 0.008, 0.007, 4, CHROME);
      m.tube([bbX, bbY, -0.038], [-0.02, 0.36, -0.065], 0.008, 0.007, 4, CHROME);
      m.box(-0.12, -0.02, 0.205, 0.235, 0.065, 0.175, GRIP);
      m.box(-0.07, 0.04, 0.345, 0.375, -0.175, -0.055, GRIP);
      m.tube([-0.08, 0.24, 0.055], [-0.07, 0.01, 0.180], 0.008, 0.007, 4, STEEL_DARK);
      m.pipe([[0.00, 0.52, 0.020], [0.00, 0.66, 0.020], [0.12, 0.66, 0.020], [0.12, 0.52, 0.020]], 0.008, 4, STEEL_DARK);
      m.tube([-0.01, 0.52, 0.020], [0.13, 0.52, 0.020], 0.012, 0.012, 4, LOCK_SLEEVE);
    }
    m.tube([seatX, seatY, 0], [-0.27, 0.83, 0], 0.012, 0.012, s, CHROME);
    addSaddle(m, -0.41, -0.18, 0.83, 0, 0.065, 1, lod, spec);
    const stemX = 0.23, stemY = 0.96;
    m.tube([headTX, headTY, 0], [stemX, stemY, 0], 0.012, 0.012, s, CHROME);
    for (const side of [-1, 1]) {
      m.pipe([[stemX, stemY, 0], [stemX + 0.01, stemY + 0.02, side * 0.18], [stemX + 0.03, stemY - 0.02, side * 0.25], [stemX - 0.04, stemY - 0.03, side * 0.25]], 0.011, s, GRIP);
    }
    if (lod !== "far") {
      m.tube([0.36, 0.72, 0], [0.41, 0.72, 0], 0.018, 0.020, 6, CHROME);
      m.box(-0.85, -0.82, 0.48, 0.53, -0.014, 0.014, RUBY_OFF);
    }
  }
  return Float32Array.from(m.out);
}

function buildCargoBike(spec: BikeSpec, lod: Lod): Float32Array {
  const m = new BikeMesh(), s = lod === "near" ? 6 : 4;
  const rearR = 0.32, frontR = 0.24, rearX = -0.80, frontX = 0.89, bbX = -0.37, bbY = 0.29;
  const seatX = -0.48, seatY = 0.76, steerX = 0.04, steerY = 0.92;
  addWheel(m, rearX, rearR, 0, rearR, 0.0195, 0.020, lod, spec);
  addWheel(m, frontX, frontR, 0, frontR, 0.0195, 0.020, lod, spec);
  m.tube([bbX, bbY, 0], [0.74, 0.29, 0], 0.022, 0.020, s, spec.frame);
  m.tube([0.74, 0.29, 0], [0.81, 0.43, 0], 0.018, 0.016, s, spec.frame);
  m.tube([bbX, bbY, 0], [seatX, seatY, 0], 0.016, 0.015, s, spec.frame);
  m.tube([-0.26, 0.32, 0], [steerX, steerY, 0], 0.018, 0.017, s, spec.frame);
  for (const side of [-1, 1]) {
    m.tube([bbX, bbY, side * 0.018], [rearX, rearR, side * 0.022], 0.009, 0.008, 4, RUST_DARK);
    m.tube([seatX, seatY - 0.03, side * 0.014], [rearX, rearR, side * 0.022], 0.009, 0.008, 4, spec.frame);
    m.tube([0.81, 0.43, side * 0.016], [frontX, frontR, side * 0.022], 0.010, 0.009, 4, spec.frame);
  }
  const bx0 = -0.26, bx1 = 0.72, by0 = 0.32, by1 = 0.832, railY1 = 0.858, bw = 0.278, wall = 0.024;
  m.box(bx0, bx1, by0, by0 + 0.028, -bw, bw, WOOD_DARK, WOOD_MID);
  const planks = lod === "near" ? 3 : 2, ph = (by1 - by0 - 0.028) / planks;
  for (let p = 0; p < planks; p++) {
    const py0 = by0 + 0.028 + p * ph + 0.004, py1 = by0 + 0.028 + (p + 1) * ph - 0.004;
    const col = p === 0 ? WOOD_DARK : p === 1 ? WOOD_MID : WOOD_LIGHT;
    m.box(bx0, bx1, py0, py1, -bw, -bw + wall, col);
    m.box(bx0, bx1, py0, py1, bw - wall, bw, col);
    m.box(bx0, bx0 + wall, py0, py1, -bw, bw, col);
    m.box(bx1 - wall, bx1, py0, py1, -bw, bw, col);
  }
  // Dark top capping rail around all four edges of the wooden cargo box and matching corner strips.
  const rw = wall + 0.008;
  m.box(bx0 - 0.004, bx1 + 0.004, by1, railY1, -bw - 0.004, -bw + rw, BOX_RAIL);
  m.box(bx0 - 0.004, bx1 + 0.004, by1, railY1, bw - rw, bw + 0.004, BOX_RAIL);
  m.box(bx0 - 0.004, bx0 + rw, by1, railY1, -bw - 0.004, bw + 0.004, BOX_RAIL);
  m.box(bx1 - rw, bx1 + 0.004, by1, railY1, -bw - 0.004, bw + 0.004, BOX_RAIL);
  m.box(bx0 + 0.04, bx0 + 0.28, by0 + 0.17, by0 + 0.205, -bw + wall, bw - wall, WOOD_LIGHT);
  for (const [cx, cz] of [[bx0, -bw], [bx1, -bw], [bx1, bw], [bx0, bw]] as const)
    m.box(cx - 0.014, cx + 0.014, by0, railY1, cz - 0.014, cz + 0.014, BOX_RAIL);
  // Sturdy two-leg bakfiets bipod stand in dark steel under the front box.
  m.tube([-0.02, 0.30, -0.15], [-0.02, 0.30, 0.15], 0.011, 0.011, 4, BOX_RAIL);
  for (const side of [-1, 1]) {
    m.tube([-0.02, 0.30, side * 0.14], [0.12, 0.006, side * 0.24], 0.012, 0.010, lod === "near" ? 5 : 4, BOX_RAIL);
    if (lod !== "far") m.box(0.095, 0.145, 0.0, 0.022, side * 0.24 - 0.018, side * 0.24 + 0.018, GRIP);
  }
  if (lod !== "far") {
    m.tube([0.07, 0.11, -0.205], [0.07, 0.11, 0.205], 0.008, 0.008, 4, BOX_RAIL);
    m.tube([bbX, bbY, 0.032], [-0.37, 0.22, 0.065], 0.008, 0.007, 4, CHROME);
    m.box(-0.42, -0.32, 0.205, 0.235, 0.065, 0.175, GRIP);
  }
  m.fender(rearX, rearR, 0, rearR + 0.018, 0.022, 0.009, Math.PI * 0.12, Math.PI * 1.10, lod === "near" ? 8 : 5, spec.fender, WHITE_TIP);
  m.box(rearX - 0.01, bbX + 0.04, bbY - 0.055, bbY + 0.058, 0.012, 0.028, spec.fender);
  m.tube([seatX, seatY, 0], [-0.51, 0.83, 0], 0.012, 0.012, s, CHROME);
  addSaddle(m, -0.59, -0.46, 0.83, 0, 0.085, 1, lod, spec);
  m.tube([steerX, steerY, 0], [0.06, 1.03, 0], 0.014, 0.013, s, CHROME);
  for (const side of [-1, 1]) {
    m.pipe([[0.06, 1.03, 0], [0.04, 1.04, side * 0.17], [-0.04, 1.01, side * 0.23]], 0.012, s, CHROME);
    m.tube([-0.03, 1.01, side * 0.22], [-0.11, 1.00, side * 0.25], 0.015, 0.015, 5, GRIP);
  }
  if (lod !== "far") {
    m.tube([bx1, by0 + 0.14, 0], [bx1 + 0.024, by0 + 0.14, 0], 0.024, 0.028, 6, CHROME);
    m.tube([bx1 + 0.022, by0 + 0.14, 0], [bx1 + 0.030, by0 + 0.14, 0], 0.024, 0.020, 6, LAMP_GLASS);
    m.pipe([[-0.60, 0.56, -0.024], [-0.57, 0.60, 0], [-0.60, 0.56, 0.024]], 0.009, 4, LOCK_SLEEVE);
    m.box(-0.62, -0.59, 0.54, 0.57, 0.018, 0.030, LOCK_RED);
  }
  addChainLock(m, steerX - 0.05, steerY - 0.08, 0, 0.020, lod);
  return Float32Array.from(m.out);
}

const cache = new Map<string, Float32Array>();
export const isParkedBikeModel = (slug: string): boolean => Object.hasOwn(SPECS, slug);
export const parkedBikeSize = (slug: string): readonly [number, number, number] | undefined => SPECS[slug]?.size;
export function parkedBikeMesh(slug: string, lod: Lod): Float32Array | undefined {
  const spec = SPECS[slug];
  if (!spec) return undefined;
  const key = `${slug}/${lod}`;
  let buf = cache.get(key);
  if (!buf) cache.set(key, (buf = spec.style === "cargo" ? buildCargoBike(spec, lod) : spec.style === "omafiets" ? buildOmafiets(spec, lod) : buildForwardBike(spec, lod)));
  return buf;
}
