// Palacio Raggio (Avenida Rivadavia and Avenida Hipólito Yrigoyen, Gino Aloisi for José Raggio, finished 1924): an
// academic apartment house on the wedge where the two avenues meet, facing the narrow triangular plaza at its tip.
// Ground floor and seven storeys of French windows on iron balconies over a rusticated base, a cornice and a stone
// balustrade, and over the rounded tip a drum, a slate dome and a lantern: for years the tallest house of the quarter.
import { citySolids, illuminated, inFootprint, type CitySolids, type FloorFixtures, type PlaceFrame, bodyScale } from "../../../shared/layout/index.ts";
import { band, cap, edgesOf, lathe, opening, pilaster, polygon, onEdge, walls, landmarkFrame } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { windowGlassFigure } from "./city-map-windows.ts";
import { room } from "./city-map-rooms.ts";
import { FLOOR_Y, frenchWindows, ironBalcony, metres, type FrenchRows } from "./buenos-aires-landmark-kit.ts";
import { spareProgram } from "./landmark-program.ts";
import { ALMAGRO_PALETTE as P, RAGGIO_FINISH } from "./skin-buenos-aires-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const BASE = metres(5.2), STEP = metres(3), STOREYS = 7, FLAT = 18;
const BAY_HALF = .31, SILL_LIFT = .21, HEAD_RISE = .825, BALCONY_W = 1.65, BALCONY_SPOTS = [-.2, .2] as const;
export const RAGGIO_CORNICE = BASE + STOREYS * STEP;
const PARAPET = RAGGIO_CORNICE + metres(1.1);
const DRUM_TOP = RAGGIO_CORNICE + metres(4.4), DOME_TOP = DRUM_TOP + metres(5), LANTERN_TOP = DOME_TOP + metres(2.4);
export const RAGGIO_TOP = LANTERN_TOP + metres(1.6);
const ROWS: FrenchRows = { from: BASE + 0.25, storeys: STOREYS, step: STEP, bay: 1.35, frame: P.cornice, slab: P.stoneShade,
  balconies: () => "each" };

/** The rounded tip of a wedge: the end of its long axis where it is narrowest, and its width there. */
export function wedgeTip(ring: readonly Point2[]): { at: Point2; out: Point2; width: number } {
  const f = landmarkFrame(ring);
  const across = (su: number): { width: number; mid: number } => {
    let n = 0, sum = 0;
    for (let sv = -f.halfV; sv <= f.halfV; sv += 0.1) if (inFootprint(f.at(su, sv), [ring as Point2[]])) { n++; sum += sv; }
    return { width: n * 0.1, mid: n ? sum / n : 0 };
  };
  const near = Math.min(1.6, f.halfU * 0.3);
  const ends = [1, -1].map((side) => ({ side, ...across(side * (f.halfU - near)) }));
  const tip = ends[0]!.width <= ends[1]!.width ? ends[0]! : ends[1]!;
  const r = Math.max(1, Math.min(metres(5), tip.width * 0.55));
  return { at: f.at(tip.side * (f.halfU - r * 0.9), tip.mid), out: [f.u[0] * tip.side, f.u[1] * tip.side], width: tip.width };
}

/** The wedge from its broad end to `length` along it, away from the narrow tip: where a flat's rooms have their depth.
 * Wound as the wedge is; `party` is the cut across it, the wall the flat shares with the next. */
export function wedgeWing(ring: readonly Point2[], length: number): { ring: Point2[]; tip: Point2[]; party: [Point2, Point2][] } {
  const f = landmarkFrame(ring), { out } = wedgeTip(ring), side = out[0] * f.u[0] + out[1] * f.u[1] > 0 ? 1 : -1;
  const past = (p: Point2): number => side * ((p[0] - f.cx) * f.u[0] + (p[1] - f.cz) * f.u[1]) + f.halfU - length;
  const kept: Point2[] = [], tip: Point2[] = [], cut = new Set<Point2>();
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, da = past(a), db = past(b);
    if (da <= 0) kept.push(a);
    if (da >= 0) tip.push(a);
    if (da * db < 0) {
      const at: Point2 = [a[0] + (b[0] - a[0]) * da / (da - db), a[1] + (b[1] - a[1]) * da / (da - db)];
      kept.push(at);
      tip.push(at);
      cut.add(at);
    }
  });
  const party = kept.flatMap((a, i): [Point2, Point2][] => {
    const b = kept[(i + 1) % kept.length]!;
    return cut.has(a) && cut.has(b) ? [[a, b]] : [];
  });
  return { ring: kept, tip, party };
}

// Solid spans along an edge of `length`, skipping gaps of `half` around each opening centre.
function spansBetween(length: number, centers: readonly number[], half: number): [number, number][] {
  const spans: [number, number][] = [];
  let start = 0;
  for (const at of centers) {
    if (at - half > start) spans.push([start, at - half]);
    start = at + half;
  }
  if (length > start) spans.push([start, length]);
  return spans;
}

// The avenue side has a single French door off the lounge. The other bays have raised sills.
function raggioBays(outer: Point2[]) {
  const edges = edgesOf(outer, 1.2), { out } = wedgeTip(outer);
  const back = Math.min(...outer.map(([x, z]) => x * out[0] + z * out[1]));
  const bays = frenchWindows(ROWS, edges);
  const distance = (w: typeof bays[number]) => {
    const [x, z] = onEdge(w.e, w.at);
    return Math.abs(x * out[0] + z * out[1] - back - metres(FLAT) / 2);
  };
  const door = bays.filter(w => !w.storey && w.e.n[0] * out[1] - w.e.n[1] * out[0] > .8)
    .sort((a, b) => distance(a) - distance(b))[0];
  return bays.map(w => {
    const balcony = w.key === door?.key;
    return { ...w, balcony, depth: balcony ? .56 : w.depth, sill: w.y + (balcony ? 0 : SILL_LIFT), head: w.y + HEAD_RISE };
  });
}

// Keep the opening empty behind the removable pane. Stone extends only to the jambs, sill and lintel.
function raggioFacade(m: CitySolids, outer: Point2[], home?: string): void {
  const bays = raggioBays(outer);
  for (const e of edgesOf(outer)) {
    const row = bays.filter(w => w.e.a === e.a);
    const point = (t: number, y: number) => { const [x, z] = onEdge(e, t); return [x, y, z]; };
    const stone = (l: number, r: number, lo: number, hi: number) =>
      m.face([point(l, lo), point(r, lo), point(r, hi), point(l, hi)], P.stone);
    for (const [a, b] of spansBetween(e.length, row.filter(w => w.storey === 0).map(w => w.at), BAY_HALF))
      stone(a, b, BASE, RAGGIO_CORNICE);
    for (const w of row) {
      const { at, sill, head, y, storey } = w, l = at - BAY_HALF, r = at + BAY_HALF, base = BASE + storey * STEP;
      stone(l, r, base, sill);
      stone(l, r, head, base + STEP);
      for (const t of [l, r]) band(m, e, sill, head - sill, .055, P.cornice, t - .025, t + .025);
      for (const h of [sill - .045, head]) band(m, e, h, .045, .06, P.cornice, l - .035, r + .035);
      if (home) m.figure(windowGlassFigure(home, w));
      m.face([point(l, sill), point(r, sill), point(r, head), point(l, head)], illuminated(P.glass, w.balcony || w.lit));
      if (home) m.figure(null);
      if (w.balcony) ironBalcony(m, e, at, BALCONY_W, y, w.depth, ROWS.slab);
    }
  }
}

export function drawRaggio(m: CitySolids, _map: CityMap, b: MapBuilding, home?: string): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  // 1. Rusticated base: courses of stone, tall round-headed arches of the bar and the hall.
  walls(m, outer, 0, BASE, P.rustic);
  raggioFacade(m, outer, home);
  cap(m, outer, PARAPET, P.slate, 0.9);
  const edges = edgesOf(outer, 1.2);
  for (const e of edgesOf(outer, 0.3)) {
    for (let y = metres(0.9); y < BASE - 0.2; y += metres(0.9)) band(m, e, y, 0.04, 0.03, P.stoneShade);
    band(m, e, BASE - 0.12, 0.16, 0.12, P.cornice);
    band(m, e, BASE + STEP - 0.08, 0.08, 0.06, P.cornice);
    band(m, e, BASE + 5 * STEP - 0.08, 0.08, 0.06, P.cornice);
    // The cornice on its brackets, the balustrade over it.
    band(m, e, RAGGIO_CORNICE - 0.3, 0.3, 0.32, P.cornice);
  }
  walls(m, outer, RAGGIO_CORNICE, PARAPET, P.stoneShade);
  for (const e of edges) {
    const arches = Math.max(1, Math.floor(e.length / 2.2));
    for (let i = 0; i < arches; i++)
      opening(m, e, { at: ((i + 0.5) * e.length) / arches, y: 0.1, width: Math.min(1.3, e.length / arches - 0.4), height: BASE - 0.55,
        head: "round", glass: illuminated(P.warmGlass, i % 2 === 0), frame: P.cornice, mullions: 1, transoms: 1 });
    // Pilasters between the bays of the two grand storeys.
    if (e.length > 4) for (let at = 1.1; at < e.length - 0.9; at += 2.2) pilaster(m, e, at, BASE + 5 * STEP, 2 * STEP - 0.3, 0.22, 0.08, P.stoneShade);
  }
  // 3. Over the rounded tip: a drum of pilasters and round windows, the slate dome, its lantern and finial.
  const tip = wedgeTip(outer), [cx, cz] = tip.at, r = Math.max(1, Math.min(metres(5), tip.width * 0.55));
  walls(m, polygon(cx, cz, r, 16), RAGGIO_CORNICE, DRUM_TOP, P.stone);
  walls(m, polygon(cx, cz, r + 0.08, 16), DRUM_TOP - 0.3, DRUM_TOP, P.cornice);
  for (const e of edgesOf(polygon(cx, cz, r, 16))) {
    opening(m, e, { at: e.length / 2, y: RAGGIO_CORNICE + 0.35, width: e.length * 0.42, height: DRUM_TOP - RAGGIO_CORNICE - 0.9,
      head: "round", glass: illuminated(P.glass, true), frame: P.cornice });
  }
  lathe(m, cx, cz, [[r + 0.08, DRUM_TOP], [r * 0.96, DRUM_TOP + metres(1.6)], [r * 0.78, DRUM_TOP + metres(3.2)],
    [r * 0.42, DOME_TOP - metres(0.6)], [r * 0.22, DOME_TOP]], 16, P.slate);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, p: Point2 = [cx + Math.cos(a) * r * 0.86, cz + Math.sin(a) * r * 0.86];
    m.box(p[0], DRUM_TOP, p[1], 0.1, metres(3.4), 0.1, P.zinc, a);
  }
  walls(m, polygon(cx, cz, r * 0.24, 8), DOME_TOP, LANTERN_TOP - metres(0.6), P.cornice);
  lathe(m, cx, cz, [[r * 0.3, LANTERN_TOP - metres(0.6)], [r * 0.16, LANTERN_TOP], [0, LANTERN_TOP + metres(0.3)]], 8, P.slateDark);
  m.box(cx, LANTERN_TOP + metres(0.3), cz, 0.06, metres(1.3), 0.06, P.iron);
  return RAGGIO_TOP;
}

// The marble hall with its stair and the bar behind the arches; upstairs, a flat's front room onto the balcony.
function raggioFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { layout } = frame, k = bodyScale(layout), [z0, z1] = layout.hall, [x0, x1] = layout.hallRun, mid = (z0 + z1) / 2;
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  const hall = citySolids();
  if (inside(x0 + 1.2 * k, mid)) hall.box(x0 + 1.2 * k, FLOOR_Y, mid, 1.6 * k, 1.05 * k, 0.6 * k, P.brickDark);
  for (let i = 0; i < 5; i++) if (inside(x1 - (1 + i * 0.3) * k, mid)) hall.box(x1 - (1 + i * 0.3) * k, FLOOR_Y, mid, 0.3 * k, (0.18 + i * 0.18) * k, 1.2 * k, P.cornice);
  const flat = citySolids();
  if (inside((x0 + x1) / 2, z0 + 0.3 * k)) flat.box((x0 + x1) / 2, FLOOR_Y, z0 + 0.3 * k, 2 * k, 0.9 * k, 0.5 * k, P.warmGlass);
  return [
    { faces: hall.faces, labels: [{ name: "Marble hall", at: [x1 - 1.4 * k, 0.8, mid] }] },
    { faces: flat.faces, labels: [{ name: "Landing", at: [(x0 + x1) / 2, 0.8, mid] }] },
  ];
}

// The cut lifts the facade. Keep its actual balcony rails and door frames on the exposed floor.
function balconyFloors(frame: PlaceFrame, outer: Point2[]): FloorFixtures[] {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  const outerLocal = outer.map(([x, z]): Point2 => [c * (x - frame.x) + s * (z - frame.z), c * (z - frame.z) - s * (x - frame.x)]);
  const bays = raggioBays(outerLocal);
  return frame.levels.slice(1).map((_, floor) => {
    const m = citySolids(), balconies: NonNullable<FloorFixtures["balconies"]> = [];
    if (!floor) for (const e of edgesOf(outerLocal)) band(m, e, .08, .32, .055, P.stone);
    if (floor) {
      const y = ROWS.from - BASE - .014;
      for (const e of edgesOf(outerLocal)) {
        const openings = bays.filter(w => w.storey === floor - 1 && w.e.a === e.a).map(w => w.at);
        const yaw = Math.atan2(e.u[1], e.u[0]);
        for (const [start, end] of spansBetween(e.length, openings, BAY_HALF + .01)) {
          const [x, z] = onEdge(e, (start + end) / 2);
          m.box(x, .08, z, end - start, .32, .055, P.stone, yaw);
        }
      }
      for (const { e, at, storey, balcony, depth } of bays) if (storey === floor - 1) {
        if (balcony) {
          balconies.push({ door: onEdge(e, at), out: e.n, depth, y });
          ironBalcony(m, e, at, BALCONY_W, y, depth, ROWS.slab);
        }
        const yaw = Math.atan2(e.u[1], e.u[0]);
        if (balcony) m.figure("balcony/frame");
        for (const d of [-BAY_HALF - .02, BAY_HALF + .02]) {
          const [x, z] = onEdge(e, at + d);
          m.box(x, .08, z, .045, .95, .06, P.cornice, yaw);
        }
        const [x, z] = onEdge(e, at);
        m.box(x, 1.03, z, .7, .055, .06, P.cornice, yaw);
        if (balcony) m.figure(null);
        m.box(x, .085, z, .64, y - .085 + (balcony ? 0 : SILL_LIFT), .12, P.stoneShade, yaw);
        if (!balcony) m.box(x, y + SILL_LIFT, z, .025, .61, .025, P.cornice, yaw);
      }
    }
    return { faces: m.faces, labels: [], balconies };
  });
}

const RAGGIO_SPARE = spareProgram([
  [["storage", "Porter's lodge"], ["cafe", "Bar"]],
  [["living", "Living comedor"], ["bedroom", "Dormitorio"], ["kitchen", "Cocina"]],
]);

export const PALACIO_RAGGIO: MapLandmark = {
  top: RAGGIO_TOP,
  noRoofName: true,
  draw: drawRaggio,
  balconies: (_map, b) => raggioBays(b.rings[0] ?? []).filter(w => w.balcony).flatMap(w => BALCONY_SPOTS.map(d => {
    const [x, z] = onEdge(w.e, w.at + d, w.depth * .51);
    return { at: [x, w.y, z] as [number, number, number], out: w.e.n };
  })),
  windows: (_map, b) => raggioBays(b.rings[0] ?? []).map(({ e, at, sill, head, storey, key }) => ({
    at: onEdge(e, at), u: e.u, n: e.n, y0: sill, y1: head, hw: BAY_HALF, storey, arch: false, share: 0, key, slide: false,
  })),
  // Its flats stand in the broad end of the wedge, a flat's length of it, each storey behind its row of French windows.
  home: (_map, b) => {
    const wing = wedgeWing(b.rings[0] ?? [], metres(FLAT));
    return { rings: [wing.ring], stairHall: wing.tip, fixtures: (frame) => balconyFloors(frame, b.rings[0]!), party: wing.party, axis: landmarkFrame(b.rings[0] ?? []).u,
      levels: [.34, ...Array.from({ length: STOREYS + 1 }, (_, i) => BASE + i * STEP)] };
  },
  plan(_map, b, own) {
    const f = landmarkFrame(b.rings[0] ?? []);
    return {
      floors: [[room("lobby", "Marble hall", 2), room("cafe", "Bar", 2)], own.flat().length ? own.flat() : [room("living", "Living comedor", 2)]],
      spare: RAGGIO_SPARE, storeys: 2, eave: metres(8.4), axis: f.u, hall: { width: 3, through: b.centre },
      finish: RAGGIO_FINISH, what: "Palacio Raggio, Gino Aloisi's academic apartment house on the Rivadavia wedge (1924)",
      fixtures: raggioFixtures,
    };
  },
};
