// The interior kit set into the furnishing helpers. Each function here records its fixtures and draws the kit's models
// once they are in, answering false while they are not, so its caller draws its own stand-in. Room metres, the floor's
// top at FLOOR, a heading the way a seat faces (+z is π / 2). A fixture people use carries an id (`kit/...`): its
// moving parts are drawn under `<id>/off` (shown at rest) and `<id>/on` (shown in use), and a view swaps them.
import type { MeshSink } from "./city-solids.ts";
import { fixtureFootprint, fixturePoint, fixtureSheet, placeFixture } from "./interior-kit.ts";
import { homeStand, type HomePlace, type KitchenWork, type RestTag } from "./home-place.ts";
import type { PlacedFixture } from "./city-solids.ts";
import type { FixtureName, FixtureOptions, FixtureSheet } from "./interior-kit.ts";
import type { Point3 } from "./interior-types.ts";
import { MODEL_PER_METRE as M } from "./vehicle-sizes.ts";

const FLOOR = .14, UP = Math.PI / 2, DOWN = -Math.PI / 2;
// How far a fridge door swings open in use (radians).
export const FRIDGE_OPEN = 1.75;
type Scale = [number, number, number];

const size = (name: FixtureName): readonly number[] => fixtureSheet(name).size;
const floorAt = (x: number, z: number, y = 0): Point3 => [x, FLOOR + y, z];

export function fitFixture(m: MeshSink, name: FixtureName, x: number, y: number, z: number, width: number, height: number,
  depth: number, heading = UP, colors?: Readonly<Record<string, string>>, id?: string): boolean {
  const [wide, high, deep] = size(name);
  return placeFixture(m, name, [x, y, z], heading, { scale: [width / wide!, height / high!, depth / deep!], ...(colors && { colors }), ...(id && { id }) });
}

/** A kit fixture on the floor at (x, z), lifted by y. */
export const kitAt = (m: MeshSink, name: FixtureName, x: number, z: number, heading = UP, options: FixtureOptions = {}, y = 0): boolean =>
  placeFixture(m, name, floorAt(x, z, y), heading, options);

// A fixture with parts that move in use: the fixture, then its parts at rest and in use.
function used(m: MeshSink, name: FixtureName, at: Point3, heading: number, id: string, scale: Scale,
  rest: (figure: string) => void, use: (figure: string) => void): boolean {
  if (!placeFixture(m, name, at, heading, { scale, id })) return false;
  rest(`${id}/off`);
  use(`${id}/on`);
  return true;
}

/** A fridge `w` by `d` against the back wall: its door shut at rest and swung open in use. */
export function kitFridge(m: MeshSink, x: number, back: number, w: number, d: number, id = "kit/fridge", height?: number): boolean {
  const [fw = .6, fh = 1.86, fd = .66] = size("fridge"), scale: Scale = [w / fw, ((height ?? fh) * M) / fh, d / fd], at = floorAt(x, back + d / 2);
  const hinge = fixturePoint(at, UP, fixtureSheet("fridge").hinge ?? [0, 0, 0], scale);
  const door = (angle: number) => (figure: string) =>
    placeFixture(m, "fridge-door", hinge, UP, { scale, figure, swing: { hinge: [0, 0, 0], angle } });
  return used(m, "fridge", at, UP, id, scale, door(0), door(FRIDGE_OPEN));
}

export interface ModuleRun { x: number; back: number; length: number; depth: number; sink?: boolean; hob?: boolean; side: number; wall?: boolean }

/** Which 60 cm module of a run holds the cooker and which the sink: the hob at the `side` end, the sink apart from it. */
export function runModules(run: { length: number; sink?: boolean | undefined; hob?: boolean | undefined; side: number }): FixtureName[] {
  const n = Math.max(1, Math.round(run.length / .6)), names: FixtureName[] = Array.from({ length: n }, () => "base-60");
  const hob = run.side > 0 ? n - 1 : 0;
  if (run.hob) names[hob] = "cooker-60";
  if (run.sink) {
    const middle = Math.max(0, Math.min(n - 1, Math.round((n - 1) / 2 - run.side * .5)));
    const at = run.hob && middle === hob ? hob - Math.sign(run.side || 1) : middle;
    if (at >= 0 && at < n) names[at] = "sink-60";
  }
  return names;
}

/** A run of 60 cm kitchen modules along the back wall, the worktop at .9 m, with the hood over the cooker, wall
 * cabinets over the rest and a tiled splashback between. */
export function kitKitchenRun(m: MeshSink, run: ModuleRun): boolean {
  const names = runModules(run), unit = run.length / names.length, z = run.back + run.depth / 2;
  const scale: Scale = [unit / .6, M, run.depth / .62];
  const xs = names.map((_, i) => run.x - run.length / 2 + unit * (i + .5));
  let drawn = true;
  for (const [i, name] of names.entries()) {
    const at = floorAt(xs[i]!, z), id = `kit/${name === "cooker-60" ? "stove" : "sink"}/${i}`;
    if (name === "cooker-60") drawn = used(m, name, at, UP, id, scale, () => {},
      (figure) => placeFixture(m, "cooker-glow", at, UP, { scale, figure })) && drawn;
    else if (name === "sink-60") drawn = used(m, name, at, UP, id, scale, () => {},
      (figure) => placeFixture(m, "sink-water", at, UP, { scale, figure })) && drawn;
    else drawn = placeFixture(m, name, at, UP, { scale }) && drawn;
  }
  if (!drawn) return false;
  // The splashback: tiles on the plumbing wall from the worktop up, with their joints.
  const top = FLOOR + .9 * M, x0 = run.x - run.length / 2;
  m.box(run.x, top, run.back + .006, run.length, .58 * M, .012, "#e9e4d8");
  for (let y = .15 * M; y < .58 * M; y += .15 * M) m.box(run.x, top + y, run.back + .013, run.length, .006, .002, "#bdb6a6");
  for (let x = .15; x < run.length; x += .15) m.box(x0 + x, top, run.back + .013, .006, .58 * M, .002, "#bdb6a6");
  if (run.wall === false) return true;
  for (const [i, name] of names.entries()) {
    const hood = name === "cooker-60";
    placeFixture(m, hood ? "hood-60" : "wall-60", floorAt(xs[i]!, run.back + (hood ? .25 : .17)), UP, { scale: [scale[0], M, M] });
  }
  // A kettle by the hob and plates stacked by the sink.
  const cooker = names.indexOf("cooker-60"), sink = names.indexOf("sink-60");
  if (cooker >= 0 && names.length > 1) {
    const beside = cooker > 0 ? cooker - 1 : cooker + 1;
    if (names[beside] !== "sink-60") placeFixture(m, "kettle", floorAt(xs[beside]!, run.back + .22, .9 * M), UP, { scale: [M, M, M] });
  }
  if (sink >= 0 && names.length > 2) {
    const beside = sink > 0 && names[sink - 1] === "base-60" ? sink - 1 : sink + 1 < names.length && names[sink + 1] === "base-60" ? sink + 1 : -1;
    if (beside >= 0) placeFixture(m, "plates", floorAt(xs[beside]!, run.back + .2, .9 * M), UP, { scale: [M, M, M] });
  }
  return true;
}

/** A sofa of the kit's modules: an arm at each end and a seat module per sitter, its seats `top` high. */
export function kitSofa(m: MeshSink, x: number, z: number, width: number, top: number, heading: number,
  arm = Math.min(.13, width * .08)): boolean {
  const seat = fixtureSheet("sofa-seat"), sy = (top - FLOOR) / seat.contacts.seat![1]!;
  const [armWidth = .16, armHeight = .63] = size("sofa-arm");
  const lane = (width - 2 * arm) / 2, c = Math.cos(heading), s = Math.sin(heading);
  const along = (a: number): [number, number] => [x + a * s, z - a * c];
  let drawn = true;
  for (const side of [-1, 1]) {
    const [ax, az] = along(side * (width - arm) / 2), [sx, sz] = along(side * lane / 2);
    drawn = kitAt(m, "sofa-arm", ax, az, heading, { scale: [arm / armWidth, (top - FLOOR + .13) / armHeight, 1] }) && drawn;
    drawn = kitAt(m, "sofa-seat", sx, sz, heading, { scale: [lane / seat.size[0]!, sy, 1] }) && drawn;
  }
  return drawn;
}

/** Records the desk chair's contact even while its model is loading. */
export function kitDeskChair(m: MeshSink, x: number, z: number, toward: 1 | -1, scale: readonly [number, number, number], id?: string): boolean {
  return kitAt(m, "office-chair", x, z, toward * UP, { scale, ...(id && { id, figure: `${id}/off` }) });
}

/** A desk with its screen facing the chair and the office chair before it; `toward` 1 puts the chair toward -z. */
export function kitDesk(m: MeshSink, x: number, z: number, w: number, top: number, toward: 1 | -1, seatTop: number, chairId?: string,
  depth = .83, chairOffset = .73, chairScale: readonly [number, number, number] = [1, (seatTop - FLOOR) / .5, 1], monitorScale = 1): boolean {
  const heading = toward > 0 ? DOWN : UP, [dw = 1.6, dh = .75, dd = .8] = size("desk");
  if (!kitAt(m, "desk", x, z, heading, { scale: [w / dw, (top - FLOOR) / dh, depth / dd] })) return false;
  kitAt(m, "monitor", x, z + toward * .12 * monitorScale, heading, { scale: [monitorScale, monitorScale, monitorScale] }, top - FLOOR);
  kitDeskChair(m, x, z - toward * chairOffset, toward, chairScale, chairId);
  return true;
}

/** A bed whose mattress tops out at `mattress`, `frame` wide and `length` long, its quilt in `quilt`. */
export const kitBed = (m: MeshSink, x: number, z: number, frame: number, length: number, mattress: number, quilt: string, sleeper?: string): boolean => {
  const [bw = 1.68, , bd = 2.12] = size("bed");
  return kitAt(m, "bed", x, z, UP, { scale: [frame / bw, (mattress - FLOOR) / .52, length / bd], colors: { duvet: quilt }, ...(sleeper && { bedding: sleeper }) });
};

/** A chair at a table, its seat at `top`. */
export const kitChair = (m: MeshSink, name: "dining-chair" | "cafe-chair" | "office-chair", x: number, z: number, heading: number,
  top: number, colors?: Readonly<Record<string, string>>): boolean => {
  const seat = fixtureSheet(name).contacts.seat?.[1] ?? .5;
  return kitAt(m, name, x, z, heading, { scale: [1, (top - FLOOR) / seat, 1], ...(colors && { colors }) });
};

/** A table `w` by `d` whose top is at `top`. */
export const kitTable = (m: MeshSink, name: "dining-table" | "cafe-table" | "coffee-table", x: number, z: number, w: number, d: number,
  top: number, wood?: string): boolean => {
  const [tw = 1, th = .75, td = 1] = size(name);
  return kitAt(m, name, x, z, UP, { scale: [w / tw, (top - FLOOR) / th, d / td], ...(wood && { colors: { wood, top: wood } }) });
};

export interface WetRoom { x: number; w: number; back: number; front: number; doorX: number; bidet?: boolean }

/** A bathroom on its plumbing wall (the back): the bath, or a shower in a narrow room, at the end away from the door,
 * the basin under its mirror beside it and the toilet at the other end (on the side wall when the back is full), wall
 * tiles behind them and a towel rail on the bath's side wall. Answers where someone stands to wash, or undefined. */
export function kitBathroom(m: MeshSink, room: WetRoom): Point3 | undefined {
  const { x, w, back, front } = room, s = room.doorX >= x ? -1 : 1, deep = front - back;
  const edge = (side: number, inset: number): number => x + side * (w / 2 - inset);
  const tub = w >= 3, wash = tub ? "bathtub" : "shower", [ww = 1.7, , wd = .75] = size(wash);
  const washX = edge(s, ww / 2 + .02), washZ = back + wd / 2;
  const at = floorAt(washX, washZ);
  if (wash === "bathtub") {
    if (!used(m, wash, at, UP, "kit/bath", [1, M, 1], () => {}, (figure) => placeFixture(m, "bath-water", at, UP, { scale: [1, M, 1], figure }))) return;
  } else if (!kitAt(m, wash, washX, washZ, UP, { id: "kit/shower", scale: [1, M, 1] })) return;
  const basinX = washX - s * (ww / 2 + .42), basin = floorAt(basinX, back + .24);
  used(m, "basin", basin, UP, "kit/basin", [1, M, 1], () => {}, (figure) => placeFixture(m, "basin-water", basin, UP, { scale: [1, M, 1], figure }));
  const free = Math.abs(edge(-s, 0) - basinX) - .31;
  if (free >= .62) {
    const toiletX = edge(-s, Math.min(.42, free - .2));
    kitAt(m, "toilet", toiletX, back + .35, UP, { id: "kit/toilet", scale: [1, M, 1] });
    if (room.bidet && free >= 1.2) kitAt(m, "bidet", toiletX + s * .55, back + .28, UP, { id: "kit/bidet", scale: [1, M, 1] });
  } else if (deep >= 2.2) kitAt(m, "toilet", edge(-s, .35), back + 1.1, s > 0 ? Math.PI : 0, { id: "kit/toilet", scale: [1, M, 1] });
  // Tiles to shoulder height on the plumbing wall and the bath's side wall, with their joints.
  m.box(x, FLOOR, back + .006, w, 1.5 * M, .012, "#dfe6e0");
  for (let y = .2 * M; y < 1.5 * M; y += .2 * M) m.box(x, FLOOR + y, back + .013, w, .006, .002, "#b9c4bd");
  m.box(edge(s, .006), FLOOR, back + deep / 2, .012, 1.5 * M, deep, "#dfe6e0");
  if (deep - wd >= 1.1) kitAt(m, "towel-rail", edge(s, .06), Math.min(front - .45, back + wd + .5), s > 0 ? Math.PI : 0, { scale: [1, M, 1] });
  return floorAt(basinX, back + .24 + .62, -FLOOR);
}

const WORK: Readonly<Record<string, KitchenWork>> = { "cooker-60": "stove", fridge: "fridge", "sink-60": "sink" };
const ON_TOP = new Set(["kettle", "plates", "table-lamp", "monitor", "hood-60", "wall-60", "base-60", "sink-60", "cooker-60", "fridge"]);

/** Furnishes through `draw` and answers where a cook stands at the stove and at the fridge it set down, whether or not
 * its models are drawn: what it placed is read from its records, so a floor laid out only for its people has them. A
 * kitchen has one stove spot: the kit's cooker takes the place of the one its furniture set before the hob, and keeps
 * its rest tag for the cook's pose; without a cooker that one is where the cook works. */
export function kitchenWork(m: MeshSink, draw: (sink: MeshSink) => HomePlace[]): HomePlace[] {
  const placed: PlacedFixture[] = [];
  const places = draw({ ...m, fixture: (fixture) => { placed.push(fixture); m.fixture?.(fixture); } });
  const work: HomePlace[] = [], at = (f: PlacedFixture): Point3 => [f.at[0] ?? 0, f.at[1] ?? 0, f.at[2] ?? 0];
  // What stands on the floor in a cook's way: chairs and tables, not the run the cook works at.
  const standing = placed.filter((f) => !ON_TOP.has(f.name) && !fixtureSheet(f.name as FixtureName).decor)
    .map((f) => fixtureFootprint(f.name as FixtureName, at(f), f.heading, f.scale));
  const clear = ([x, , z]: Point3): boolean => standing.every(([l, r, n, far]) => x <= l || x >= r || z <= n || z >= far);
  for (const f of placed) {
    const use = WORK[f.name], sheet = use && fixtureSheet(f.name as FixtureName), spot = sheet && sheet.contacts.use;
    if (!use || !sheet || !spot || work.some((p) => p.use === use)) continue;
    // The cook stands at the spot, or closer in where a chair is pulled up behind it.
    const reach = (t: number): Point3 => fixturePoint(at(f), f.heading, [spot[0] ?? 0, 0, (spot[2] ?? 0) * t], f.scale);
    const t = [1, .8, .65].find((k) => clear(reach(k)));
    if (t === undefined) continue;
    const [x, , z] = reach(t), out = (spot[2] ?? 0) * t;
    const rest = use === "stove" ? stoveRest(sheet, out, f.scale) : use === "sink" ? { ...stoveRest(sheet, out, f.scale), kind: "stand" as const, act: "wash" as const } : undefined;
    work.push({ ...homeStand(x, z, f.heading + Math.PI, true, rest), use });
  }
  const cooker = work.some((p) => p.use === "stove");
  const kept = places.flatMap((p): HomePlace[] => p.rest?.kind !== "stove" ? [p] : cooker ? [] : [{ ...p, use: "stove" }]);
  return [...kept, ...work];
}

// The cook's pose at a cooker (or a sink) standing `out` from its middle: the worktop over the floor and the front's distance.
function stoveRest(sheet: FixtureSheet, out: number, scale: readonly number[]): RestTag {
  const top = (sheet.contacts.stove?.[1] ?? .92) * (scale[1] ?? 1), front = (out - (sheet.size[2] ?? 0) / 2) * (scale[2] ?? 1);
  return { kind: "stove", top, front };
}
