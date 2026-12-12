// Palacio Raggio (Avenida Rivadavia and Avenida Hipólito Yrigoyen, Gino Aloisi for José Raggio, finished 1924): an
// academic apartment house on the wedge where the two avenues meet, facing the narrow triangular plaza at its tip.
// Ground floor and seven storeys of French windows on iron balconies over a rusticated base, a cornice and a stone
// balustrade, and over the rounded tip a drum, a slate dome and a lantern: for years the tallest house of the quarter.
import { citySolids, illuminated, inFootprint, ringArea, type CitySolids, type FloorFixtures, type PlaceFrame, bodyScale } from "../../../shared/layout/index.ts";
import { subtractPolygon } from "./city-map-clip.ts";
import { band, cap, edgesOf, lathe, opening, pilaster, polygon, walls, landmarkFrame } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { FLOOR_Y, frenchBalconies, frenchPlaceWindows, frenchRows, metres, type FrenchRows } from "./buenos-aires-landmark-kit.ts";
import { spareProgram } from "./landmark-program.ts";
import { ALMAGRO_PALETTE as P, RAGGIO_FINISH } from "./skin-buenos-aires-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const BASE = metres(5.2), STEP = metres(3), STOREYS = 7, FLAT = 18;
export const RAGGIO_CORNICE = BASE + STOREYS * STEP;
const PARAPET = RAGGIO_CORNICE + metres(1.1);
const DRUM_TOP = RAGGIO_CORNICE + metres(4.4), DOME_TOP = DRUM_TOP + metres(5), LANTERN_TOP = DOME_TOP + metres(2.4);
export const RAGGIO_TOP = LANTERN_TOP + metres(1.6);
const ROWS: FrenchRows = { from: BASE + 0.25, storeys: STOREYS, step: STEP, bay: 1.35, frame: P.cornice, slab: P.stoneShade,
  balconies: (s) => (s === 0 || s === 4 || s === 6 ? "run" : "each") };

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
export function wedgeWing(ring: readonly Point2[], length: number): { ring: Point2[]; party: [Point2, Point2][] } {
  const f = landmarkFrame(ring), { out } = wedgeTip(ring), side = out[0] * f.u[0] + out[1] * f.u[1] > 0 ? 1 : -1;
  const past = (p: Point2): number => side * ((p[0] - f.cx) * f.u[0] + (p[1] - f.cz) * f.u[1]) + f.halfU - length;
  const kept: Point2[] = [], cut = new Set<Point2>();
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, da = past(a), db = past(b);
    if (da <= 0) kept.push(a);
    if (da * db < 0) {
      const at: Point2 = [a[0] + (b[0] - a[0]) * da / (da - db), a[1] + (b[1] - a[1]) * da / (da - db)];
      kept.push(at);
      cut.add(at);
    }
  });
  const party = kept.flatMap((a, i): [Point2, Point2][] => {
    const b = kept[(i + 1) % kept.length]!;
    return cut.has(a) && cut.has(b) ? [[a, b]] : [];
  });
  return { ring: kept, party };
}

export function drawRaggio(m: CitySolids, _map: CityMap, b: MapBuilding, home?: string): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  // 1. Rusticated base: courses of stone, tall round-headed arches of the bar and the hall.
  walls(m, outer, 0, BASE, P.rustic);
  walls(m, outer, BASE, RAGGIO_CORNICE, P.stone);
  // The household's flat is the broad end. The rounded tip is not in that plan, so it needs its own deck at each
  // storey. The flat, and the stair opening inside it, stay the interior's.
  const wing = wedgeWing(outer, metres(FLAT));
  const rest = subtractPolygon(outer, wing.ring);
  const mid = wing.ring.reduce((s, p) => [s[0] + p[0] / wing.ring.length, s[1] + p[1] / wing.ring.length] as Point2, [0, 0] as Point2);
  const outerArea = ringArea(outer);
  const decks = (rest.hole ? [rest.hole] : rest.pieces).filter((ring) => ring.length >= 3 && !inFootprint(mid, [ring]) && ringArea(ring) < outerArea * 0.85);
  for (let i = 0; i < STOREYS; i++) for (const ring of decks) cap(m, ring, BASE + i * STEP, P.stone);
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
  // 2. Seven storeys of French windows: a running balcony on the first, fifth and seventh, one a window elsewhere.
  frenchRows(m, outer, ROWS, edges, home);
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

const RAGGIO_SPARE = spareProgram([
  [["storage", "Porter's lodge"], ["cafe", "Bar"]],
  [["living", "Front room"], ["bedroom", "Bedroom"], ["kitchen", "Kitchen"]],
]);

export const PALACIO_RAGGIO: MapLandmark = {
  top: RAGGIO_TOP,
  noRoofName: true,
  draw: drawRaggio,
  balconies: (_map, b) => frenchBalconies(ROWS, edgesOf(b.rings[0] ?? [], 1.2)),
  windows: (_map, b) => frenchPlaceWindows(ROWS, edgesOf(b.rings[0] ?? [], 1.2)),
  // Its flats stand in the broad end of the wedge, a flat's length of it, each storey behind its row of French windows.
  home: (_map, b) => {
    const wing = wedgeWing(b.rings[0] ?? [], metres(FLAT));
    return { rings: [wing.ring], party: wing.party, axis: landmarkFrame(b.rings[0] ?? []).u,
      levels: [.34, ...Array.from({ length: STOREYS + 1 }, (_, i) => BASE + i * STEP)] };
  },
  plan(_map, b, own) {
    const f = landmarkFrame(b.rings[0] ?? []);
    return {
      floors: [[room("lobby", "Marble hall", 2), room("cafe", "Bar", 2)], own.flat().length ? own.flat() : [room("living", "Front room", 2)]],
      spare: RAGGIO_SPARE, storeys: 2, eave: metres(8.4), axis: f.u, hall: { width: 3, through: b.centre },
      finish: RAGGIO_FINISH, what: "Palacio Raggio, Gino Aloisi's academic apartment house on the Rivadavia wedge (1924)",
      fixtures: raggioFixtures,
    };
  },
};
