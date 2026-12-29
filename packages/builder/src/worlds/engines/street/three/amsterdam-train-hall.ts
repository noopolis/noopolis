// The four roofs over the tracks of Amsterdam Centraal in the detailed look, over their whole mapped length: dark
// lattice arches, a band of frosted glass low on each side, grey boards above it and a raised light along the ridge.
import { renderLook } from "../../../core/index.ts";
import { illuminated, type MeshSink } from "../../../shared/three/index.ts";
import { inFootprint, orientedBox, type Point, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { MapBuilding } from "../layout/city-map-buildings.ts";
import { GROUND_Y, RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";
import { ribStations, shedColumns, shedFrames, shedLamps, type ShedFrame } from "../layout/city-map-sheds.ts";
import { triangulate } from "./city-backdrop-sink.ts";

type P3 = readonly [number, number, number];
const metres = (m: number): number => m / CITY_UNIT;

const LOUVRE = "#a9b1b3", GLASS = "#eef3f4", OUTER_GLASS = "#4e5859", LAMP = "#fff1d6", GOLD = "#c9a246";
/** How a roof is painted: the two old ones are dark inside, with white frames in their ends; the middle one, a century
 *  younger, and the one on the water side are pale steel and mostly glass. */
interface Paint { steel: string; web: string; board: string; low: string; roof: string; bar: string; frame: string;
  /** The angle the side glass goes up to, and whether glass or boards close the ridge. */
  glassTop: number; light: boolean }
const OLD: Paint = { steel: "#23282a", web: "#30363a", board: "#38352e", low: "#9d9a8e", roof: "#747c7e", bar: "#6b7070", frame: "#ecede8", glassTop: 42, light: true };
const YOUNG: Paint = { steel: "#7a8385", web: "#8d9596", board: "#4a4d4a", low: "#9aa0a0", roof: "#a9b0b1", bar: "#a7afb0", frame: "#aeb5b5", glassTop: 73, light: false };
const paintOf = ({ building }: ShedFrame): Paint => building.name === "Zuidkap" || building.name === "Noordkap" ? OLD : YOUNG;
/** How much of the frosted panes one sees: thicker than the plain sheds' clear glass. */
export const HALL_GLASS_ALPHA = 0.55;

// The arch by its angle from the eaves (0) to the ridge (90 degrees): a low wall, glass, boards, then the raised light.
const DEG = Math.PI / 180, LOW = 10 * DEG, RIDGE = 73 * DEG, STEPS = [0, 10, 21, 32, 42, 52, 63, 73, 82, 90].map((d) => d * DEG);
const DEEP = metres(1.05), RAISED = metres(0.75), CHORD = metres(0.22), WEB = metres(0.09), PANE = metres(1);

/** True where Centraal's own roofs stand in for the general glass sheds: the detailed look only. */
export const amsterdamHall = (map: CityMap | undefined): boolean => map?.city === "amsterdam" && renderLook() === "detailed";

const SIGNAL_HOUSE = "Seinwachtershuis", PROMENADE = "Amsterdam Centraal IJboulevard";

/** What the map has as solid buildings inside the hall, drawn by the hall itself: the signal house, which stands on
 *  legs over its platform, the long narrow valley between two of the roofs, and the open promenade on the water. */
export function inAmsterdamHall(map: CityMap, building: MapBuilding): boolean {
  if (!amsterdamHall(map)) return false;
  if (building.name === SIGNAL_HOUSE || building.name === PROMENADE) return true;
  if (building.use !== "works" || building.name) return false;
  const { lo, hi } = orientedBox(building.rings[0] ?? []);
  return hi[0] - lo[0] > metres(300) && hi[1] - lo[1] < metres(4);
}

const roofs = new WeakMap<CityMap, readonly (readonly (readonly Point2[])[])[]>();
function underRoof(map: CityMap, p: Point2): boolean {
  let rings = roofs.get(map);
  if (!rings) roofs.set(map, (rings = shedFrames(map).map(({ building }) => building.rings)));
  return rings.some((ring) => inFootprint(p, ring));
}

/** The map's fences between two stairs stand on the ground below the hall's platforms, which have railings of their own. */
export const underAmsterdamHall = (map: CityMap, points: readonly Point2[]): boolean =>
  amsterdamHall(map) && points.every((p) => underRoof(map, p));

interface Arch { at(a: number, side: 1 | -1, angle: number, over?: number): Point; from: number; to: number }

function archOf(frame: ShedFrame, origin: P3): Arch {
  const rise = frame.crown - frame.eave;
  return {
    from: frame.from, to: frame.to,
    // `over` stands off the roof's skin, outward when positive.
    at(a, side, angle, over = 0) {
      const b = frame.mid + side * Math.cos(angle) * (frame.half + over), y = frame.eave + Math.sin(angle) * (rise + over);
      return [frame.u[0] * a + frame.v[0] * b - origin[0], y, frame.u[1] * a + frame.v[1] * b - origin[2]];
    },
  };
}

// A square bar between two points: its four long faces.
function bar(m: MeshSink, a: Point, b: Point, size: number, color: string): void {
  const d = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!] as const, length = Math.hypot(...d) || 1;
  let side: P3 = [-d[2], 0, d[0]];
  const flat = Math.hypot(...side);
  side = flat < 1e-6 ? [1, 0, 0] : [side[0] / flat, 0, side[2] / flat];
  const up: P3 = [(d[1] * side[2] - d[2] * side[1]) / length, (d[2] * side[0] - d[0] * side[2]) / length, (d[0] * side[1] - d[1] * side[0]) / length];
  const shift = (p: Point, i: number, j: number, k: 0 | 1 | 2): number => p[k]! + (side[k] * i + up[k] * j) * size / 2;
  const corner = (p: Point, i: number, j: number): Point => [shift(p, i, j, 0), shift(p, i, j, 1), shift(p, i, j, 2)];
  const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
  ring.forEach(([i, j], k) => {
    const [n, o] = ring[(k + 1) % 4]!;
    m.face([corner(a, i, j), corner(a, n, o), corner(b, n, o), corner(b, i, j)], color, [0.95, 0.82, 0.7, 0.86][k]!);
  });
}

// The raised light has a low gable of its own along the ridge.
const lightOver = (angle: number): number => RAISED * (1 + 0.9 * (angle - RIDGE) / (90 * DEG - RIDGE));

// The gilded winged wheel over the city's end of the oldest roof: a fan of feathers to each side.
function wings(m: MeshSink, { at }: Arch, a: number, over: number): void {
  const foot = at(a, 1, 90 * DEG, over), out = at(a, 1, 80 * DEG, over), flat = Math.hypot(out[0]! - foot[0]!, out[2]! - foot[2]!);
  const [x, z] = [(out[0]! - foot[0]!) / flat, (out[2]! - foot[2]!) / flat];
  const point = (across: number, up: number): Point => [foot[0]! + x * metres(across), foot[1]! + metres(up), foot[2]! + z * metres(across)];
  for (const side of [1, -1]) for (let k = 0; k < 6; k++) {
    const lean = 0.35 + k * 0.17, tip = 3.9 - k * 0.42;
    bar(m, point(side * 0.35, 1 + k * 0.05), point(side * (0.35 + Math.sin(lean) * tip * 0.62), 1 + Math.cos(lean) * tip), metres(0.26), GOLD);
  }
  for (let k = 0; k < 10; k++) {
    const [p, q] = [k, k + 1].map((i) => point(Math.cos(i * Math.PI / 5) * 0.6, 1 + Math.sin(i * Math.PI / 5) * 0.6)) as [Point, Point];
    bar(m, p, q, metres(0.18), GOLD);
  }
}

// The city's name in red panes on the roof's water side, read from the water: five panes wide and seven high a letter.
const LETTERS: Readonly<Record<string, string>> = {
  A: "01110 10001 10001 11111 10001 10001 10001",
  M: "10001 11011 10101 10001 10001 10001 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
  E: "11111 10000 10000 11110 10000 10000 11111",
  R: "11110 10001 10001 11110 10100 10010 10001",
  D: "11110 10001 10001 10001 10001 10001 11110",
};
function cityName(m: MeshSink, { at, from, to }: Arch, frame: ShedFrame): void {
  const text = "AMSTERDAM", cell = (to - from) / (text.length * 6 + 5), water = frame.v[1] < 0 ? 1 : -1;
  // Whoever looks from the water has the shed's east end at the left.
  const start = frame.u[0] > 0 ? to : from, step = frame.u[0] > 0 ? -cell : cell;
  [...text].forEach((letter, n) => [...LETTERS[letter]!.replaceAll(" ", "")].forEach((on, i) => {
    if (on === "0") return;
    const a = start + step * (3 + n * 6 + i % 5), high = (58 - Math.floor(i / 5) * 5.2) * DEG, low = high - 5.2 * DEG, over = metres(0.1);
    m.face([at(a, water, low, over), at(a + step, water, low, over), at(a + step, water, high, over), at(a, water, high, over)], "#8f4637", 0.95);
  }));
}

/** One roof: its steel, boards and lamps into `m`, its panes into `pane`. */
export function amsterdamHallShed(m: MeshSink, pane: MeshSink, map: CityMap, frame: ShedFrame, origin: P3): void {
  const paint = paintOf(frame), glassTop = paint.glassTop * DEG + 1e-6;
  const arch = archOf(frame, origin), ribs = ribStations(frame), { at, from, to } = arch;
  ribs.forEach((a, k) => k % 2 ? lightRib(m, arch, a, paint) : lattice(m, arch, a, paint));
  for (const side of [1, -1] as const) {
    for (let k = 0; k + 1 < ribs.length; k++) {
      const a0 = ribs[k]!, a1 = ribs[k + 1]!;
      for (let i = 0; i + 1 < STEPS.length; i++) {
        const low = STEPS[i]!, high = STEPS[i + 1]!, ridge = low >= RIDGE - 1e-6;
        const sheet = (over: number, top = over): Point[] => [at(a0, side, low, over), at(a1, side, low, over), at(a1, side, high, top), at(a0, side, high, top)];
        if (ridge && paint.light) pane.face(sheet(lightOver(low), lightOver(high)), GLASS, 0.95);
        else if (!ridge && (low >= LOW - 1e-6 && high <= glassTop)) pane.face(sheet(0), GLASS, 0.95);
        else {
          m.face(sheet(metres(0.07)), paint.roof, side > 0 ? 0.95 : 0.88);
          m.face(sheet(-metres(0.07)), low < LOW ? paint.low : paint.board, 0.82);
        }
      }
      // The standing side of the raised light.
      if (paint.light) m.face([at(a0, side, RIDGE), at(a1, side, RIDGE), at(a1, side, RIDGE, RAISED), at(a0, side, RIDGE, RAISED)], LOUVRE, 0.9);
      glazingBars(m, arch, side, a0, a1, paint);
    }
    for (const [angle, over, size] of [[0, 0, 0.45], [LOW, -0.1, 0.16], [21 * DEG, -0.45, 0.34], [42 * DEG, -0.1, 0.2], [52 * DEG, -0.25, 0.16], [RIDGE, -0.1, 0.24]] as const) {
      bar(m, at(from, side, angle, metres(over)), at(to, side, angle, metres(over)), metres(size), paint.steel);
    }
    for (const [a, out] of [[from, -1], [to, 1]] as const) screen(m, pane, arch, side, a, out, paint);
  }
  const top = paint.light ? lightOver(90 * DEG) : 0;
  bar(m, at(from, 1, 90 * DEG, top), at(to, 1, 90 * DEG, top), metres(0.14), paint.web);
  if (frame.building.name === "Overkapping IJsei") cityName(m, arch, frame);
  if (frame.building.name === "Zuidkap") wings(m, arch, frame.u[0] > 0 ? to : from, top);
  const yaw = Math.atan2(frame.u[1], frame.u[0]);
  for (const [x, z] of shedColumns(map, frame)) m.box(x - origin[0], GROUND_Y, z - origin[2], metres(0.42), frame.eave - GROUND_Y, metres(0.42), paint.steel, yaw);
  for (const { at: [x, z], y } of shedLamps(map, frame)) {
    m.box(x - origin[0], y + metres(0.14), z - origin[2], metres(0.05), frame.eave - y, metres(0.05), paint.steel, yaw);
    m.box(x - origin[0], y, z - origin[2], metres(2.6), metres(0.12), metres(0.2), illuminated(LAMP), yaw);
  }
}

// A main arch: two curved chords a metre apart with a zigzag between them.
function lattice(m: MeshSink, { at }: Arch, a: number, { steel, web }: Paint): void {
  for (const side of [1, -1] as const) for (let i = 0; i + 1 < STEPS.length; i++) {
    const low = STEPS[i]!, high = STEPS[i + 1]!, mid = (low + high) / 2, inner = -DEEP;
    bar(m, at(a, side, low, -CHORD), at(a, side, high, -CHORD), CHORD, steel);
    bar(m, at(a, side, low, inner), at(a, side, high, inner), CHORD, steel);
    bar(m, at(a, side, low, inner), at(a, side, mid, -CHORD), WEB, web);
    bar(m, at(a, side, mid, -CHORD), at(a, side, high, inner), WEB, web);
  }
}

function lightRib(m: MeshSink, { at }: Arch, a: number, { steel }: Paint): void {
  for (const side of [1, -1] as const) for (let i = 0; i + 1 < STEPS.length; i++)
    bar(m, at(a, side, STEPS[i]!, -CHORD * 0.6), at(a, side, STEPS[i + 1]!, -CHORD * 0.6), CHORD * 0.7, steel);
}

// Fine bars between the panes, a metre apart, in the side glass and the ridge light.
function glazingBars(m: MeshSink, { at }: Arch, side: 1 | -1, a0: number, a1: number, { bar: color, glassTop, light }: Paint): void {
  const count = Math.max(1, Math.round((a1 - a0) / PANE)), half = metres(0.03);
  const strip = (a: number, low: number, high: number, over: number, top = over): void =>
    m.face([at(a - half, side, low, over), at(a + half, side, low, over), at(a + half, side, high, top), at(a - half, side, high, top)], color, 0.85);
  for (let k = 1; k < count; k++) {
    const a = a0 + (a1 - a0) * k / count;
    for (let i = 0; i + 1 < STEPS.length; i++) {
      if (STEPS[i]! >= RIDGE - 1e-6) { if (light) strip(a, STEPS[i]!, STEPS[i + 1]!, lightOver(STEPS[i]!) - metres(0.03), lightOver(STEPS[i + 1]!) - metres(0.03)); }
      else if (STEPS[i]! >= LOW - 1e-6 && STEPS[i + 1]! <= glassTop * DEG + 1e-6) strip(a, STEPS[i]!, STEPS[i + 1]!, -metres(0.03));
    }
  }
}

// The glazed end over the trains, from the eaves up: tall panes, dark from outside, between pale frames.
function screen(m: MeshSink, pane: MeshSink, { at }: Arch, side: 1 | -1, a: number, out: number, { steel, frame }: Paint): void {
  const eaves = at(a, side, 0), ridge = at(a, side, 90 * DEG), level = eaves[1]!, off = metres(0.12) * out;
  const foot = (angle: number, by = 0): Point => { const p = at(a + by, side, angle); return [p[0]!, level, p[2]!]; };
  for (let i = 0; i + 1 < STEPS.length; i++) {
    const low = STEPS[i]!, high = STEPS[i + 1]!;
    pane.face([foot(low), foot(high), at(a, side, high), at(a, side, low)], GLASS, 0.85);
    m.face([foot(low, off), foot(high, off), at(a + off, side, high), at(a + off, side, low)], OUTER_GLASS, 0.9);
    bar(m, at(a, side, low, RAISED * 0.3), at(a, side, high, RAISED * 0.3), metres(0.5), steel);
  }
  const span = Math.hypot(ridge[0]! - eaves[0]!, ridge[2]! - eaves[2]!), posts = Math.round(span / metres(1.25));
  for (let k = 0; k <= posts; k++) {
    const angle = Math.acos(1 - k / posts), heavy = k % 3 === 0;
    if (k) for (const by of [2 * off, -off]) bar(m, foot(angle, by), at(a + by, side, angle), metres(heavy ? 0.2 : 0.08), frame);
  }
  for (const share of [0, 0.3, 0.55, 0.8]) for (const by of [2 * off, -off]) {
    const edge = at(a + by, side, Math.asin(share)), top = at(a + by, side, 90 * DEG), y = level + (ridge[1]! - level) * share;
    bar(m, [top[0]!, y, top[2]!], [edge[0]!, y, edge[2]!], metres(share ? 0.12 : 0.4), share ? frame : steel);
  }
}

const HOUSE = "#2f3734", HOUSE_DARK = "#222725", SHUTTER = "#a8986a", HOUSE_ROOF = "#3d4543";

// A stone deck a step over the quay.
function promenade(m: MeshSink, ring: readonly Point2[], origin: P3): void {
  const top = GROUND_Y + metres(0.9), at = ([x, z]: Point2, y: number): Point => [x - origin[0], y, z - origin[2]];
  for (const [a, b, c] of triangulate([ring])) m.face([at(a, top), at(b, top), at(c, top)], "#837e74", 0.96);
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!; m.face([at(a, GROUND_Y), at(b, GROUND_Y), at(b, top), at(a, top)], "#6b665d", 0.85); });
}

/** The old signal house on its iron legs over the platform, and the gutter between the two northern roofs. */
export function amsterdamHallFittings(m: MeshSink, map: CityMap, origin: P3): void {
  for (const building of map.buildings) {
    if (!inAmsterdamHall(map, building)) continue;
    if (building.name === PROMENADE) {
      promenade(m, building.rings[0] ?? [], origin);
      continue;
    }
    const { u, v, lo, hi } = orientedBox(building.rings[0] ?? []), yaw = Math.atan2(u[1], u[0]);
    const long = hi[0] - lo[0], wide = hi[1] - lo[1], middle = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2] as const;
    // A box at `s` along and `t` across from the middle, `y` its foot.
    const box = (s: number, t: number, y: number, w: number, h: number, d: number, color: string): void => {
      const a = middle[0] + s, b = middle[1] + t;
      m.box(u[0] * a + v[0] * b - origin[0], y, u[1] * a + v[1] * b - origin[2], w, h, d, color, yaw);
    };
    if (building.name !== SIGNAL_HOUSE) {
      box(0, 0, GROUND_Y + metres(7.4), long, metres(0.25), wide + metres(0.6), OLD.roof);
      continue;
    }
    const floor = RAILWAY_PLATFORM_Y + metres(4.6), high = metres(3.6);
    for (const s of [-0.42, -0.14, 0.14, 0.42]) {
      for (const t of [-0.4, 0.4]) {
        box(s * long, t * wide, RAILWAY_PLATFORM_Y, metres(0.45), floor - RAILWAY_PLATFORM_Y, metres(0.45), HOUSE_DARK);
        box(s * long, t * wide, RAILWAY_PLATFORM_Y, metres(0.75), metres(1.1), metres(0.75), HOUSE);
      }
      box(s * long, 0, floor - metres(0.95), metres(0.3), metres(0.35), wide, HOUSE_DARK);
    }
    for (const t of [-0.4, 0.4]) box(0, t * wide, floor - metres(0.6), long, metres(0.6), metres(0.35), HOUSE_DARK);
    // The cabin: a wider middle, a bay at each end, a band of shutters between iron plates, a low roof.
    for (const [s, w, d] of [[0, long * 0.62, wide], [-0.38 * long, long * 0.24, wide * 0.78], [0.38 * long, long * 0.24, wide * 0.78]] as const) {
      box(s, 0, floor, w, high, d, HOUSE);
      box(s, 0, floor + metres(0.95), w + metres(0.06), metres(1.35), d + metres(0.06), SHUTTER);
      const posts = Math.round(w / metres(1.3));
      for (let k = 0; k <= posts; k++) box(s - w / 2 + w * k / posts, 0, floor + metres(0.95), metres(0.12), metres(1.35), d + metres(0.12), HOUSE_DARK);
      box(s, 0, floor + high, w + metres(0.3), metres(0.18), d + metres(0.3), HOUSE_ROOF);
    }
    box(0, 0, floor - metres(0.05), long + metres(1.2), metres(0.12), wide + metres(1.2), HOUSE_DARK);
    for (const t of [-1, 1]) box(0, t * (wide / 2 + metres(0.58)), floor + metres(0.85), long + metres(1.2), metres(0.06), metres(0.05), HOUSE_DARK);
  }
}
