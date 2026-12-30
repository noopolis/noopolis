// Detailed parked Amsterdam bicycles in the same glossy-enamel, chrome, rubber, leather, wood, rust and dust
// style as the street cars: tubular frames, spoked wheels with rims and dusty tyres, contoured saddles with
// springs, chain/ring/U-locks, slatted front baskets, wooden bakfiets cargo box, and off-state glass headlamps.
// Metres (+X forward, +Y up, y = 0 at ground), six floats/vertex: xyz + rgb (b = -5-b clearcoat, -7-b chrome/glass).
type Colour = readonly [r: number, g: number, b: number];
type Point = readonly [x: number, y: number, z: number];
type Lod = "far" | "mid" | "near";

const rgb = (n: number): Colour => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
const gloss = (n: number): Colour => { const [r, g, b] = rgb(n); return [r, g, -5 - b]; };
const chrome = (n: number): Colour => { const [r, g, b] = rgb(n); return [r, g, -7 - b]; };

const TYRE = rgb(0x1b1c1e), TYRE_DUST = rgb(0x3a3938), GUM_WALL = rgb(0x9a825c), CREAM_WALL = rgb(0xbcb29a);
const RIM = chrome(0xb6bcc2), SPOKE = chrome(0xadb4bc), HUB = chrome(0x889098), CHROME = chrome(0xc2c7cc);
const STEEL_DARK = gloss(0x34383d), LAMP_GLASS = chrome(0x52585c), RUBY_OFF = gloss(0x5a1012);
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
  readonly sidewall?: Colour | undefined;
  readonly basket?: "wire" | "wicker" | undefined;
  readonly lock: "chain" | "ulock";
  readonly rusty: boolean;
  readonly size: readonly [number, number, number];
}

const SPECS: Readonly<Record<string, BikeSpec>> = {
  "bike-omafiets": { style: "omafiets", frame: gloss(0x191d21), fender: gloss(0x1c2024), saddle: SADDLE_BROWN, basket: "wire", lock: "chain", rusty: true, size: [1.84, 0.60, 1.12] },
  "bike-omafiets-green": { style: "omafiets", frame: gloss(0x1c3a29), fender: gloss(0x1a3425), saddle: SADDLE_TAN, basket: "wicker", lock: "chain", rusty: false, size: [1.84, 0.60, 1.12] },
  "bike-omafiets-red": { style: "omafiets", frame: gloss(0x5f1c1d), fender: gloss(0x521819), saddle: SADDLE_BLACK, lock: "chain", rusty: true, size: [1.84, 0.60, 1.12] },
  "bike-vintage": { style: "vintage", frame: gloss(0x293b3e), fender: chrome(0xa8aeb4), saddle: SADDLE_TAN, sidewall: CREAM_WALL, basket: "wire", lock: "chain", rusty: true, size: [1.82, 0.58, 1.08] },
  "bike-vintage-blue": { style: "vintage", frame: gloss(0x1e3556), fender: gloss(0x1b2e4a), saddle: SADDLE_BROWN, sidewall: GUM_WALL, basket: "wicker", lock: "chain", rusty: false, size: [1.82, 0.58, 1.08] },
  "bike-road": { style: "road", frame: gloss(0x2d3238), fender: gloss(0x24282d), saddle: SADDLE_BLACK, lock: "ulock", rusty: false, size: [1.80, 0.54, 1.06] },
  "bike-road-cream": { style: "road", frame: gloss(0xc8bea6), fender: gloss(0xb8ae96), saddle: SADDLE_TAN, sidewall: GUM_WALL, lock: "ulock", rusty: false, size: [1.80, 0.54, 1.06] },
  "bike-cargo": { style: "cargo", frame: gloss(0x1e252d), fender: gloss(0x1a2027), saddle: SADDLE_BROWN, lock: "chain", rusty: true, size: [2.26, 0.61, 1.06] },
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
  torusXY(cx: number, cy: number, R: number, r: number, segs: number, tube: number, colourAt: (ti: number) => Colour): void {
    const pt = (si: number, ti: number): Point => {
      const a = (si / segs) * Math.PI * 2, b = (ti / tube) * Math.PI * 2, rad = R + Math.cos(b) * r;
      return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, Math.sin(b) * r];
    };
    for (let si = 0; si < segs; si++) for (let ti = 0; ti < tube; ti++)
      this.quad(pt(si, ti), pt(si + 1, ti), pt(si + 1, ti + 1), pt(si, ti + 1), colourAt(ti));
  }
  fender(cx: number, cy: number, R: number, hw: number, thick: number, a0: number, a1: number, segs: number, col: Colour, tipCol?: Colour): void {
    const ring = (a: number): [Point, Point, Point, Point] => {
      const ca = Math.cos(a), sa = Math.sin(a), rIn = R - thick;
      return [[cx + ca * R, cy + sa * R, -hw], [cx + ca * R, cy + sa * R, hw], [cx + ca * rIn, cy + sa * rIn, hw], [cx + ca * rIn, cy + sa * rIn, -hw]];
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

function addWheel(m: BikeMesh, cx: number, cy: number, R: number, tyreR: number, lod: Lod, spec: BikeSpec): void {
  const segs = lod === "near" ? 18 : lod === "mid" ? 12 : 8, tube = lod === "near" ? 6 : lod === "mid" ? 4 : 3;
  m.torusXY(cx, cy, R - tyreR, tyreR, segs, tube, (ti) => {
    const ang = ((ti + 0.5) / tube) * Math.PI * 2;
    if (Math.cos(ang) > 0.45) return TYRE_DUST;
    return spec.sidewall && Math.abs(Math.sin(ang)) > 0.55 ? spec.sidewall : TYRE;
  });
  const rimR = R - tyreR * 2.05;
  if (lod !== "far") m.torusXY(cx, cy, rimR, Math.max(0.010, tyreR * 0.46), segs, 4, () => RIM);
  const hubHalf = 0.048;
  m.tube([cx, cy, -hubHalf], [cx, cy, hubHalf], 0.022, 0.022, lod === "near" ? 8 : 5, HUB);
  if (spec.rusty && lod === "near") {
    m.tube([cx, cy, -hubHalf - 0.012], [cx, cy, -hubHalf], 0.012, 0.012, 5, RUST);
    m.tube([cx, cy, hubHalf], [cx, cy, hubHalf + 0.012], 0.012, 0.012, 5, RUST);
  }
  const spokes = lod === "near" ? 12 : lod === "mid" ? 6 : 4;
  const spR = lod === "near" ? 0.0042 : lod === "mid" ? 0.0055 : 0.007;
  const sides = lod === "near" ? 4 : 3;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, zFlange = (i % 2 === 0 ? 1 : -1) * 0.026, aRim = a + (i % 2 === 0 ? 0.22 : -0.22);
    m.tube([cx + Math.cos(a) * 0.016, cy + Math.sin(a) * 0.016, zFlange], [cx + Math.cos(aRim) * (rimR - 0.006), cy + Math.sin(aRim) * (rimR - 0.006), 0], spR, spR, sides, SPOKE, false);
  }
}

function addSaddle(m: BikeMesh, sx: number, sy: number, lod: Lod, spec: BikeSpec): void {
  const wide = spec.style === "road" ? 0.068 : 0.098;
  m.box(sx - 0.135, sx - 0.015, sy, sy + 0.046, -wide, wide, spec.saddle);
  m.box(sx - 0.02, sx + 0.105, sy + 0.006, sy + 0.042, -0.036, 0.036, spec.saddle);
  if (lod === "near" && spec.style !== "road")
    for (const side of [-1, 1]) m.tube([sx - 0.09, sy - 0.042, side * 0.048], [sx - 0.09, sy + 0.004, side * 0.048], 0.014, 0.014, 5, spec.rusty ? RUST : CHROME);
}

function addFrontBasket(m: BikeMesh, x0: number, y0: number, lod: Lod, kind: "wire" | "wicker"): void {
  const x1 = x0 + 0.25, y1 = y0 + 0.23, hw = 0.165, r = kind === "wicker" ? 0.011 : 0.007;
  const main = kind === "wicker" ? BASKET_WICKER : BASKET_WIRE, accent = kind === "wicker" ? BASKET_WICKER_DARK : BASKET_WIRE;
  m.box(x0, x1, y0, y0 + 0.014, -hw, hw, accent, main);
  const corners: [number, number][] = [[x0, -hw], [x1, -hw], [x1, hw], [x0, hw]];
  for (const [cx, cz] of corners) m.tube([cx, y0, cz], [cx, y1, cz], r, r, 4, main);
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i]!, [bx, bz] = corners[(i + 1) % 4]!;
    m.tube([ax, y1, az], [bx, y1, bz], r * 1.15, r * 1.15, 4, main);
    if (lod !== "far") {
      m.tube([ax, (y0 + y1) * 0.5, az], [bx, (y0 + y1) * 0.5, bz], r * 0.85, r * 0.85, 4, accent);
      if (lod === "near") for (const t of [0.33, 0.67])
        m.tube([ax + (bx - ax) * t, y0 + 0.01, az + (bz - az) * t], [ax + (bx - ax) * t, y1, az + (bz - az) * t], r * 0.72, r * 0.72, 4, accent);
    }
  }
}

function addLocks(m: BikeMesh, headX: number, headY: number, seatX: number, seatY: number, rearX: number, rearY: number, lod: Lod, spec: BikeSpec): void {
  if (lod === "far") return;
  const s = lod === "near" ? 5 : 4;
  if (spec.lock === "chain") {
    m.pipe([
      [headX - 0.02, headY - 0.03, 0.038], [headX - 0.08, headY - 0.14, 0.045],
      [headX - 0.05, headY - 0.24, -0.042], [headX + 0.02, headY - 0.13, -0.042], [headX - 0.02, headY - 0.03, 0.038],
    ], 0.016, s, LOCK_SLEEVE);
    m.box(headX - 0.09, headX - 0.045, headY - 0.21, headY - 0.16, 0.025, 0.055, LOCK_BRASS);
  } else {
    const ux = (seatX + headX) * 0.5, uy = (seatY + headY) * 0.5 - 0.06;
    m.pipe([[ux - 0.07, uy - 0.09, 0.032], [ux - 0.07, uy + 0.06, 0.032], [ux + 0.07, uy + 0.06, 0.032], [ux + 0.07, uy - 0.09, 0.032]], 0.011, s, STEEL_DARK);
    m.tube([ux - 0.085, uy - 0.09, 0.032], [ux + 0.085, uy - 0.09, 0.032], 0.017, 0.017, s, LOCK_SLEEVE);
  }
  const lx = rearX + 0.18, ly = rearY + 0.26;
  m.pipe([[lx, ly, -0.042], [lx + 0.04, ly + 0.05, 0], [lx, ly, 0.042]], 0.014, 4, LOCK_SLEEVE);
  m.box(lx - 0.015, lx + 0.015, ly - 0.015, ly + 0.015, 0.04, 0.062, LOCK_RED);
}

function buildStandardBike(spec: BikeSpec, lod: Lod): Float32Array {
  const m = new BikeMesh(), s = lod === "near" ? 6 : 4;
  const R = spec.style === "road" ? 0.33 : 0.345, tyreR = spec.style === "road" ? 0.024 : 0.033;
  const rearX = -0.555, frontX = 0.555, bbX = -0.105, bbY = 0.295, tr = 0.017;
  const seatTopX = -0.255, seatTopY = spec.style === "road" ? 0.78 : 0.81;
  const headBotX = 0.425, headBotY = 0.65, headTopX = 0.365, headTopY = spec.style === "road" ? 0.82 : 0.88;
  const postTopX = seatTopX - 0.038, postTopY = seatTopY + 0.125;

  addWheel(m, rearX, R, R, tyreR, lod, spec);
  addWheel(m, frontX, R, R, tyreR, lod, spec);
  m.tube([bbX, bbY, 0], [seatTopX, seatTopY, 0], tr, tr, s, spec.frame);
  m.tube([headBotX, headBotY, 0], [headTopX, headTopY, 0], tr * 1.15, tr * 1.15, s, spec.frame);
  if (spec.style === "omafiets") {
    m.pipe([[headBotX - 0.01, headBotY + 0.03, 0], [0.15, 0.44, 0], [bbX, bbY, 0]], tr, s, spec.frame);
    m.pipe([[headTopX + 0.01, headTopY - 0.05, 0], [0.10, 0.56, 0], [seatTopX + 0.07, 0.49, 0]], tr * 0.9, s, spec.frame);
  } else {
    m.tube([headBotX - 0.01, headBotY + 0.03, 0], [bbX, bbY, 0], tr, tr, s, spec.frame);
    m.tube([headTopX + 0.01, headTopY - 0.03, 0], [seatTopX, seatTopY - 0.02, 0], tr * 0.95, tr * 0.95, s, spec.frame);
  }
  const stayCol = spec.rusty ? RUST_DARK : spec.frame;
  for (const side of [-1, 1]) {
    const zf = side * 0.052;
    m.tube([headBotX, headBotY, side * 0.02], [frontX, R, zf], 0.013, 0.010, s, spec.frame);
    m.tube([bbX, bbY, side * 0.028], [rearX, R, zf], 0.011, 0.009, 4, stayCol);
    m.tube([seatTopX, seatTopY - 0.04, side * 0.02], [rearX, R, zf], 0.010, 0.009, 4, spec.frame);
  }
  if (spec.style !== "road") {
    const fSegs = lod === "near" ? 10 : lod === "mid" ? 6 : 4;
    m.fender(rearX, R, R + 0.028, 0.034, 0.012, Math.PI * 0.08, Math.PI * 1.15, fSegs, spec.fender, WHITE_TIP);
    m.fender(frontX, R, R + 0.028, 0.034, 0.012, -Math.PI * 0.06, Math.PI * 0.68, fSegs, spec.fender);
    if (lod !== "far") {
      const wire = spec.rusty ? RUST : CHROME;
      for (const side of [-1, 1]) {
        m.tube([rearX, R, side * 0.045], [rearX - R * 0.85, R + R * 0.55, side * 0.036], 0.004, 0.004, 4, wire);
        m.tube([frontX, R, side * 0.045], [frontX + R * 0.82, R + R * 0.52, side * 0.036], 0.004, 0.004, 4, wire);
      }
    }
    m.box(rearX - 0.04, bbX + 0.09, bbY - 0.075, bbY + 0.085, 0.026, 0.064, spec.fender, spec.frame);
    if (lod !== "far") m.box(rearX - 0.02, bbX + 0.07, bbY - 0.082, bbY - 0.055, 0.028, 0.062, DUST);
  } else if (lod !== "far") {
    m.tube([bbX, bbY, 0.035], [bbX, bbY, 0.052], 0.085, 0.085, lod === "near" ? 10 : 6, CHROME);
  }
  if (lod !== "far") {
    m.tube([bbX, bbY, 0.055], [bbX + 0.13, bbY - 0.09, 0.072], 0.010, 0.008, 4, CHROME);
    m.tube([bbX, bbY, -0.055], [bbX - 0.13, bbY + 0.09, -0.072], 0.010, 0.008, 4, CHROME);
    m.box(bbX + 0.10, bbX + 0.17, bbY - 0.105, bbY - 0.078, 0.070, 0.155, GRIP);
    m.box(bbX - 0.17, bbX - 0.10, bbY + 0.078, bbY + 0.105, -0.155, -0.070, GRIP);
  }
  m.tube([seatTopX, seatTopY - 0.01, 0], [postTopX, postTopY, 0], 0.013, 0.013, s, CHROME);
  addSaddle(m, postTopX, postTopY, lod, spec);
  const stemX = headTopX - 0.022, stemY = headTopY + (spec.style === "road" ? 0.09 : 0.145), barW = spec.style === "road" ? 0.24 : 0.275;
  m.tube([headTopX, headTopY, 0], [stemX, stemY, 0], 0.014, 0.013, s, CHROME);
  for (const side of [-1, 1]) {
    if (spec.style === "road") {
      m.pipe([[stemX, stemY, 0], [stemX + 0.06, stemY, side * barW], [stemX + 0.12, stemY - 0.09, side * barW], [stemX + 0.02, stemY - 0.12, side * barW]], 0.012, s, GRIP);
    } else {
      m.pipe([[stemX, stemY, 0], [stemX + 0.03, stemY + 0.04, side * (barW * 0.65)], [stemX - 0.08, stemY + 0.04, side * barW]], 0.012, s, CHROME);
      m.tube([stemX - 0.07, stemY + 0.04, side * (barW * 0.92)], [stemX - 0.16, stemY + 0.03, side * (barW + 0.02)], 0.016, 0.016, s, GRIP);
    }
  }
  if (lod === "near") m.tube([stemX + 0.02, stemY + 0.045, 0.12], [stemX + 0.02, stemY + 0.085, 0.12], 0.024, 0.018, 6, CHROME);
  if (spec.style !== "road") {
    const rackY = R * 2 + 0.055, rackCol = spec.rusty ? RUST_DARK : spec.frame;
    for (const side of [-1, 1]) {
      m.tube([seatTopX - 0.02, rackY, side * 0.072], [rearX - 0.34, rackY, side * 0.068], 0.008, 0.008, 4, spec.frame);
      m.tube([rearX - 0.28, rackY, side * 0.068], [rearX, R, side * 0.05], 0.007, 0.007, 4, rackCol);
    }
    m.tube([rearX - 0.34, rackY, -0.068], [rearX - 0.34, rackY, 0.068], 0.008, 0.008, 4, spec.frame);
    if (lod !== "far") m.tube([rearX - 0.14, rackY, -0.070], [rearX - 0.14, rackY, 0.070], 0.007, 0.007, 4, rackCol);
  }
  if (lod !== "far") {
    m.tube([bbX - 0.08, bbY - 0.03, -0.035], [bbX - 0.14, 0.01, -0.14], 0.009, 0.008, 4, spec.rusty ? RUST : STEEL_DARK);
    const lampX = headTopX + 0.115, lampY = headBotY + 0.12;
    m.tube([headTopX + 0.01, lampY - 0.02, 0], [lampX - 0.02, lampY, 0], 0.006, 0.006, 4, CHROME);
    m.tube([lampX - 0.035, lampY, 0], [lampX + 0.025, lampY, 0], 0.032, 0.038, lod === "near" ? 8 : 6, CHROME);
    m.tube([lampX + 0.022, lampY, 0], [lampX + 0.032, lampY, 0], 0.034, 0.030, lod === "near" ? 8 : 6, LAMP_GLASS);
    m.box(rearX - R - 0.045, rearX - R - 0.012, R + 0.14, R + 0.195, -0.018, 0.018, RUBY_OFF);
  }
  if (spec.basket) addFrontBasket(m, headTopX + 0.09, headBotY + 0.15, lod, spec.basket);
  addLocks(m, headTopX, headTopY, seatTopX, seatTopY, rearX, R, lod, spec);
  return Float32Array.from(m.out);
}

function buildCargoBike(spec: BikeSpec, lod: Lod): Float32Array {
  const m = new BikeMesh(), s = lod === "near" ? 6 : 4;
  const rearR = 0.33, frontR = 0.25, rearX = -0.78, frontX = 0.85, bbX = -0.32, bbY = 0.29;
  const seatTopX = -0.46, seatTopY = 0.78, steerX = -0.02, steerY = 0.86;
  addWheel(m, rearX, rearR, rearR, 0.034, lod, spec);
  addWheel(m, frontX, frontR, frontR, 0.032, lod, spec);
  m.tube([bbX, bbY, 0], [frontX - 0.12, 0.29, 0], 0.026, 0.024, s, spec.frame);
  m.tube([frontX - 0.12, 0.29, 0], [frontX - 0.04, 0.44, 0], 0.022, 0.020, s, spec.frame);
  m.tube([bbX, bbY, 0], [seatTopX, seatTopY, 0], 0.019, 0.018, s, spec.frame);
  m.tube([bbX + 0.08, bbY + 0.02, 0], [steerX, steerY, 0], 0.020, 0.019, s, spec.frame);
  for (const side of [-1, 1]) {
    m.tube([bbX, bbY, side * 0.03], [rearX, rearR, side * 0.055], 0.013, 0.010, 4, RUST_DARK);
    m.tube([seatTopX, seatTopY - 0.03, side * 0.022], [rearX, rearR, side * 0.055], 0.012, 0.010, 4, spec.frame);
    m.tube([frontX - 0.04, 0.44, side * 0.02], [frontX, frontR, side * 0.048], 0.014, 0.011, 4, spec.frame);
  }
  const bx0 = 0.04, bx1 = 0.88, by0 = 0.34, by1 = 0.78, bw = 0.295, wall = 0.026;
  m.box(bx0, bx1, by0, by0 + 0.03, -bw, bw, WOOD_DARK, WOOD_MID);
  const planks = lod === "near" ? 3 : 2, ph = (by1 - by0 - 0.03) / planks;
  for (let p = 0; p < planks; p++) {
    const py0 = by0 + 0.03 + p * ph + 0.004, py1 = by0 + 0.03 + (p + 1) * ph - 0.004;
    const col = p === 0 ? WOOD_DARK : p === 1 ? WOOD_MID : WOOD_LIGHT;
    m.box(bx0, bx1, py0, py1, -bw, -bw + wall, col);
    m.box(bx0, bx1, py0, py1, bw - wall, bw, col);
    m.box(bx0, bx0 + wall, py0, py1, -bw, bw, col);
    m.box(bx1 - wall, bx1, py0, py1, -bw, bw, col);
  }
  m.box(bx0 + 0.04, bx0 + 0.26, by0 + 0.16, by0 + 0.195, -bw + wall, bw - wall, WOOD_LIGHT);
  for (const [cx, cz] of [[bx0, -bw], [bx1, -bw], [bx1, bw], [bx0, bw]] as const)
    m.box(cx - 0.018, cx + 0.018, by0, by1 + 0.012, cz - 0.018, cz + 0.018, RUST_DARK);
  if (lod !== "far") for (const side of [-1, 1]) m.tube([0.16, 0.29, side * 0.14], [0.10, 0.01, side * 0.22], 0.012, 0.010, 4, RUST);
  m.fender(rearX, rearR, rearR + 0.028, 0.036, 0.012, Math.PI * 0.08, Math.PI * 1.12, lod === "near" ? 8 : 5, spec.fender, WHITE_TIP);
  m.box(rearX - 0.03, bbX + 0.09, bbY - 0.07, bbY + 0.08, 0.028, 0.066, spec.fender);
  m.tube([seatTopX, seatTopY, 0], [seatTopX - 0.03, seatTopY + 0.12, 0], 0.014, 0.014, s, CHROME);
  addSaddle(m, seatTopX - 0.03, seatTopY + 0.12, lod, spec);
  m.tube([steerX, steerY, 0], [steerX - 0.03, steerY + 0.15, 0], 0.015, 0.014, s, CHROME);
  for (const side of [-1, 1]) {
    m.pipe([[steerX - 0.03, steerY + 0.15, 0], [steerX - 0.02, steerY + 0.19, side * 0.20], [steerX - 0.11, steerY + 0.19, side * 0.28]], 0.013, s, CHROME);
    m.tube([steerX - 0.10, steerY + 0.19, side * 0.27], [steerX - 0.18, steerY + 0.18, side * 0.29], 0.016, 0.016, 5, GRIP);
  }
  if (lod !== "far") {
    m.tube([bx1 + 0.01, by0 + 0.14, 0], [bx1 + 0.06, by0 + 0.14, 0], 0.032, 0.036, 6, CHROME);
    m.tube([bx1 + 0.056, by0 + 0.14, 0], [bx1 + 0.066, by0 + 0.14, 0], 0.032, 0.028, 6, LAMP_GLASS);
  }
  addLocks(m, steerX, steerY, seatTopX, seatTopY, rearX, rearR, lod, spec);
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
  if (!buf) cache.set(key, (buf = spec.style === "cargo" ? buildCargoBike(spec, lod) : buildStandardBike(spec, lod)));
  return buf;
}
