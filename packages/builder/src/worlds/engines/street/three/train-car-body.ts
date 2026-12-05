// A train car's shell: its cross-section swept along the car, and at a driving end swept on into the nose, a blunt
// raked cab (NS) or a long pointed one (ICE, Eurostar). Local +X is the direction of travel, +Y up from the rail
// heads, metres throughout.
import { illuminated, type Material, type MeshSink } from "../../../shared/three/city-mesh.ts";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import type { TrainSet } from "./train-sets.ts";

// The gap left at each coupled end, so neighbouring bodies do not touch.
export const END_GAP = .18;

// A cross-section's right half from the body's foot to the roof's middle, as [z, y]. Segment i joins points i and i+1:
// 0 the foot bevel, 1 the lower side, 2 the upper side, 3 the shoulder, 4 the roof's edge, 5 its middle.
export function section(set: TrainSet): [number, number][] {
  const half = set.width / 2, y0 = set.underside, top = set.height;
  const screen = set.form === "blunt" ? y0 + (top - y0) * .4 : set.rows[0]![0] - .1;
  const eave = top - (set.rows.length > 1 ? .5 : .62);
  return [[half - .14, y0], [half, y0 + .26], [half, screen], [half, eave], [half * .8, top - .13], [half * .42, top], [0, top]];
}

// The light a face takes from its facing, as the boxes of a city mesh are shaded.
function shade([a, b, c]: readonly Point[]): number {
  const u = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!], v = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
  const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  const length = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
  const [nx, ny, nz] = n.map((x) => x / length) as [number, number, number];
  return Math.min(1, Math.max(.6, .79 + .11 * nx + .085 * nz + .21 * Math.abs(ny)));
}

function quad(m: MeshSink, points: Point[], color: Material): void {
  m.face(points, color, shade(points));
}

// One station of a sweep: where along the car, and the section's width and height there (scale of the half-width,
// and of the height over the underside), with the section's top raked back by `rake` metres at the roof.
interface Station { x: number; width: number; height: number; rake: number }

// The full ring of a section at a station, right side up and over, then down the left.
function ring(half: readonly [number, number][], set: TrainSet, s: Station): Point[] {
  const y0 = set.underside, span = set.height - y0;
  const point = ([z, y]: readonly [number, number], side: number): Point => {
    const up = (y - y0) / span;
    return [s.x - s.rake * up ** 1.5, y0 + (y - y0) * s.height, side * z * s.width];
  };
  return [...half.map((p) => point(p, 1)), ...half.slice(0, -1).reverse().map((p) => point(p, -1))];
}

// Colours of a ring's segments: the six of the right half, mirrored for the left.
type Paints = readonly Material[];
const mirrored = (right: Paints): Paints => [...right, ...right.slice().reverse()];

// Sweep the section between stations, painting each segment of each span.
function sweep(m: MeshSink, set: TrainSet, stations: readonly Station[], paint: (span: number) => Paints): void {
  const half = section(set);
  const rings = stations.map((s) => ring(half, set, s));
  for (let k = 0; k + 1 < rings.length; k++) {
    const a = rings[k]!, b = rings[k + 1]!, colors = mirrored(paint(k));
    for (let i = 0; i + 1 < a.length; i++) quad(m, [a[i]!, b[i]!, b[i + 1]!, a[i + 1]!], colors[i]!);
    // The underside.
    quad(m, [a[a.length - 1]!, b[b.length - 1]!, b[0]!, a[0]!], set.livery.skirt);
  }
}

// The flat end of a body: the section's outline closed over.
function endCap(m: MeshSink, set: TrainSet, s: Station, color: Material): void {
  m.face(ring(section(set), set, s), color, .8);
}

const bodyPaints = (set: TrainSet): Paints => {
  const { body, roof, foot } = set.livery;
  return [foot ?? body, body, body, roof, roof, roof];
};

/** The straight body between x0 and x1, its coupled ends capped. */
export function body(m: MeshSink, set: TrainSet, x0: number, x1: number, capRear: boolean, capFront: boolean): void {
  const at = (x: number): Station => ({ x, width: 1, height: 1, rake: 0 });
  sweep(m, set, [at(x0), at(x1)], () => bodyPaints(set));
  if (capRear) endCap(m, set, at(x0), set.livery.body);
  if (capFront) endCap(m, set, at(x1), set.livery.body);
}

/** The nose from its root at x0 to the tip at x1, with its front face, windscreen and headlamps. */
export function nose(m: MeshSink, set: TrainSet, x0: number, x1: number, lit: boolean): void {
  const { livery } = set, length = x1 - x0, glass = livery.mask;
  const lamp: Material = lit ? illuminated("#fff3d0") : "#d9d6cc";
  if (set.form === "blunt") {
    // A short raked cab: it narrows a little and the windscreen leans back over the front.
    const steps = [0, .45, .8, 1];
    const stations = steps.map((t): Station => ({ x: x0 + length * t, width: 1 - .09 * t * t, height: 1 - .05 * t * t, rake: 1.25 * t ** 1.4 }));
    // The ICNG's blue window band rises into the black cab; the others keep their colour round the corner.
    sweep(m, set, stations, (k) => [livery.foot ?? livery.nose, livery.nose, livery.band && k > 0 ? glass : livery.nose,
      livery.roof, livery.roof, livery.roof]);
    const tip = ring(section(set), set, stations.at(-1)!), n = tip.length;
    // The front: the nose colour below the windscreen, the windscreen and its mask above it.
    m.face([tip[0]!, tip[1]!, tip[2]!, tip[n - 3]!, tip[n - 2]!, tip[n - 1]!], livery.nose, .9);
    m.face([tip[2]!, tip[3]!, tip[n - 4]!, tip[n - 3]!], glass, .9);
    m.face([tip[3]!, tip[4]!, tip[5]!, tip[6]!, tip[n - 6]!, tip[n - 5]!, tip[n - 4]!], livery.brow ?? livery.nose, .95);
    const y = set.underside + .5, front = x1 + .01;
    for (const side of [-1, 1]) {
      m.box(front, y, side * (set.width / 2 - .42), .06, .2, .34, lamp);
      if (!lit) m.box(front, y + .26, side * (set.width / 2 - .42), .06, .12, .2, "#b3122a");
    }
    // Couplers and buffers under the front.
    m.box(front + .15, set.underside - .05, 0, .5, .32, .4, livery.skirt);
    return;
  }
  // A long pointed nose: the roof sweeps down to a low tip and the sides draw in.
  const steps = [0, .18, .36, .54, .7, .84, .94, 1];
  const stations = steps.map((t): Station => ({ x: x0 + length * t, width: 1 - .66 * t ** 2.2, height: 1 - .8 * t ** 1.6, rake: 0 }));
  sweep(m, set, stations, (k) => {
    const t = steps[k]!, screen = t >= .3 && t < .66, tip = t >= .84 ? livery.tip : undefined;
    const top = screen ? glass : tip ?? livery.roof, side = tip ?? livery.nose;
    return [livery.skirt, side, screen ? glass : side, screen ? glass : top, top, top];
  });
  endCap(m, set, stations.at(-1)!, livery.tip ?? livery.nose);
  const at = stations[6]!, y = set.underside + (set.height - set.underside) * .2 * at.height + .1;
  for (const side of [-1, 1]) m.box(at.x, y, side * (set.width / 2 * at.width - .02), .5, .14, .06, lamp);
  if (!lit) for (const side of [-1, 1]) m.box(at.x - .3, y, side * (set.width / 2 * at.width + .01), .22, .1, .05, "#b3122a");
}
