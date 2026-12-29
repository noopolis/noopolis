// The cars of a train set as meshes: the shell (train-car-body.ts), its windows, doors and stripes, the bogies on the
// rails and the pantographs on the roof. Each set draws at most five meshes (leading and trailing cab, a car between
// with or without a raised or lowered pantograph), built on first use and shared by every train of the set.
import {
  bindFleetPart, cityMesh, illuminated, type CityMesh, type Material, type MeshSink, finishTintedMesh, tyres, wheel,
} from "../../../shared/three/index.ts";
import type { TrainModel } from "@noopolis/model";
import { body, END_GAP, nose } from "./train-car-body.ts";
import { CONTACT_WIRE, TRAIN_SETS, type TrainSet } from "./train-sets.ts";

// A cab leads with its headlamps lit or trails with its red tail lamps; any other car runs between them.
export type CarRole = "lead" | "tail" | "middle";
export type Pantograph = "up" | "down" | undefined;

// Half the standard gauge between the wheel treads, in metres.
const HALF_GAUGE = 1.435 / 2;
const BOGIE = "#2b2f31", DOORWAY = "#161a1d", INSULATOR = "#cfc8b8", PANTOGRAPH = "#4a4f52";

// A bar between two points in the car's vertical plane, `depth` deep about z.
function bar(m: MeshSink, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number], z: number, thick: number, color: Material): void {
  const dx = x1 - x0, dy = y1 - y0, length = Math.hypot(dx, dy) || 1, nx = -dy / length * thick / 2, ny = dx / length * thick / 2;
  const corners: [number, number][] = [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]];
  for (let i = 0; i < 4; i++) {
    const [a, b] = [corners[i]!, corners[(i + 1) % 4]!];
    m.face([[a[0], a[1], z - thick / 2], [b[0], b[1], z - thick / 2], [b[0], b[1], z + thick / 2], [a[0], a[1], z + thick / 2]], color, .8);
  }
}

// The spans of [x0, x1] left after cutting out the given gaps.
function spans(x0: number, x1: number, gaps: readonly (readonly [number, number])[]): [number, number][] {
  let free: [number, number][] = [[x0, x1]];
  for (const [g0, g1] of gaps) free = free.flatMap(([a, b]): [number, number][] =>
    g1 <= a || g0 >= b ? [[a, b]] : [...(g0 > a ? [[a, g0] as [number, number]] : []), ...(g1 < b ? [[g1, b] as [number, number]] : [])]);
  return free.filter(([a, b]) => b - a > .5);
}

/** Where a car's doors stand along it: one near each end, with a third between them, or one at its rear. */
export function doorPositions(set: TrainSet, length: number): number[] {
  if (set.centreDoors) return [0];
  const at = length / 2 - set.doorInset;
  return set.doors >= 3 ? [-at, 0, at] : set.doors === 2 ? [-at, at] : [-at];
}

// Both sides of the straight body between x0 and x1: stripe, doors, and the window rows with their pillars.
function sides(m: MeshSink, set: TrainSet, length: number, x0: number, x1: number, shut: boolean): void {
  const { livery } = set, half = set.width / 2;
  const doors = doorPositions(set, length).filter((x) => x - set.doorWidth / 2 > x0 + .2 && x + set.doorWidth / 2 < x1 - .2);
  const around = doors.map((x): [number, number] => [x - set.doorWidth / 2 - .35, x + set.doorWidth / 2 + .35]);
  const glass = illuminated(livery.glass);
  // A double-deck car has its two rows between the doors and one row over each bogie, outside them.
  const inner = set.endRow && doors.length > 1 ? [Math.min(...doors), Math.max(...doors)] : null;
  const runs: { row: readonly [number, number]; from: number; to: number }[] = inner
    ? [...set.rows.map((row) => ({ row, from: inner[0]!, to: inner[1]! })),
      { row: set.endRow!, from: x0 + .5, to: inner[0]! }, { row: set.endRow!, from: inner[1]!, to: x1 - .5 }]
    : set.rows.map((row) => ({ row, from: x0 + .6, to: x1 - .6 }));
  const [below, above] = livery.pad ?? [.14, .16];
  // The band of a row: its own colour, or the first one round the single row over a double-deck car's bogies.
  const bandOf = (row: readonly [number, number]): string | undefined =>
    typeof livery.band === "string" ? livery.band : livery.band?.[Math.max(0, set.rows.indexOf(row))];
  for (const side of [-1, 1]) {
    const z = (offset: number): number => side * (half + offset);
    if (livery.stripe) m.box((x0 + x1) / 2, livery.stripe.y, z(.008), x1 - x0 - .05, livery.stripe.h, .012, livery.stripe.color);
    for (const { row, from, to } of runs)
      for (const [a, b] of spans(from, to, around)) {
        const [bottom, top] = row, band = bandOf(row);
        if (band) m.box((a + b) / 2, bottom - below, z(.006), b - a + .2, top - bottom + below + above, .012, band);
        m.box((a + b) / 2, bottom, z(.012), b - a, top - bottom, .012, glass);
        const count = Math.max(1, Math.round((b - a) / set.pitch));
        for (let k = 1; k < count; k++)
          m.box(a + (b - a) * k / count, bottom - .01, z(.018), set.pillar, top - bottom + .02, .012, band ?? livery.body);
      }
    for (const x of doors) {
      if (set.leaves && !shut) { m.box(x, set.floor, z(.004), set.doorWidth, set.doorHeight, .012, DOORWAY); continue; }
      if (set.leaves) {
        // Shut, the leaves are part of the car: one mesh where an open door draws three.
        const w = set.doorWidth / 2;
        for (const leaf of [-1, 1]) {
          m.box(x + leaf * w / 2, set.floor, z(.02), w - .02, set.doorHeight, .04, set.livery.door);
          m.box(x + leaf * w / 2, set.floor + .95, z(.042), w * .7, set.doorHeight - 1.15, .01, glass);
        }
        continue;
      }
      m.box(x, set.floor, z(.016), set.doorWidth, set.doorHeight, .014, livery.door);
      m.box(x, set.floor + .95, z(.024), set.doorWidth * .72, set.doorHeight - 1.15, .01, glass);
      m.box(x, set.floor + .1, z(.026), .03, set.doorHeight - .2, .01, livery.skirt);
    }
  }
}

// A two-axle bogie centred at x, its wheels on the rails.
function bogie(m: MeshSink, set: TrainSet, x: number): void {
  const r = set.wheel, half = set.wheelbase / 2;
  for (const side of [-1, 1]) {
    for (const axle of [-half, half]) wheel(m, x + axle, r, side * HALF_GAUGE, r, .13);
    m.box(x, r - .12, side * (HALF_GAUGE + .3), set.wheelbase + .9, .34, .16, BOGIE);
  }
  m.box(x, r + .02, 0, .6, .24, 2 * HALF_GAUGE + .3, BOGIE);
  for (const axle of [-half, half]) m.box(x + axle, r - .05, 0, .14, .1, 2 * HALF_GAUGE, tyres);
}

// A single-arm pantograph over x: raised, its head pressed to the contact wire, or folded on the roof. A double-deck
// car fills the gauge, so its pantograph sits in a well let into the roof.
function pantograph(m: MeshSink, set: TrainSet, x: number, up: boolean): void {
  const roof = set.height - (set.endRow ? .52 : 0);
  if (set.endRow) m.box(x, roof - .02, 0, 3.4, .04, set.width * .5, "#5d6366");
  for (const [dx, dz] of [[-.6, -.4], [-.6, .4], [.6, -.4], [.6, .4]] as const) m.box(x + dx, roof - .02, dz, .12, .22, .12, INSULATOR);
  m.box(x, roof + .2, 0, 1.5, .08, .9, PANTOGRAPH);
  const head = up ? (set.contact ?? CONTACT_WIRE) - .06 : roof + .44, knee: [number, number] = up ? [x - 1.25, roof + (CONTACT_WIRE - roof) * .55] : [x - 1.0, roof + .36];
  for (const z of [-.22, .22]) {
    bar(m, [x + .6, roof + .3], knee, z, .14, PANTOGRAPH);
    bar(m, knee, [x + (up ? .1 : .7), head], z * .4, .1, PANTOGRAPH);
  }
  m.box(x + (up ? .1 : .7), head - .04, 0, .3, .1, 1.75, "#30353a");
}

function build(set: TrainSet, role: CarRole, raised: Pantograph, shut: boolean): CityMesh {
  const m = cityMesh(), cab = role !== "middle", length = cab ? set.cab : set.middle, half = length / 2;
  const x0 = -half + END_GAP, x1 = cab ? half - set.nose - .04 : half - END_GAP;
  body(m, set, x0, x1, true, !cab);
  if (cab) nose(m, set, x1, half - .04, role === "lead");
  sides(m, set, length, x0, x1, shut);
  // The gangways to the next car.
  for (const end of cab ? [-1] : [-1, 1]) m.box(end * (half - END_GAP / 2), set.floor, 0, END_GAP + .04, 2.15, 1.35, "#25282a");
  const pivots = set.articulated
    ? [...(cab ? [half - set.pivot] : [half]), ...(role === "tail" ? [-half] : [])]
    : [half - set.pivot, -(half - set.pivot)];
  for (const x of pivots) bogie(m, set, x);
  const between = half - set.pivot - set.wheelbase / 2 - .9;
  if (set.endRow) m.box(0, .32, 0, 2 * between - 1, set.underside - .3, set.width - .26, set.livery.foot ?? set.livery.body);
  else if (between > 2) m.box(0, set.underside - .32, 0, 2 * between - 1.5, .34, set.width - .8, set.livery.skirt);
  // Roof equipment, where the roof sits under the loading gauge.
  if (!set.endRow) for (const x of [-(half - set.pivot - 1.2), half - set.pivot - (cab ? set.nose : 1.2)])
    m.box(x, set.height - .04, 0, 2.4, .16, set.width * .42, set.livery.roof);
  if (raised) pantograph(m, set, set.articulated ? 0 : half - set.pivot - 1.4, raised === "up");
  const radius = m.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(...p))), 0);
  return finishTintedMesh(m, radius);
}

const meshes = new Map<string, CityMesh>();

/** One leaf of a set's double doors, centred on its own middle at the foot, its outer face toward +z. */
export function doorLeafMesh(set: TrainSet): CityMesh {
  const key = set.model + "/leaf";
  let mesh = meshes.get(key);
  if (!mesh) {
    const m = cityMesh(), w = set.doorWidth / 2, h = set.doorHeight;
    m.box(0, 0, 0, w - .02, h, .04, set.livery.door);
    m.box(0, .95, .022, w * .7, h - 1.15, .01, illuminated(set.livery.glass));
    m.box(0, 0, .022, w - .02, .08, .012, "#2a2f33");
    meshes.set(key, mesh = bindFleetPart(finishTintedMesh(m, Math.hypot(w, h)), { name: set.model, section: "door", unit: 1 }));
  }
  return mesh;
}

/** The mesh of one kind of car in a set, built once and shared; `shut` draws a set with sliding leaves with them closed. */
export function setCarMesh(set: TrainSet, role: CarRole, raised?: Pantograph, shut = false): CityMesh {
  const key = set.model + "/" + role + "/" + (raised ?? "") + (set.leaves ? shut ? "/shut" : "/open" : "");
  let mesh = meshes.get(key);
  if (!mesh) {
    const length = role === "middle" ? set.middle : set.cab;
    const doors = set.leaves && !shut ? [] : doorPositions(set, length).filter(along =>
      along + set.doorWidth / 2 <= length / 2 - (role === "middle" ? .085 : set.nose));
    mesh = bindFleetPart(build(set, role, raised, shut), { name: role === "middle" ? set.middles ?? set.model : set.model, unit: 1, doors,
      section: role === "middle" ? "middle" : "cab", pantograph: raised, tail: role === "tail" });
    meshes.set(key, mesh);
  }
  return mesh;
}

/** The mesh of one kind of car in a skin's train set. */
export const trainCarMesh = (model: TrainModel, role: CarRole, raised?: Pantograph): CityMesh => setCarMesh(TRAIN_SETS[model], role, raised);

/** The car at `index` of a set, counted from its leading cab: its role and pantograph. */
export function carKind(set: TrainSet, index: number): { role: CarRole; raised: Pantograph } {
  // Each coupled unit has its own cabs and pantographs, counted from its own leading cab.
  const inUnit = index % set.cars, role: CarRole = inUnit === 0 ? "lead" : inUnit === set.cars - 1 ? "tail" : "middle";
  const at = set.pantographs.indexOf(inUnit);
  return { role, raised: at < 0 ? undefined : at === 0 ? "up" : "down" };
}

/** The two points of a car that ride the track, in its own frame: its bogie pivots, or the joints it shares. */
export function carPivots(set: TrainSet, role: CarRole, length: number): [number, number] {
  const half = length / 2;
  if (!set.articulated) return [half - set.pivot, -(half - set.pivot)];
  return role === "middle" ? [half, -half] : [half - set.pivot, -half];
}
