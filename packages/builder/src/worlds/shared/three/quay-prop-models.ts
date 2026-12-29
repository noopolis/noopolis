// What stands in front of the houses and along the quay of an Amsterdam canal, built from plain shapes: stone strips,
// steps with railings, benches, pots, shrubs, charging posts and parking machines. Metres; +X runs along the wall,
// +Z away from it, and the origin lies on the ground at the wall (at the front edge for the stone strip).
type Colour = readonly [r: number, g: number, b: number];
type Point = readonly [x: number, y: number, z: number];
type Lod = "far" | "mid" | "near";

const hex = (n: number): Colour => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
/** How high the stone strip before a house lies over the pavement: what stands on it stands this much higher. */
export const STOEP_M = 0.09;
const STONE = hex(0x4a4b4a), STONE_TOP = hex(0x5a5b59), IRON = hex(0x17191b), BLACK_WOOD = hex(0x25282a), TEAK = hex(0x4d3d2e);
const CLAY = hex(0x643a2a), GLAZE = hex(0x323c39), SOIL = hex(0x33291f), BLOOM = hex(0xe9e4d8), ROSE = hex(0xb8566a);
const GREENS = [hex(0x22381b), hex(0x304a22), hex(0x41602b), hex(0x284028)] as const, SHADE = [hex(0x121f0f), hex(0x182813)] as const;
// The city paints its bollards and old lanterns one dark maroon. A pane glows after dusk: its blue is negative.
const MAROON = hex(0x2f2123), LAMP_GLASS: Colour = [0.62, 0.64, -1.58];
const STEEL = hex(0x60666a), DARK_STEEL = hex(0x33393f), SIGN_BLUE = hex(0x1f5aa8), WHITE = hex(0xeceeee);

class Shape {
  readonly out: number[] = [];
  private mirrored = false;

  /** Draws `part` again with left and right swapped. */
  mirror(part: () => void): void { this.mirrored = true; part(); this.mirrored = false; }

  triangle(a: Point, b: Point, c: Point, colour: Colour): void {
    const m = this.mirrored ? -1 : 1;
    for (const p of this.mirrored ? [a, c, b] : [a, b, c]) this.out.push(p[0] * m, p[1], p[2], ...colour);
  }

  quad(a: Point, b: Point, c: Point, d: Point, colour: Colour): void { this.triangle(a, b, c, colour); this.triangle(a, c, d, colour); }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: Colour, top = colour): void {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], colour);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], colour);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], colour);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], colour);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
    if (y0 > 0.05) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], colour);
  }

  /** A straight rail of a square section from `a` to `b`. */
  rail(a: Point, b: Point, r: number, colour: Colour): void {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(d[0]!, d[1]!, d[2]!), [dx, dy, dz] = d.map((v) => v / n) as [number, number, number];
    const flat = Math.hypot(dx, dz) || 1, side: Point = [-dz / flat * r, 0, dx / flat * r], up: Point = [-dy * dx / flat * r, flat * r, -dy * dz / flat * r];
    const ring = (p: Point): Point[] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s = 0, u = 0]) => [p[0] + side[0] * s + up[0] * u, p[1] + side[1] * s + up[1] * u, p[2] + side[2] * s + up[2] * u]);
    const p = ring(a), q = ring(b);
    for (let i = 0; i < 4; i++) this.quad(p[i]!, q[i]!, q[(i + 1) % 4]!, p[(i + 1) % 4]!, colour);
  }

  /** A round post from radius `r0` at `y0` to `r1` at `y1`, closed on top. */
  post(y0: number, r0: number, y1: number, r1: number, sides: number, colour: Colour): void {
    const at = (i: number, y: number, r: number): Point => [Math.cos(i / sides * 2 * Math.PI) * r, y, Math.sin(i / sides * 2 * Math.PI) * r];
    for (let i = 0; i < sides; i++) {
      this.quad(at(i + 1, y0, r0), at(i, y0, r0), at(i, y1, r1), at(i + 1, y1, r1), colour);
      this.triangle([0, y1, 0], at(i + 1, y1, r1), at(i, y1, r1), colour);
    }
  }

  /** A round tub that widens to its top, `sides` faces around. */
  tub(x: number, z: number, r: number, high: number, sides: number, colour: Colour): void {
    const at = (i: number, y: number, k: number): Point => [x + Math.cos(i / sides * 2 * Math.PI) * k, y, z + Math.sin(i / sides * 2 * Math.PI) * k];
    for (let i = 0; i < sides; i++) {
      this.quad(at(i + 1, 0, r * 0.72), at(i, 0, r * 0.72), at(i, high, r), at(i + 1, high, r), colour);
      this.triangle([x, high - 0.02, z], at(i + 1, high - 0.02, r), at(i, high - 0.02, r), SOIL);
    }
  }

  /** Leaves over a dark core. */
  bush(at: Point, r: Point, seed: number, leaves: number, leaf: number, bloom?: Colour): void {
    const RINGS = leaves > 40 ? 4 : 3, SIDES = leaves > 40 ? 8 : 6;
    const on = (i: number, j: number, k: number): Point => {
      const v = i / RINGS * Math.PI, u = j / SIDES * 2 * Math.PI;
      return [at[0] + Math.sin(v) * Math.cos(u) * r[0] * k, at[1] + Math.cos(v) * r[1] * k, at[2] + Math.sin(v) * Math.sin(u) * r[2] * k];
    };
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) this.quad(on(i, j, 0.66), on(i, j + 1, 0.66), on(i + 1, j + 1, 0.66), on(i + 1, j, 0.66), SHADE[(i + j) % 2]!);
    this.leaves(at, r, seed, leaves, leaf, (next) => {
      const v = Math.acos(1 - 1.8 * next()), u = next() * 2 * Math.PI, k = 0.62 + next() * 0.4;
      return [Math.sin(v) * Math.cos(u) * k, Math.cos(v) * k, Math.sin(v) * Math.sin(u) * k];
    }, bloom);
  }

  /** Loose leaves where `place` puts them, in parts of `r` around `at`. Every leaf shows both its sides. */
  leaves(at: Point, r: Point, seed: number, count: number, leaf: number, place: (next: () => number) => Point, bloom?: Colour): void {
    let state = seed * 7919 + 17;
    const next = (): number => (state = (state * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      const p = place(next), size = leaf * (0.7 + next() * 0.6), turn = next() * 2 * Math.PI, tip = next() - 0.3;
      const c: Point = [at[0] + p[0] * r[0], at[1] + p[1] * r[1], at[2] + p[2] * r[2]];
      const a: Point = [c[0] + Math.cos(turn) * size, c[1] + tip * size, c[2] + Math.sin(turn) * size], b: Point = [c[0] - Math.sin(turn) * size * 0.7, c[1] + size * 0.5, c[2] + Math.cos(turn) * size * 0.7];
      const colour = bloom && i % 6 === 0 ? bloom : GREENS[i % GREENS.length]!;
      this.triangle(c, a, b, colour); this.triangle(c, b, a, colour);
    }
  }
}

const LEAVES: Readonly<Record<Lod, readonly [share: number, size: number]>> = { near: [1, 1], mid: [0.35, 1.6], far: [0.1, 2.4] };

// The stone strip that belongs to the house, 2 m of it: four slabs with open joints, a little over the pavement.
function stoep(s: Shape, lod: Lod): void {
  const parts = lod === "far" ? 1 : 2, long = 2 / parts, joint = lod === "far" ? 0 : 0.008;
  for (let i = 0; i < parts; i++) s.box(-1 + i * long + joint, -1 + (i + 1) * long - joint, 0, STOEP_M, -1.7, 0, STONE, i % 2 ? STONE_TOP : hex(0x535453));
}

const LANDING = 0.5, RISER = 0.125, TREAD = 0.28, HAND = 0.88;

function railings(s: Shape, lod: Lod, runs: readonly (readonly Point[])[]): void {
  if (lod === "far") return;
  const thick = lod === "near" ? 0.017 : 0.022;
  for (const run of runs) for (let i = 0; i < run.length; i++) {
    const [x, y, z] = run[i]!, next = run[i + 1];
    s.box(x - 0.035, x + 0.035, y, y + HAND + 0.05, z - 0.035, z + 0.035, IRON);
    if (lod === "near") { s.box(x - 0.055, x + 0.055, y, y + 0.12, z - 0.055, z + 0.055, IRON); s.box(x - 0.05, x + 0.05, y + HAND + 0.02, y + HAND + 0.09, z - 0.05, z + 0.05, IRON); }
    if (next) for (const h of [HAND, HAND * 0.5]) s.rail([x, y + h, z], [next[0], next[1] + h, next[2]], thick, IRON);
  }
}

// A landing before the door with the steps down along the wall.
function sideSteps(s: Shape, lod: Lod): void {
  s.box(-0.62, 0.62, 0, LANDING, -0.12, 0.96, STONE, STONE_TOP);
  for (let i = 1; i <= 3; i++) s.box(0.62 + (i - 1) * TREAD, 0.62 + i * TREAD, 0, LANDING - i * RISER, -0.12, 0.96, STONE, STONE_TOP);
  if (lod === "near") {
    s.box(-0.65, 0.65, LANDING, LANDING + 0.035, -0.12, 0.99, STONE_TOP);
    s.box(-0.36, 0.2, 0.12, 0.36, 0.955, 0.965, IRON);
  }
  railings(s, lod, [[[-0.57, LANDING, 0.05], [-0.57, LANDING, 0.9], [0.57, LANDING, 0.9], [0.62 + 2.6 * TREAD, RISER, 0.9]]]);
}

// A landing before the door with the steps straight down to the street.
function frontSteps(s: Shape, lod: Lod): void {
  s.box(-0.66, 0.66, 0, 0.39, -0.12, 0.5, STONE, STONE_TOP);
  s.box(-0.66, 0.66, 0, 0.26, 0.5, 0.76, STONE, STONE_TOP);
  s.box(-0.66, 0.66, 0, 0.13, 0.76, 1.0, STONE, STONE_TOP);
  railings(s, lod, [-0.61, 0.61].map((x) => [[x, 0.39, 0.42], [x, 0.13, 0.92]] as const));
}

function bench(s: Shape, lod: Lod, wood: Colour): void {
  const slats = lod === "near" ? 4 : 1;
  for (let i = 0; i < slats; i++) s.box(-0.75, 0.75, 0.42, 0.455, 0.12 + i * 0.42 / slats, 0.12 + (i + 1) * 0.42 / slats - (slats > 1 ? 0.015 : 0), wood);
  for (let i = 0; i < Math.min(3, slats); i++) s.box(-0.75, 0.75, 0.55 + i * 0.12, slats > 1 ? 0.64 + i * 0.12 : 0.88, 0.06, 0.09, wood);
  if (lod === "far") return;
  for (const x of [-0.7, 0.64]) {
    s.box(x, x + 0.06, 0, 0.42, 0.47, 0.53, wood);
    s.box(x, x + 0.06, 0, 0.9, 0.05, 0.11, wood);
    s.box(x, x + 0.06, 0.62, 0.66, 0.08, 0.54, wood);
    s.box(x, x + 0.06, 0.42, 0.62, 0.47, 0.53, wood);
  }
}

function planted(s: Shape, lod: Lod, pots: readonly (readonly [x: number, z: number, r: number, high: number, bush: Point, colour: Colour, bloom?: Colour])[]): void {
  const [share, size] = LEAVES[lod], sides = lod === "near" ? 10 : 6;
  pots.forEach(([x, z, r, high, b, colour, bloom], i) => {
    s.tub(x, z, r, high, sides, colour);
    s.bush([x, high + b[1] * 0.75, z], b, i + 3, Math.round(170 * share * Math.max(0.5, b[1] / 0.3)), 0.1 * size, bloom);
  });
}

// A climbing rose against the wall, on a low bed.
function shrub(s: Shape, lod: Lod): void {
  const [share, size] = LEAVES[lod], leaves = (n: number): number => Math.round(n * share);
  s.bush([-0.1, 0.42, 0.3], [0.55, 0.55, 0.3], 11, leaves(260), 0.12 * size, BLOOM);
  s.bush([0.15, 1.25, 0.22], [0.5, 0.6, 0.24], 12, leaves(260), 0.12 * size, BLOOM);
  s.bush([-0.05, 1.95, 0.16], [0.32, 0.42, 0.18], 13, leaves(130), 0.11 * size, BLOOM);
}

// A metre of a garden hedge, 1 m high: leaves on all its sides over a dark core.
function hedge(s: Shape, lod: Lod): void {
  const [share, size] = LEAVES[lod], half: Point = [0.5, 0.5, 0.19];
  s.box(-0.5, 0.5, 0, 0.9, -0.14, 0.14, SHADE[0]!, SHADE[1]!);
  s.leaves([0, 0.5, 0], half, 21, Math.round(420 * share), 0.055 * size, (next) => {
    const side = next(), u = next() * 2 - 1, v = next() * 2 - 1, out = 0.72 + next() * 0.34;
    return side < 0.4 ? [u, v, out] : side < 0.8 ? [u, v, -out] : [u, out, v];
  });
}

function charger(s: Shape, lod: Lod): void {
  s.box(-0.16, 0.16, 0, 1.4, -0.11, 0.11, DARK_STEEL, STEEL);
  if (lod === "far") return;
  for (const z of [-0.115, 0.11]) { s.box(-0.1, 0.1, 1.14, 1.3, z, z + 0.005, WHITE); s.box(-0.05, 0.05, 0.82, 0.94, z, z + 0.005, IRON); }
  if (lod === "near") for (const x of [-0.175, 0.16]) s.box(x, x + 0.015, 0.7, 1.02, -0.06, 0.06, IRON);
}

function parkingMachine(s: Shape, lod: Lod): void {
  s.box(-0.24, 0.24, 0, 0.55, -0.17, 0.17, STEEL);
  s.box(-0.27, 0.27, 0.55, 1.5, -0.2, 0.2, hex(0x74797c), STEEL);
  s.box(-0.035, 0.035, 1.5, 2.75, -0.035, 0.035, STEEL);
  s.box(-0.25, 0.25, 2.1, 2.72, -0.055, 0.055, SIGN_BLUE);
  if (lod === "far") return;
  for (const [z, m] of [[0.055, 1], [-0.06, -1]] as const) {
    const bar = (x0: number, x1: number, y0: number, y1: number): void => s.box(Math.min(x0 * m, x1 * m), Math.max(x0 * m, x1 * m), y0, y1, z, z + 0.005, WHITE);
    bar(-0.11, -0.05, 2.17, 2.6); bar(-0.05, 0.1, 2.54, 2.6); bar(-0.05, 0.1, 2.35, 2.41); bar(0.06, 0.12, 2.39, 2.56);
  }
  for (const z of [-0.206, 0.2]) { s.box(-0.13, 0.13, 1.18, 1.36, z, z + 0.006, IRON); s.box(-0.1, 0.02, 0.9, 1.06, z, z + 0.006, DARK_STEEL); }
}

// The cast-iron bollard: a cone with a ring and a round head, dark maroon.
function bollard(s: Shape, lod: Lod): void {
  const sides = lod === "near" ? 12 : lod === "mid" ? 8 : 5;
  s.post(0, 0.078, 0.7, 0.056, sides, MAROON);
  if (lod === "far") { s.post(0.7, 0.056, 0.84, 0.03, sides, MAROON); return; }
  s.post(0.7, 0.066, 0.745, 0.066, sides, MAROON);
  s.post(0.745, 0.055, 0.8, 0.05, sides, MAROON);
  s.post(0.8, 0.05, 0.84, 0.026, sides, MAROON);
}

// The old canal lantern: a cast-iron post on a wide foot, four brackets, four panes that lean out and a roof with a crown.
const PANE_FOOT = 3.66, PANE_TOP = 4.24, PANE_IN = 0.125, PANE_OUT = 0.21;
function lantern(s: Shape, lod: Lod, wide = lod === "far" ? 1.25 : 1): void {
  const sides = lod === "near" ? 12 : lod === "mid" ? 8 : 5;
  for (const [y0, r0, y1, r1] of [[0, 0.17, 0.22, 0.13], [0.22, 0.115, 0.95, 0.085], [0.95, 0.11, 1.02, 0.11], [1.02, 0.07 * wide, 3.2, 0.045 * wide], [3.2, 0.07, 3.27, 0.07], [3.27, 0.04 * wide, 3.45, 0.03 * wide]] as const) s.post(y0, r0, y1, r1, sides, MAROON);
  const corner = (i: number, r: number, y: number): Point => [i === 0 || i === 3 ? -r : r, y, i < 2 ? -r : r];
  for (let i = 0; i < 4; i++) {
    const a = corner(i, PANE_IN, PANE_FOOT), b = corner((i + 1) % 4, PANE_IN, PANE_FOOT), c = corner((i + 1) % 4, PANE_OUT, PANE_TOP), d = corner(i, PANE_OUT, PANE_TOP);
    s.quad(b, a, d, c, LAMP_GLASS);
    if (lod !== "far") s.rail(a, d, 0.012, MAROON);
    const [knee, hand] = [corner(i, 0.075, 3.5), corner(i, PANE_IN - 0.02, PANE_FOOT)];
    if (lod !== "far") { s.rail([0, 3.3, 0], knee, 0.012, MAROON); s.rail(knee, hand, 0.012, MAROON); }
    s.quad(corner((i + 1) % 4, 0.235, PANE_TOP + 0.045), corner(i, 0.235, PANE_TOP + 0.045), corner(i, 0.075, PANE_TOP + 0.2), corner((i + 1) % 4, 0.075, PANE_TOP + 0.2), MAROON);
    if (lod === "near") for (const k of [0, 0.25, 0.5, 0.75]) {
      const p = corner(i, 0.23, PANE_TOP + 0.045), q = corner((i + 1) % 4, 0.23, PANE_TOP + 0.045), x = p[0] + (q[0] - p[0]) * k, z = p[2] + (q[2] - p[2]) * k, r = k ? 0.014 : 0.02;
      s.box(x - r, x + r, p[1], p[1] + (k ? 0.045 : 0.085), z - r, z + r, MAROON);
    }
  }
  s.box(-PANE_IN - 0.02, PANE_IN + 0.02, PANE_FOOT - 0.03, PANE_FOOT, -PANE_IN - 0.02, PANE_IN + 0.02, MAROON);
  s.box(-0.235, 0.235, PANE_TOP, PANE_TOP + 0.045, -0.235, 0.235, MAROON);
  for (const [y0, r0, y1, r1] of [[4.44, 0.07, 4.49, 0.055], [4.49, 0.06, 4.56, 0.085], [4.56, 0.085, 4.62, 0.05], [4.62, 0.02, 4.72, 0.01]] as const) s.post(y0, r0, y1, r1, Math.min(8, sides), MAROON);
}

const MODELS: Readonly<Record<string, (shape: Shape, lod: Lod) => void>> = {
  "quay-stoep": stoep,
  "quay-steps-right": sideSteps,
  "quay-steps-left": (s, lod) => s.mirror(() => sideSteps(s, lod)),
  "quay-steps-front": frontSteps,
  "quay-bench": (s, lod) => bench(s, lod, BLACK_WOOD),
  "quay-bench-teak": (s, lod) => bench(s, lod, TEAK),
  "quay-pots": (s, lod) => planted(s, lod, [
    [-0.52, 0.26, 0.17, 0.3, [0.2, 0.34, 0.2], CLAY], [-0.14, 0.22, 0.14, 0.24, [0.17, 0.2, 0.17], CLAY, ROSE],
    [0.2, 0.28, 0.19, 0.34, [0.24, 0.28, 0.22], GLAZE, BLOOM], [0.56, 0.22, 0.13, 0.22, [0.16, 0.3, 0.16], CLAY],
  ]),
  "quay-tubs": (s, lod) => planted(s, lod, [[-0.3, 0.32, 0.25, 0.46, [0.34, 0.5, 0.3], GLAZE], [0.34, 0.28, 0.2, 0.34, [0.24, 0.26, 0.22], CLAY, ROSE]]),
  "quay-shrub": shrub,
  "yard-hedge": hedge,
  "yard-bush": (s, lod) => s.bush([0, 0.42, 0], [0.5, 0.55, 0.5], 31, Math.round(300 * LEAVES[lod][0]), 0.075 * LEAVES[lod][1]),
  "quay-bollard": bollard,
  "quay-lantern": (s, lod) => lantern(s, lod),
  "quay-lantern-distant": (s, lod) => lantern(s, lod, 1.7),
  "quay-charger": charger,
  "quay-parking-machine": parkingMachine,
};

const built = new Map<string, Float32Array>();

/** The model of a quay prop, six floats a vertex, or undefined for a name it does not know. */
export function quayPropMesh(slug: string, lod: Lod): Float32Array | undefined {
  const key = `${slug}/${lod}`, model = MODELS[slug];
  let mesh = built.get(key);
  if (!mesh && model) {
    const shape = new Shape();
    model(shape, lod);
    built.set(key, (mesh = Float32Array.from(shape.out)));
  }
  return mesh;
}

/** Its [length, depth, height] in metres. */
export function quayPropSize(slug: string): readonly [number, number, number] | undefined {
  const mesh = quayPropMesh(slug, "near"), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  if (!mesh) return undefined;
  for (let i = 0; i < mesh.length; i += 6) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k]!, mesh[i + k]!); high[k] = Math.max(high[k]!, mesh[i + k]!); }
  return [high[0]! - low[0]!, high[2]! - low[2]!, high[1]! - low[1]!];
}
