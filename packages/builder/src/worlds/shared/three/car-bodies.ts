// Car bodies with the shapes that make a car read as one: wheels showing through arched cut-outs, a hood falling to a
// rounded nose, a glass cabin narrower at the roof than at the waist, bumpers, grille, mirrors and a dark underside.
// The body is cut into upright slices along its length, each a convex prism, so every face stays convex for the
// mesh's fan fill. Local +X is the direction of travel, +Y up, in model units; the footprint is the simulation's.
import type { Material, MeshSink } from "./city-mesh.ts";
import { glass, wheel } from "./vehicle-parts.ts";
import { metres, VEHICLE_SIZES, type VehicleSize } from "../layout/index.ts";

type Line = readonly (readonly [x: number, y: number])[];

export interface CarShape {
  /** Half the length and half the width of the body. */
  half: number; side: number;
  /** The waist (bottom of the side windows) and the body's top line from the nose back to the tail, x falling. */
  waist: number; top: Line;
  /** The cabin's roof line from the windscreen's foot back to the rear window's foot, x falling. */
  cabin: Line;
  /** The two axles' x, the wheels' radius and the ground clearance. */
  axles: readonly [front: number, rear: number]; radius: number; clearance: number;
}

const trim = "#2f3438", grille = "#22272b", under = "#1d2124";

// The y of a falling-x polyline at x, flat beyond its ends.
function along(line: Line, x: number): number {
  const first = line[0]!, last = line[line.length - 1]!;
  if (x >= first[0]) return first[1];
  if (x <= last[0]) return last[1];
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1]!, [x1, y1] = line[i]!;
    if (x <= x0 && x >= x1) return x0 === x1 ? Math.max(y0, y1) : y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return last[1];
}

// A slice from x0 to x1 (x0 > x1) whose bottom and top run straight between their heights at the two ends, its bottom
// half-width `low` and its top half-width `high`: four sides, a top and the two upright ends.
function slice(m: MeshSink, x0: number, x1: number, b0: number, b1: number, t0: number, t1: number, low: number, high: number,
  paint: Material, sides: Material = paint, top: Material = paint): void {
  for (const z of [-1, 1]) {
    m.face([[x0, b0, z * low], [x1, b1, z * low], [x1, t1, z * high], [x0, t0, z * high]], sides, z > 0 ? .94 : .8);
  }
  m.face([[x0, t0, -high], [x1, t1, -high], [x1, t1, high], [x0, t0, high]], top);
  m.face([[x0, b0, -low], [x1, b1, -low], [x1, b1, low], [x0, b0, low]], under, .6);
}

// The bottom line of the body: the clearance, rising over each wheel in an arch a little larger than the wheel.
function bottomAt(shape: CarShape, x: number): number {
  const arch = shape.radius + .035;
  let y = shape.clearance;
  for (const axle of shape.axles) {
    const dx = Math.abs(x - axle);
    if (dx < arch) y = Math.max(y, shape.radius + Math.sqrt(arch * arch - dx * dx) * .92);
  }
  return y;
}

/** Draws a car body of `shape` in `paint` (the instance's colour when it is the enamel), and its four wheels. */
export function carBody(m: MeshSink, shape: CarShape, paint: Material): void {
  const { half, side, waist, top, cabin, axles, radius, clearance } = shape;
  // Cut where the lines bend and finely over the arches, so each slice's bottom and top are straight.
  const cuts = new Set<number>([half, -half, ...top.map(([x]) => x)]);
  for (const axle of axles) for (let k = -6; k <= 6; k++) cuts.add(axle + k * (radius + .035) / 6);
  const xs = [...cuts].filter((x) => x <= half && x >= -half).sort((a, b) => b - a);
  for (let i = 1; i < xs.length; i++) {
    const x0 = xs[i - 1]!, x1 = xs[i]!;
    if (x0 - x1 < 1e-4) continue;
    // The nose and tail round off in plan as well.
    const end = Math.max(0, Math.max(x0, -x1) - (half - .12)) / .12, width = side * (1 - .07 * end);
    const t0 = along(top, x0), t1 = along(top, x1);
    slice(m, x0, x1, Math.min(bottomAt(shape, x0), t0 - .03), Math.min(bottomAt(shape, x1), t1 - .03), t0, t1, width, width, paint);
  }
  // The cabin, its glass leaning in towards the roof, with a body-coloured pillar between the doors.
  const front = cabin[0]![0], back = cabin[cabin.length - 1]![0], pillar = (front + back) / 2 + .04;
  const cabinCuts = [...new Set([...cabin.map(([x]) => x), pillar + .035, pillar - .035])].sort((a, b) => b - a);
  for (let i = 1; i < cabinCuts.length; i++) {
    const x0 = cabinCuts[i - 1]!, x1 = cabinCuts[i]!, y0 = along(cabin, x0), y1 = along(cabin, x1);
    const roofed = Math.min(y0, y1) > waist + .2, post = x0 <= pillar + .036 && x1 >= pillar - .036;
    slice(m, x0, x1, waist, waist, y0, y1, side * .92, side * .8, roofed || post ? paint : glass, post ? paint : glass,
      roofed ? paint : glass);
  }
  // Bumpers, grille, mirrors, door seams and the wheels, standing just proud of the body's sides.
  for (const end of [-1, 1]) m.box(end * (half - .03), clearance + .02, 0, .1, .12, side * 1.9, trim);
  m.box(half - .005, along(top, half) - .11, 0, .02, .07, side * .9, grille);
  for (const z of [-1, 1]) {
    m.box(front - .05, waist + .02, z * (side + .03), .08, .05, .07, paint);
    m.box(pillar, clearance + .1, z * (side + .002), .012, waist - clearance - .14, .006, trim);
    for (const axle of axles) wheel(m, axle, radius, z * (side - .045), radius, .13);
  }
}

/** Head lamps at the nose, as a pair of wide lenses. */
export function headLamps(m: MeshSink, shape: CarShape, lamp: Material): void {
  const y = along(shape.top, shape.half) - .1;
  for (const z of [-1, 1]) m.box(shape.half - .01, y, z * shape.side * .66, .04, .065, shape.side * .4, lamp);
}

/** The body's top line height at x, for lamps and signs placed on it. */
export const topAt = (shape: CarShape, x: number): number => along(shape.top, x);

/** The cabin's roof line height at x. */
export const cabinTop = (shape: CarShape, x: number): number => along(shape.cabin, x);

// The body shapes of the car forms a city's traffic dresses: a saloon with its boot, a hatchback, a short hatchback
// and a tall, boxy kei car. Each is drawn in its own proportions and then fitted to its real size (vehicle-sizes.ts):
// length and width stretch the plan, height the profile, and the wheels take a real 0.31 m radius (0.27 m on a kei).
export const drawnCarShapes: Readonly<Record<CarForm, CarShape>> = {
  sedan: { half: 1.19, side: .52, waist: .5, radius: .2, clearance: .12, axles: [.73, -.72],
    top: [[1.19, .36], [1.12, .42], [.96, .46], [.42, .52], [-.62, .52], [-.86, .54], [-1.15, .52], [-1.19, .44]],
    cabin: [[.42, .52], [.06, .86], [-.42, .88], [-.86, .54]] },
  hatchback: { half: 1.11, side: .51, waist: .5, radius: .2, clearance: .12, axles: [.68, -.66],
    top: [[1.11, .36], [1.04, .43], [.88, .47], [.38, .52], [-1.0, .52], [-1.1, .5], [-1.11, .3]],
    cabin: [[.38, .52], [.03, .87], [-.78, .86], [-1.02, .52]] },
  "compact-hatchback": { half: 1.06, side: .5, waist: .5, radius: .19, clearance: .12, axles: [.64, -.63],
    top: [[1.06, .36], [.98, .44], [.84, .48], [.36, .53], [-.96, .53], [-1.05, .5], [-1.06, .3]],
    cabin: [[.36, .53], [.04, .88], [-.74, .87], [-.98, .53]] },
  kei: { half: 1.03, side: .48, waist: .52, radius: .18, clearance: .12, axles: [.66, -.64],
    top: [[1.03, .38], [.98, .46], [.82, .5], [.62, .54], [-1.0, .54], [-1.03, .5]],
    cabin: [[.62, .54], [.4, .96], [-.98, .96], [-1.0, .54]] },
};

type CarForm = "sedan" | "hatchback" | "compact-hatchback" | "kei";

/** A drawn shape stretched to a real length, width and height (metres), its wheels a real radius. */
export function fitCarShape(shape: CarShape, size: VehicleSize, wheelM = .31): CarShape {
  const height = Math.max(...shape.cabin.map(([, y]) => y));
  const kx = metres(size.length) / (2 * shape.half), ky = metres(size.height) / height, kz = metres(size.width) / (2 * shape.side);
  const line = (points: Line): Line => points.map(([x, y]) => [x * kx, y * ky] as const);
  return { half: shape.half * kx, side: shape.side * kz, waist: shape.waist * ky, radius: metres(wheelM), clearance: shape.clearance * ky,
    axles: [shape.axles[0] * kx, shape.axles[1] * kx], top: line(shape.top), cabin: line(shape.cabin) };
}

export const carShapes: Readonly<Record<CarForm, CarShape>> = {
  sedan: fitCarShape(drawnCarShapes.sedan, VEHICLE_SIZES.sedan),
  hatchback: fitCarShape(drawnCarShapes.hatchback, VEHICLE_SIZES.hatchback),
  "compact-hatchback": fitCarShape(drawnCarShapes["compact-hatchback"], VEHICLE_SIZES["compact-hatchback"]),
  kei: fitCarShape(drawnCarShapes.kei, VEHICLE_SIZES.kei, .27),
};

/** The point at the top centre of the cabin, where a taxi carries its sign. */
export function roofPoint(shape: CarShape): readonly [x: number, y: number] {
  const [front] = shape.cabin[1]!, [back] = shape.cabin[shape.cabin.length - 2]!;
  return [(front + back) / 2, Math.max(...shape.cabin.map(([, y]) => y))];
}
