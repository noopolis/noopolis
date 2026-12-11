// The stairwell at the far end of a footprint's hall, shared by every flat on its floors: two flights about a half
// landing (a dog-leg), the first up one side of the hall toward its end, the second back down the other side to the
// floor above. Each storey's rise is split into equal risers, so the flights rise exactly one storey whatever its
// height; treads, risers, stringers, balusters and a handrail on the well side. Walkers climb along `path`, their feet
// on the treads (`stepped`). Plan units about the frame's origin, `k` units an interior metre, y from the walk level.
import type { MeshSink } from "./city-solids.ts";
import type { FloorStairs, Point3 } from "./interior-types.ts";

/** A point a walker climbs through and the height of the risers on the way to it. */
export interface StairStep { at: Point3; riser: number }

// The run along the hall the flights and their half landing take, in interior metres, and the limits of a step.
export const STAIR_RUN = 2.8;
const MAX_RISER = .19, MAX_GOING = .27, GAP = .12, NOSING = .03;
const WOOD = "#a27a52", RISER = "#ece4d4", STRING = "#d9cfbd", RAIL = "#5c4330", IRON = "#3b3a38";

/** One storey's flights in interior metres: risers a flight, their height, the going of a tread, a flight's width and
 * the half landing's depth along the hall. */
export interface Flights { rise: number; risers: number; riser: number; going: number; width: number; landing: number }

/** The flights for a storey `rise` high (plan units) in a hall `across` wide, with `run` of the hall for them. */
export function flightsFor(rise: number, across: number, run: number, k: number): Flights {
  const total = rise / k, width = Math.min(1.1, (across / k - GAP - .1) / 2), landing = Math.max(.8, width);
  const risers = Math.max(2, Math.ceil(total / 2 / MAX_RISER));
  return { rise: total, risers, riser: total / 2 / risers, going: Math.min(MAX_GOING, (run / k - landing - .05) / (risers - 1)), width, landing };
}

/** Where a stairwell stands: its foot line along the hall, the hall's two sides and the walk level's floor top. */
export interface StairSite { x: number; hall: readonly [number, number]; k: number; top: number }

// The two flights' middle lines across the hall: the first up the near side, the second down the far one.
const sides = ({ hall: [h0, h1], k }: StairSite, f: Flights): [number, number] =>
  [h0 + (.05 + f.width / 2) * k, h1 - (.05 + f.width / 2) * k];

/** The rectangle the well opens in the floors it climbs to. */
export const wellRect = (site: StairSite, f: Flights): [number, number, number, number] =>
  [site.x, site.x + ((f.risers - 1) * f.going + f.landing) * site.k, site.hall[0], site.hall[1]];

/** The walk up a storey from the foot of the first flight to the floor above, the riser height on each step. */
export function stairPath(site: StairSite, f: Flights): StairStep[] {
  const { x, k } = site, [a, b] = sides(site, f), g = f.going * k, r = f.riser * k, n = f.risers;
  // Each flight's walk spans its risers a going apart, half a going either side: on the floor, then on the landing.
  const turn = x + (n - .5) * g;
  return [
    { at: [x - g / 2, 0, a], riser: r },
    { at: [turn, n * r, a], riser: r },
    { at: [turn, n * r, b], riser: r },
    { at: [x - g / 2, 2 * n * r, b], riser: r },
  ];
}

/** How many risers up a walker stands `q` treads along a flight: whole treads at their middles, a smooth step over
 * each riser in between (`blend` of a tread). */
export function stepped(q: number, blend = .3): number {
  const passed = Math.floor(q - .5 + blend / 2);
  return passed + Math.min(1, Math.max(0, (q - passed - .5 + blend / 2) / blend));
}

/** The top of each tread a flight's walker stands on, by x along the hall: [x0, x1, y] for the first flight's treads
 * and the landing, from the walk level. */
export function treadTops(site: StairSite, f: Flights): { x: [number, number]; y: number; z: number }[] {
  const { x, k } = site, [a, b] = sides(site, f), g = f.going * k, r = f.riser * k, n = f.risers, tops = [];
  for (let j = 1; j < n; j++) tops.push({ x: [x + (j - 1) * g, x + j * g] as [number, number], y: j * r, z: a });
  for (let j = 1; j < n; j++) tops.push({ x: [x + (n - 1 - j) * g, x + (n - j) * g] as [number, number], y: (n + j) * r, z: b });
  return tops;
}

/** Draws a storey's flights `y0` above the walk level (below it for the flights up from the floor under), their half
 * landing, stringers, balusters and handrail. */
export function drawFlights(m: MeshSink, site: StairSite, f: Flights, y0: number): void {
  const { x, k, top } = site, [a, b] = sides(site, f), g = f.going * k, r = f.riser * k, n = f.risers, w = f.width * k;
  const base = top + y0;
  // Steps of the first flight climb toward +x, the second's back toward -x from the landing.
  const step = (cx: number, y: number, z: number, dir: number): void => {
    // The riser stops under the tread, so the two never share a face.
    m.box(cx, y - r, z, g, r - .036 * k, w, RISER);
    m.box(cx - dir * NOSING * k / 2, y - .035 * k, z, g + NOSING * k, .035 * k, w + .02 * k, WOOD);
  };
  for (let j = 1; j < n; j++) step(x + (j - .5) * g, base + j * r, a, 1);
  for (let j = 1; j < n; j++) step(x + (n - j - .5) * g, base + (n + j) * r, b, -1);
  // The half landing across both flights, on its beam.
  const end = x + (n - 1) * g, depth = f.landing * k, across = site.hall[1] - site.hall[0];
  m.box(end + depth / 2, base + n * r - .06 * k, (site.hall[0] + site.hall[1]) / 2, depth, .06 * k, across - .02 * k, WOOD);
  m.box(end + depth / 2, base + n * r - .3 * k, (site.hall[0] + site.hall[1]) / 2, depth, .24 * k, across - .1 * k, STRING);
  // Stringers under each flight's well side, and the handrail on balusters above them.
  const sloped = (z: number, x0: number, y0s: number, x1: number, y1s: number, below: number, above: number, color: string): void => {
    m.face([[x0, y0s - below, z], [x1, y1s - below, z], [x1, y1s + above, z], [x0, y0s + above, z]], color);
  };
  const inner = [a + w / 2 + .01 * k, b - w / 2 - .01 * k];
  sloped(inner[0]!, x, base, end, base + (n - 1) * r, .28 * k, .02 * k, STRING);
  sloped(inner[1]!, end, base + n * r, x, base + (2 * n - 1) * r, .28 * k, .02 * k, STRING);
  const rail = .9 * k;
  sloped(inner[0]!, x - g / 2, base + rail, end + g / 2, base + n * r + rail, .045 * k, .0, RAIL);
  sloped(inner[1]!, end + g / 2, base + n * r + rail, x - g / 2, base + 2 * n * r + rail, .045 * k, 0, RAIL);
  for (let j = 1; j < n; j += 1) {
    m.box(x + (j - .5) * g, base + j * r, inner[0]!, .025 * k, rail - .02 * k, .025 * k, IRON);
    m.box(x + (n - j - .5) * g, base + (n + j) * r, inner[1]!, .025 * k, rail - .02 * k, .025 * k, IRON);
  }
  // Newel posts where each flight starts and turns.
  for (const [px, py, pz] of [[x - g / 2, base, inner[0]!], [end + g / 2, base + n * r, inner[0]!], [end + g / 2, base + n * r, inner[1]!]] as Point3[])
    m.box(px, py, pz, .09 * k, rail + .12 * k, .09 * k, RAIL);
}

/** Draws a floor's part of the stairwell, the flights up to the next floor (`up`) and those up from the floor below
 * (`down`, seen through the well), and tells walkers where they start up and arrive from below. */
export function stairwell(m: MeshSink, owner: string, site: StairSite, index: number, up: Flights | null, down: Flights | null): FloorStairs | null {
  const f = up ?? down;
  if (!f) return null;
  if (up) { m.tag("@stairs/" + (index + 1)); drawFlights(m, site, up, 0); }
  if (down) { m.tag("@stairs/" + (index - 1)); drawFlights(m, site, down, -down.rise * site.k); }
  m.tag(owner);
  const { x, k, top } = site, [a, b] = sides(site, f), [, right] = wellRect(site, f);
  // The walk starts up a step short of the first riser and arrives from below a step short of the last.
  const start = x - (up ?? f).going * k / 2 - .25 * k, arrive = x - (down ?? f).going * k / 2 - .25 * k;
  return { index, at: [(x + right) / 2, top + .9 * k, (site.hall[0] + site.hall[1]) / 2], foot: [start, top, a], top: [arrive, top, b],
    ...(up && { path: stairPath(site, up) }) };
}
