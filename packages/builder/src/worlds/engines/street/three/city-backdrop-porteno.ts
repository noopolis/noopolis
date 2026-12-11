// Rooftops and fronts of a Río de la Plata city's houses, as its streetscape asks (city.json `streetscape`): the flat
// azotea behind its parapet with the concrete water tank every house keeps (on the lift's machine room on a block of
// flats, on a brick stand on a low house) and the washing lines of the roof terrace; balconies with iron railings on
// each storey of a block's fronts; and on the avenues each shop's canvas awning under its sign.
import type { Point2 } from "../../../shared/layout/index.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { drawNeonSigns } from "./city-backdrop-neon.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import { frontFrame, shopFront, tortoniFront } from "./city-porteno-signs.ts";

/** The part of a backdrop building the dressing reads: its outline, floor and roof line, and its seed. */
export interface DressedShell {
  building: MapBuilding; floor: number; top: number; capped?: boolean; seed: number; area: number; gable?: unknown; platform?: { eave: number };
}

const PARAPET = rgb("#b9b1a2"), PARAPET_CAP = rgb("#d6cfc1"), MACHINE_ROOM = rgb("#c9c2b4");
const TANK = rgb("#a9a59c"), TANK_LID = rgb("#7c7a74"), FIBRE_TANK = rgb("#5e6366"), STAND = rgb("#9a5a45");
const SLAB = rgb("#cfc8bb"), IRON = rgb("#2e3033"), BARS = rgb("#646a6c"), GLASS_RAIL = rgb("#7f9399");
const LINE = rgb("#d8d4cc"), LAUNDRY: readonly Rgb[] = [rgb("#f2f2ee"), rgb("#7fa7c9"), rgb("#d9776b"), rgb("#e8cf72"), rgb("#9bbf8a")];
const AWNINGS: readonly Rgb[] = [rgb("#2f5d3a"), rgb("#8c2a25"), rgb("#1f3b63"), rgb("#c6862b"), rgb("#4b3a2e"), rgb("#2d6a6a")];

// The facade shader's storeys (shared/three/facade-shader.ts): a taller ground floor, then even storeys.
const GROUND = 1.65, STOREY = 1.3, LOW = GROUND + 2 * STOREY;

const painted = new WeakMap<CityMap, Set<number>>();
export function paintedFronts(map: CityMap): Set<number> | undefined {
  const name = cityStreetscape(map.city)?.paintedStreet;
  if (!name) return undefined;
  const known = painted.get(map);
  if (known) return known;
  const fronts = new Set<number>();
  for (const way of map.ways) {
    if (way.name !== name) continue;
    for (let index = 1; index < way.points.length; index++) {
      const start = way.points[index - 1]!, end = way.points[index]!;
      const east = end[0] - start[0], south = end[1] - start[1], steps = Math.ceil(Math.hypot(east, south));
      for (let step = 0; step < steps; step++) {
        const along = step / steps;
        for (const building of map.buildingsNear(start[0] + east * along, start[1] + south * along, 4.9))
          if (!building.hidden && (building.use === "house" || building.use === "shop")) fronts.add(building.index);
      }
    }
  }
  painted.set(map, fronts);
  return fronts;
}

/** Whether a city's streetscape asks for any of this dressing. */
export function hasPortenoDressing(cityId: string): boolean {
  const s = cityStreetscape(cityId);
  return !!(s?.rooftopTanks || s?.balconies || s?.shopAwnings || s?.roofTerraces);
}

// A shaded box turned to (ux, uz), its top and four sides: 30 vertices.
function box(sink: BackdropSink, cx: number, cz: number, ux: number, uz: number, hu: number, hv: number, y0: number, y1: number, color: Rgb): void {
  const vx = -uz, vz = ux, p = (u: number, v: number, y: number): [number, number, number] => [cx + ux * u + vx * v, y, cz + uz * u + vz * v];
  sink.quad(p(-hu, -hv, y1), p(hu, -hv, y1), p(hu, hv, y1), p(-hu, hv, y1), color, 1);
  sink.quad(p(-hu, hv, y0), p(hu, hv, y0), p(hu, hv, y1), p(-hu, hv, y1), color, wallLight(vx, vz));
  sink.quad(p(hu, -hv, y0), p(-hu, -hv, y0), p(-hu, -hv, y1), p(hu, -hv, y1), color, wallLight(-vx, -vz));
  sink.quad(p(hu, hv, y0), p(hu, -hv, y0), p(hu, -hv, y1), p(hu, hv, y1), color, wallLight(ux, uz));
  sink.quad(p(-hu, -hv, y0), p(-hu, hv, y0), p(-hu, hv, y1), p(-hu, -hv, y1), color, wallLight(-ux, -uz));
}

/** The roof's frame: along its longest edge, the extent across both axes and the middle of that extent. */
export function roofFrame(outer: readonly Point2[]): { ux: number; uz: number; wU: number; wV: number; mid: Point2 } {
  let ux = 1, uz = 0, best = 0;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!, d = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    if (d > best) [best, ux, uz] = [d, b[0] - a[0], b[1] - a[1]];
  }
  const len = Math.sqrt(best) || 1;
  [ux, uz] = [ux / len, uz / len];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of outer) {
    const u = x * ux + z * uz, v = -x * uz + z * ux;
    [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
  }
  const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  return { ux, uz, wU: u1 - u0, wV: v1 - v0, mid: [mu * ux - mv * uz, mu * uz + mv * ux] };
}

// The azotea: a parapet round the roof, its coping, the water tank and, on a low house's terrace, the washing.
function drawRoof(sink: BackdropSink, shell: DressedShell, tall: boolean, terraces: boolean, tanks: boolean): void {
  const outer = shell.building.rings[0] ?? [], y = shell.top, h = hashOf(shell.seed + 101);
  if (outer.length < 3) return;
  if (terraces && shell.area >= 4)
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, b = outer[(i + 1) % outer.length]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.8) continue;
      const nx = dz / len, nz = -dx / len, top = y + (tall ? 0.42 : 0.34);
      sink.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], PARAPET, wallLight(nx, nz));
      sink.quad([a[0], top, a[1]], [b[0], top, b[1]], [b[0] - nx * 0.1, top, b[1] - nz * 0.1], [a[0] - nx * 0.1, top, a[1] - nz * 0.1], PARAPET_CAP, 1);
    }
  const { ux, uz, wU, wV, mid } = roofFrame(outer);
  if (wU < 1.6 || wV < 1.4) return;
  const vx = -uz, vz = ux, fits = (x: number, z: number, r: number): boolean =>
    [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], shell.building.rings));
  // Toward the back of the lot, off the middle: where the stair and the lift come up.
  const side = (h & 1) ? 1 : -1, at = (u: number, v: number): Point2 => [mid[0] + ux * u + vx * v, mid[1] + uz * u + vz * v];
  if (tanks) {
    if (tall) {
      const [mx, mz] = at(side * wU * 0.12, wV * 0.1), hu = Math.min(1.3, wU * 0.18), hv = Math.min(1.1, wV * 0.2);
      if (fits(mx, mz, Math.max(hu, hv))) {
        box(sink, mx, mz, ux, uz, hu, hv, y, y + 1.05, MACHINE_ROOM);
        box(sink, mx + ux * hu * 0.2, mz + uz * hu * 0.2, ux, uz, hu * 0.7, hv * 0.8, y + 1.05, y + 1.75, TANK);
        box(sink, mx + ux * hu * 0.2, mz + uz * hu * 0.2, ux, uz, hu * 0.74, hv * 0.84, y + 1.75, y + 1.82, TANK_LID);
      }
    } else if (h % 5 !== 0) {
      const [tx, tz] = at(side * wU * 0.28, -wV * 0.12), s = Math.min(0.32, wV * 0.12);
      if (fits(tx, tz, s * 1.4)) {
        box(sink, tx, tz, ux, uz, s * 1.1, s * 1.1, y, y + 0.36, STAND);
        box(sink, tx, tz, ux, uz, s, s, y + 0.36, y + 0.36 + s * 1.9, h % 3 ? FIBRE_TANK : TANK);
      }
    }
  }
  // Washing on the roof terrace of a low house: a line between two posts and what hangs on it.
  if (terraces && !tall && (h >>> 4) % 3 === 0 && wU > 2.4) {
    const [p, q] = [at(-wU * 0.25, wV * 0.18), at(wU * 0.18, wV * 0.18)];
    if (fits(p[0], p[1], 0.2) && fits(q[0], q[1], 0.2)) {
      sink.quad([p[0], y + 0.68, p[1]], [q[0], y + 0.68, q[1]], [q[0], y + 0.71, q[1]], [p[0], y + 0.71, p[1]], LINE, 0.9);
      for (let i = 0; i < 3; i++) {
        const t = 0.2 + i * 0.27, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
        sink.quad([x, y + 0.36, z], [x + ux * 0.26, y + 0.36, z + uz * 0.26], [x + ux * 0.26, y + 0.68, z + uz * 0.26], [x, y + 0.68, z],
          LAUNDRY[(h + i) % LAUNDRY.length]!, 0.95);
      }
    }
  }
}

// A storey's balcony on a front: the slab's top and edge, and the railing over it (iron bars or a glass panel).
function drawBalconies(sink: BackdropSink, e: ExposedEdge, floor: number, top: number, seed: number, ornate: boolean): void {
  const { a, b, length } = e;
  if (length < 1.8) return;
  const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, nx = uz, nz = -ux, light = wallLight(nx, nz);
  const h = hashOf(seed), run = (h & 3) !== 0, depth = ornate ? .31 : .38, rail = !ornate && (h >>> 2) % 3 === 0 ? GLASS_RAIL : BARS;
  // A running balcony across most of the front, or two French balconies a storey.
  const spans: [number, number][] = run ? [[0.12, 0.88]] : [[0.12, 0.4], [0.6, 0.88]];
  for (let y = floor + GROUND, n = 0; y + STOREY < top - 0.2 && n < 14; y += STOREY, n++)
    for (const [s0, s1] of spans) {
      const p = (s: number, out: number, dy: number): [number, number, number] =>
        [a[0] + ux * length * s + nx * out, y + dy, a[1] + uz * length * s + nz * out];
      sink.quad(p(s0, 0, 0.06), p(s1, 0, 0.06), p(s1, depth, 0.06), p(s0, depth, 0.06), SLAB, 1);
      sink.quad(p(s0, depth, -0.04), p(s1, depth, -0.04), p(s1, depth, 0.06), p(s0, depth, 0.06), SLAB, light);
      // The railing seen through: its bars as a lighter screen under the dark handrail.
      if (rail === GLASS_RAIL || n > (ornate ? 5 : 3)) {
        sink.quad(p(s0, depth, 0.06), p(s1, depth, 0.06), p(s1, depth, 0.44), p(s0, depth, 0.44), rail, light * 0.9);
      } else {
        const bars = Math.min(ornate ? 24 : 10, Math.ceil(length * (s1 - s0) / .12));
        if (ornate) {
          sink.quad(p(s0, depth, .13), p(s1, depth, .13), p(s1, depth, .156), p(s0, depth, .156), IRON, light);
          sink.quad(p(s0, depth, .36), p(s1, depth, .36), p(s1, depth, .387), p(s0, depth, .387), IRON, light);
        }
        for (let post = 0; post <= bars; post++) {
          const at = s0 + (s1 - s0) * post / bars, end = at + .021 / length;
          sink.quad(p(at, depth, .06), p(end, depth, .06), p(end, depth, .44), p(at, depth, .44), IRON, light);
          if (ornate && n < 3 && post % 2 === 1)
            sink.quad(p(at - .052 / length, depth, .26), p(at, depth, .18), p(at + .052 / length, depth, .26), p(at, depth, .34), IRON, light);
        }
      }
      sink.quad(p(s0, depth + 0.01, 0.44), p(s1, depth + 0.01, 0.44), p(s1, depth + 0.01, 0.5), p(s0, depth + 0.01, 0.5), IRON, light);
    }
}

// A shop's awning over its window: the sloping canvas and its hanging valance, in the shop's colour.
function drawAwning(sink: BackdropSink, e: ExposedEdge, floor: number, seed: number): void {
  const { a, b, length } = e;
  if (length < 1.4) return;
  const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, nx = uz, nz = -ux, color = AWNINGS[hashOf(seed) % AWNINGS.length]!;
  const s0 = Math.min(0.25, length * 0.1), s1 = length - s0, y = floor + 1.18, depth = 0.7;
  const p = (s: number, out: number, dy: number): [number, number, number] => [a[0] + ux * s + nx * out, y + dy, a[1] + uz * s + nz * out];
  const stripes = hashOf(seed + 11) % 4 === 0 ? Math.min(27, Math.floor(length / .25) * 2 + 1) : 1;
  for (let stripe = 0; stripe < stripes; stripe++) {
    const start = s0 + (s1 - s0) * stripe / stripes, end = s0 + (s1 - s0) * (stripe + 1) / stripes;
    const paint = stripe % 2 ? PARAPET_CAP : color;
    sink.quad(p(start, .02, .12), p(end, .02, .12), p(end, depth, -.12), p(start, depth, -.12), paint, .97);
    sink.quad(p(start, depth, -.25), p(end, depth, -.25), p(end, depth, -.12), p(start, depth, -.12), paint, wallLight(nx, nz));
  }
  sink.quad(p(s0, depth, -.264), p(s1, depth, -.264), p(s1, depth, -.25), p(s0, depth, -.25), PARAPET_CAP);
}

export function streetFronts(index: DetailIndex, shell: DressedShell, avenues?: ReadonlySet<number>): ExposedEdge[] {
  const ring = shell.building.rings[0]!, fronts: ExposedEdge[] = [];
  for (const [edge, start] of ring.entries()) {
    const end = ring[(edge + 1) % ring.length]!, east = end[0] - start[0], south = end[1] - start[1];
    const length = Math.hypot(east, south);
    if (length < 1.4) continue;
    const midEast = start[0] + east / 2, midSouth = start[1] + south / 2;
    if (index.inBuilding(midEast + south / length * .35, midSouth - east / length * .35)) continue;
    if (!avenues?.has(edge)) {
      const road = index.nearestRoad(midEast, midSouth, 9);
      if (!road || (road.foot[0] - midEast) * south - (road.foot[1] - midSouth) * east < length * .5) continue;
      if (Math.abs(road.along[0] * east + road.along[1] * south) < length * .65) continue;
    }
    fronts.push({ index: edge, a: start, b: end, length });
  }
  return fronts;
}

/** Dresses one backdrop building: its roof terrace and tank, its fronts' balconies, its shop's awning and sign. */
export function drawPortenoBuildingDetails(sink: BackdropSink, facades: FacadeSink | undefined, cityId: string, shell: DressedShell,
  exposed: readonly ExposedEdge[], avenueEdges: ReadonlySet<number> | undefined, index?: DetailIndex): void {
  const s = cityStreetscape(cityId), use = shell.building.use;
  if (!s || shell.area < 6 || !["house", "shop", "civic"].includes(use)) return;
  const eave = shell.platform?.eave ?? shell.top, height = eave - shell.floor, tall = height > LOW + STOREY;
  if (!shell.capped && !shell.gable && !shell.platform && (shell.area > 20 || tall)) drawRoof(sink, shell, tall, !!s.roofTerraces, !!s.rooftopTanks);
  const fronts = [...exposed].filter((e) => e.length >= 1.4).sort((x, y) => y.length - x.length);
  for (const e of fronts.slice(0, shell.platform ? 2 : 1)) {
    const tortoni = index && tortoniFront(index, shell, e);
    const seed = shell.building.index * 31 + e.index, shop = !!avenueEdges?.has(e.index) || use === "shop" || tortoni;
    const ornate = shell.seed >= 128 && shell.seed < 256;
    if (ornate) {
      const { at, length } = frontFrame(e);
      for (const [level, depth] of [[eave - .09, .19], [eave - .24, .12], [shell.floor + GROUND, .11]] as const) {
        sink.quad(at(0, 0, level), at(length, 0, level), at(length, depth, level), at(0, depth, level), PARAPET, .61);
        sink.quad(at(0, depth, level), at(length, depth, level), at(length, depth, level + .08), at(0, depth, level + .08), PARAPET_CAP);
      }
    }
    if (s.balconies && (tall || shell.platform || shell.seed >= 256) && use !== "civic") drawBalconies(sink, e, shell.floor, eave, seed, ornate);
    if (s.shopAwnings && shop && height > GROUND + 0.4) {
      if (!tortoni && hashOf(seed + 7) % 5 !== 0) drawAwning(sink, e, shell.floor, seed);
      if (index) shopFront(sink, index, shell, e, seed);
      if (facades) drawNeonSigns(facades, e.a, e.b, shell.floor, shell.top, seed);
    }
  }
}
