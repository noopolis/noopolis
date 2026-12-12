// What Almagro's landmarks share: the street a front faces (by its mapped name), rows of French windows on iron
// balconies, a slate mansard, a rose window and the pews and altar a church floor holds.
import { bodyScale, citySolids, fitFixture, illuminated, inFootprint } from "../../../shared/layout/index.ts";
import type { CitySolids, FloorFixtures, Material, PlaceFrame } from "../../../shared/layout/index.ts";
import { edgesOf, facing, onEdge, opening, polygon, type Edge } from "./city-landmark-kit.ts";
import type { CityMap } from "./city-map-data.ts";
import type { LandmarkBalcony } from "./city-landmark-types.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { windowGlassFigure, type PlaceWindow } from "./city-map-windows.ts";
import { ALMAGRO_PALETTE as P } from "./skin-buenos-aires-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const metres = (m: number): number => m / CITY_UNIT;
export const FLOOR_Y = 0.136;

// How far a point lies from a segment.
function segmentDistance(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

/** How far `p` lies from the nearest mapped way of one of `streets` (Infinity when none is mapped). */
export function streetDistance(map: CityMap, p: Point2, streets: readonly string[]): number {
  let best = Infinity;
  for (const way of map.ways) {
    if (!way.name || !streets.includes(way.name)) continue;
    for (let i = 0; i + 1 < way.points.length; i++) best = Math.min(best, segmentDistance(p, way.points[i]!, way.points[i + 1]!));
  }
  return best;
}

/** The longest-enough edge of `ring` facing one of `streets`: the one whose middle lies nearest to it. */
export function frontEdge(map: CityMap, ring: readonly Point2[], streets: readonly string[], shortest = 3): Edge | undefined {
  let found: Edge | undefined, gap = Infinity;
  for (const e of edgesOf(ring, shortest)) {
    const d = streetDistance(map, onEdge(e, e.length / 2, 1.5), streets);
    if (d < gap) [found, gap] = [e, d];
  }
  return found;
}

/** An iron balcony on a wall: a stone slab and a railing of balusters, `width` along the edge at `at`. */
export function ironBalcony(m: CitySolids, e: Edge, at: number, width: number, y: number, depth: number, slab: Material): void {
  const yaw = Math.atan2(e.u[1], e.u[0]);
  const [sx, sz] = onEdge(e, at, depth / 2);
  m.box(sx, y - 0.08, sz, width, 0.08, depth, slab, yaw);
  const [fx, fz] = onEdge(e, at, depth - 0.02);
  m.box(fx, y + 0.42, fz, width, 0.05, 0.04, P.iron, yaw);
  const posts = Math.max(2, Math.round(width / 0.32));
  for (let i = 0; i <= posts; i++) {
    const [px, pz] = onEdge(e, at - width / 2 + (i * width) / posts, depth - 0.02);
    m.box(px, y, pz, 0.03, 0.42, 0.03, P.iron, yaw);
  }
  for (const side of [-1, 1]) {
    const [cx, cz] = onEdge(e, at + (side * width) / 2, depth / 2);
    m.box(cx, y + 0.42, cz, 0.04, 0.05, depth, P.iron, yaw);
  }
}

export interface FrenchRows {
  from: number; storeys: number; step: number; bay: number; frame: Material; slab: Material;
  // Which storeys carry a balcony at each window (by storey index), and whether the bays light at night.
  balconies?: (storey: number) => "each" | "run" | "none";
  head?: "round" | "square";
}

/** One French window of a `FrenchRows`: its edge and middle along it, its storey's floor `y`, whether it lights at night
 *  and the balcony before it (a running one, one of its own, or none) and that balcony's depth. */
export interface FrenchWindow { e: Edge; at: number; y: number; storey: number; key: number; lit: boolean; kind: "each" | "run" | "none"; depth: number }

/** The French windows `frenchRows` draws on `edges`. */
export function frenchWindows(o: FrenchRows, edges: readonly Edge[]): FrenchWindow[] {
  const windows: FrenchWindow[] = [];
  for (const [k, e] of edges.entries()) {
    const count = Math.max(1, Math.floor(e.length / o.bay));
    for (let s = 0; s < o.storeys; s++) {
      const y = o.from + s * o.step, kind = o.balconies?.(s) ?? "none";
      const depth = kind === "each" ? 0.34 : kind === "run" && e.length > 1.6 ? 0.42 : 0;
      for (let i = 0; i < count; i++)
        windows.push({ e, at: ((i + 0.5) * e.length) / count, y, storey: s, key: i + k * 64, lit: (s + i + Math.round(e.length)) % 3 === 0, kind, depth });
    }
  }
  return windows;
}

// A French window's glass: how wide and how tall.
const paneOf = (o: FrenchRows): { width: number; height: number } => ({ width: Math.min(0.62, o.bay * 0.5), height: o.step * 0.62 });

/** Rows of tall French windows a storey on every edge of `ring` long enough to hold one, with iron balconies; a `home`'s
 * panes are figures a view can leave out (windowGlassFigure). */
export function frenchRows(m: CitySolids, ring: readonly Point2[], o: FrenchRows, edges = edgesOf(ring, 1.2), home?: string): void {
  for (const e of edges) for (let s = 0; s < o.storeys; s++)
    if (o.balconies?.(s) === "run" && e.length > 1.6) ironBalcony(m, e, e.length / 2, e.length - 0.5, o.from + s * o.step, 0.42, o.slab);
  for (const w of frenchWindows(o, edges)) {
    const { e, at, y, lit, kind } = w;
    opening(m, e, { at, y: y + 0.05, ...paneOf(o), head: o.head ?? "square", glass: illuminated(P.glass, lit), frame: o.frame, mullions: 1,
      figure: home && windowGlassFigure(home, w) });
    if (kind === "each") ironBalcony(m, e, at, Math.min(0.95, o.bay * 0.72), y, 0.34, o.slab);
  }
}

/** The French windows `frenchRows` draws, as the windows a household's flat behind them opens. */
export const frenchPlaceWindows = (o: FrenchRows, edges: readonly Edge[]): PlaceWindow[] => frenchWindows(o, edges).map(({ e, at, y, storey, key }) => {
  const { width, height } = paneOf(o);
  return { at: onEdge(e, at, 0), u: e.u, n: e.n, y0: y + 0.05, y1: y + 0.05 + height, hw: width / 2, storey, arch: o.head === "round", share: 0, key, slide: false };
});

/** Where someone can stand on the balcony before each lit window of a `FrenchRows`: feet, and the way out. */
export const frenchBalconies = (o: FrenchRows, edges: readonly Edge[]): LandmarkBalcony[] =>
  frenchWindows(o, edges).filter((w) => w.lit && w.depth > 0).map(({ e, at, y, depth }) => {
    const [x, z] = onEdge(e, at, depth * 0.55);
    return { at: [x, y, z], out: e.n };
  });

/** A mansard storey round `ring`: walls leaning in by `inset` up to `rise` over the eave, a flat top over it. */
export function mansard(m: CitySolids, ring: readonly Point2[], eave: number, rise: number, inset: number, roof: Material, top: Material): void {
  const inner: Point2[] = [];
  for (const e of edgesOf(ring)) {
    const a: Point3 = [e.a[0], eave, e.a[1]], b: Point3 = [e.b[0], eave, e.b[1]];
    const ai: Point3 = [e.a[0] - e.n[0] * inset, eave + rise, e.a[1] - e.n[1] * inset];
    const bi: Point3 = [e.b[0] - e.n[0] * inset, eave + rise, e.b[1] - e.n[1] * inset];
    m.face([a, b, bi, ai], roof, facing(e.n) + 0.04);
    inner.push([ai[0], ai[2]]);
  }
  if (inner.length >= 3 && inFootprint(inner[0]!, [ring as Point2[]])) {
    const [cx, cz] = inner.reduce<Point2>((s, p) => [s[0] + p[0] / inner.length, s[1] + p[1] / inner.length], [0, 0]);
    for (let i = 0; i < inner.length; i++) {
      const p = inner[i]!, q = inner[(i + 1) % inner.length]!;
      m.face([[p[0], eave + rise, p[1]], [q[0], eave + rise, q[1]], [cx, eave + rise, cz]], top, 0.92);
    }
  }
}

/** A round window of glass in a stone ring, its centre `y` high at `at` along a wall, facing out of it. */
export function roseWindow(m: CitySolids, e: Edge, at: number, y: number, r: number, stone: Material, glass: Material): void {
  const [cx, cz] = onEdge(e, at, 0.05), light = facing(e.n) + 0.05;
  const ring = (radius: number, out: number): Point3[] => polygon(0, 0, radius, 16).map(([s, t]): Point3 =>
    [cx + e.u[0] * s + e.n[0] * out, y + t, cz + e.u[1] * s + e.n[1] * out]);
  m.face(ring(r * 1.18, 0.01), stone, light);
  m.face(ring(r, 0.03), glass, light);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4, s = Math.cos(a) * r, t = Math.sin(a) * r;
    m.face([[cx - e.u[0] * s + e.n[0] * 0.05, y - t, cz - e.u[1] * s + e.n[1] * 0.05], [cx + e.u[0] * s + e.n[0] * 0.05, y + t, cz + e.u[1] * s + e.n[1] * 0.05],
      [cx + e.u[0] * s + e.n[0] * 0.05, y + t + 0.05, cz + e.u[1] * s + e.n[1] * 0.05], [cx - e.u[0] * s + e.n[0] * 0.05, y - t + 0.05, cz - e.u[1] * s + e.n[1] * 0.05]], stone, light);
  }
}

/** A cross of two bars on top of a spire or a lantern. */
export function cross(m: CitySolids, x: number, y: number, z: number, h: number, yaw: number, metal: Material): void {
  m.box(x, y, z, h * 0.09, h, h * 0.09, metal, yaw);
  m.box(x, y + h * 0.62, z, h * 0.52, h * 0.09, h * 0.09, metal, yaw);
}

// Plan helpers: whether a plan point and a little round it lie on the floor.
const onFloor = (frame: PlaceFrame, x: number, z: number, pad: number): boolean =>
  [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], frame.rings));

/** A church's nave floor: rows of pews either side of the hall's aisle facing the altar at its far end, the altar on a
 *  step; and a smaller floor above (choir loft or sacristy) with its organ or its vestment chests. */
export function churchFixtures(altarName: string, upperName: string) {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const { layout } = frame, k = bodyScale(layout);
    const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun, mid = (z0 + z1) / 2;
    const nave = citySolids(), pew = 0.42 * k, row = 0.95 * k;
    for (let x = x0 + 2.2 * k; x < x1 - 3.2 * k; x += row)
      for (const side of [-1, 1]) {
        const z = mid + side * 1.6 * k;
        if (onFloor(frame, x, z, 1.1 * k)) {
          if (fitFixture(nave, "pew", x, FLOOR_Y, z, 2.2 * k, .92 * .45 / .44 * k, pew, 0, { wood: P.iron })) continue;
          nave.box(x, FLOOR_Y, z, pew, 0.45 * k, 2.2 * k, P.iron);
          nave.box(x - pew * 0.45, FLOOR_Y, z, 0.08 * k, 0.95 * k, 2.2 * k, P.iron);
        }
      }
    const ax = x1 - 1.6 * k;
    if (onFloor(frame, ax, mid, 1.2 * k)) {
      nave.box(ax, FLOOR_Y, mid, 2.2 * k, 0.18 * k, 3.6 * k, P.dressing);
      nave.box(ax + 0.2 * k, FLOOR_Y + 0.18 * k, mid, 0.9 * k, 0.95 * k, 2.2 * k, illuminated(P.cream));
      nave.box(ax + 0.6 * k, FLOOR_Y + 1.1 * k, mid, 0.08 * k, 1.4 * k, 0.08 * k, P.gold);
    }
    const loft = citySolids(), lx = x0 + 1.4 * k;
    if (onFloor(frame, lx, mid, .8 * k) && !fitFixture(loft, "organ", lx, FLOOR_Y, mid, 1.54 * k, 1.9 * k, .4 * k, 0, { brass: P.gold }))
      for (let i = -2; i <= 2; i++) loft.box(lx, FLOOR_Y, mid + i * 0.34 * k, 0.4 * k, (1.2 + (2 - Math.abs(i)) * 0.35) * k, 0.18 * k, P.gold);
    return [
      { faces: nave.faces, labels: [{ name: altarName, at: [ax, 0.9, mid] }] },
      { faces: loft.faces, labels: [{ name: upperName, at: [lx, 0.9, mid] }] },
    ];
  };
}

/** Café tables down a ground floor's hall and the counter at its far end; a second floor of store shelves. */
export function cafeFixtures(counterName: string, upperName: string) {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const { layout } = frame, k = bodyScale(layout);
    const [z0, z1] = layout.hall, [x0, x1] = layout.hallRun, mid = (z0 + z1) / 2;
    const ground = citySolids();
    for (let x = x0 + 1.4 * k, i = 0; x < x1 - 2.4 * k; x += 1.6 * k, i++)
      for (const side of [-1, 1]) {
        const z = mid + side * 0.9 * k;
        if (!onFloor(frame, x, z, 0.6 * k)) continue;
        if (fitFixture(ground, "cafe-table", x, FLOOR_Y, z, .7 * k, .76 * k, .7 * k)) continue;
        ground.box(x, FLOOR_Y, z, 0.08 * k, 0.72 * k, 0.08 * k, P.iron);
        ground.box(x, FLOOR_Y + 0.72 * k, z, 0.7 * k, 0.04 * k, 0.7 * k, P.cornice);
      }
    const cx = x1 - 1.2 * k;
    if (onFloor(frame, cx, mid, .7 * k) && !fitFixture(ground, "counter", cx, FLOOR_Y, mid, 2.6 * k, 1.05 * k, .6 * k, Math.PI))
      ground.box(cx, FLOOR_Y, mid, .6 * k, 1.05 * k, 2.6 * k, P.brickDark);
    const upper = citySolids();
    const sx = x0 + 1.2 * k;
    if (onFloor(frame, sx, mid, .5 * k) && !fitFixture(upper, "stock-shelves", sx, FLOOR_Y, mid, 1.8 * k, 1.8 * k, .4 * k, 0))
      upper.box(sx, FLOOR_Y, mid, .4 * k, 1.8 * k, 1.8 * k, P.warmGlass);
    return [
      { faces: ground.faces, labels: [{ name: counterName, at: [cx, 0.8, mid] }] },
      { faces: upper.faces, labels: [{ name: upperName, at: [x0 + 1.2 * k, 0.8, mid] }] },
    ];
  };
}
