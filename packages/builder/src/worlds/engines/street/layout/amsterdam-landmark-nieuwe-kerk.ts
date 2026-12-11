// The Nieuwe Kerk on the Dam, drawn from its mapped parts: a late Gothic cross church in brick and sandstone. Its nave
// and transept stand high under steep slate roofs over the low aisles and chapels, the choir closes the east end in a
// ring of chapels, every wall is set with pointed windows of stone tracery between stepped buttresses, each tall gable
// end holds one great traceried window under a stone pinnacle, two stair turrets flank the west front with its door,
// and a slender lead turret (a dakruiter) rises from the crossing in place of the tower that was never finished.
import { illuminated, type CitySolids, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import { band, buttress, centreOf, colonnade, edgesOf, lathe, onEdge, opening, portal, type Edge } from "./amsterdam-landmark-kit.ts";
import { drawMass, mappedRoof, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";
import { NIEUWE_KERK_LOOK as LOOK } from "./skin-amsterdam-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;
// The crossing turret's lantern and spire over the ridges, and a part as small as a stair turret.
const LANTERN = metres(6), SPIRE = metres(13), TURRET = 2;

/** The church's parts: the high nave and transept (largest gabled first), the stair turrets and the rest. */
export function nieuweKerkParts(map: CityMap, b: MapBuilding): { high: MapBuilding[]; turrets: MapBuilding[]; low: MapBuilding[] } {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b], top = Math.max(...pieces.map((p) => p.top));
  const turrets = pieces.filter((p) => ringArea(p.rings[0] ?? []) < TURRET);
  const high = pieces.filter((p) => p.roof === "gabled" && p.top > top - .5 && !turrets.includes(p))
    .sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []));
  return { high, turrets, low: pieces.filter((p) => !turrets.includes(p) && !high.includes(p)) };
}

const tall = (piece: MapBuilding): boolean => piece.top > 10;

const style: MassStyle = {
  roof: (piece) => mappedRoof(piece, tall(piece) ? 1.05 : .8, tall(piece) ? metres(16) : 1.6),
  wall: () => LOOK.brick, roofColor: () => LOOK.slate, ridge: LOOK.trim,
  dress(m, e, from, to, piece, gable) {
    band(m, e, to - .2, .2, .14, LOOK.stone);
    if (from < .3) band(m, e, .9, .14, .1, LOOK.stone);
    if (gable && e.length > 3 && tall(piece)) return greatGable(m, e, from, to, piece);
    const bays = Math.max(1, Math.round(e.length / metres(6.5))), bay = e.length / bays, sill = from + Math.max(.8, (to - from) * .2);
    for (let i = 0; i <= bays; i++) if (e.length > 2.5 && (i > 0 && i < bays || e.length > 5)) buttress(m, e, i * bay, from, to, LOOK.brick, LOOK.stone);
    if (to - sill < 1.4) return;
    for (let i = 0; i < bays; i++)
      opening(m, e, { at: (i + .5) * bay, y: sill, width: Math.min(metres(3.4), bay * .5), height: to - sill - .45, head: "pointed",
        glass: illuminated(LOOK.glass, (i + piece.index) % 3 === 0), frame: LOOK.stone, mullions: 2, transoms: 1, tracery: true });
  },
};

// A transept or nave end: a great window of five lights rising into the gable, corner buttresses, a pinnacle on top.
function greatGable(m: CitySolids, e: Edge, from: number, to: number, piece: MapBuilding): void {
  const rise = piece.top - to, sill = from + metres(4);
  for (const at of [.3, e.length - .3]) buttress(m, e, at, from, to + rise * .2, LOOK.brick, LOOK.stone, .42);
  opening(m, e, { at: e.length / 2, y: sill, width: Math.min(e.length * .55, metres(8)), height: to - sill + rise * .45, head: "pointed",
    glass: illuminated(LOOK.glass, piece.index % 2 === 0), frame: LOOK.stone, mullions: 4, transoms: 3, tracery: true, arcSteps: 8 });
  for (const y of [to + rise * .55, to + rise * .7]) {
    const half = e.length / 2 * (1 - (y - to) / rise);
    band(m, e, y, .14, .1, LOOK.stone, e.length / 2 - half * .9, e.length / 2 + half * .9);
  }
  const [x, z] = onEdge(e, e.length / 2, .05);
  lathe(m, x, z, [[.22, piece.top - .2], [.22, piece.top + .3], [.12, piece.top + .4], [0, piece.top + 1.4]], 4, LOOK.stone, Math.PI / 4);
}

// The west front's door, between the stair turrets, on the wall of the nave's end the turrets stand nearest.
function westDoor(m: CitySolids, nave: MapBuilding, turrets: readonly MapBuilding[]): void {
  if (!turrets.length) return;
  const [tx, tz] = turrets.map((t) => centreOf(t.rings[0] ?? [])).reduce(([ax, az], [bx, bz]) => [ax + bx / turrets.length, az + bz / turrets.length], [0, 0]);
  const near = (e: Edge): number => Math.hypot((e.a[0] + e.b[0]) / 2 - tx, (e.a[1] + e.b[1]) / 2 - tz);
  const front = edgesOf(nave.rings[0] ?? [], 1).sort((p, q) => near(p) - near(q))[0];
  if (front) portal(m, front, front.length / 2, 0, metres(3.2), metres(5.5), LOOK.stone, LOOK.door, "pointed");
}

// Where the nave's and the transept's ridges cross.
function crossing(nave: MapBuilding, transept: MapBuilding): Point2 {
  const a = centreOf(nave.rings[0] ?? []), u = orientedBox(nave.rings[0] ?? []).u, c = centreOf(transept.rings[0] ?? []), v = orientedBox(transept.rings[0] ?? []).u;
  const det = u[0] * -v[1] + v[0] * u[1];
  if (Math.abs(det) < 1e-3) return a;
  const t = ((c[0] - a[0]) * -v[1] + v[0] * (c[1] - a[1])) / det;
  return [a[0] + u[0] * t, a[1] + u[1] * t];
}

/** The church and its turrets. Returns the crossing turret's tip. */
export function drawNieuweKerk(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { high, turrets, low } = nieuweKerkParts(map, b);
  drawMass(m, [...high, ...low], style);
  for (const t of turrets) {
    const [x, z] = centreOf(t.rings[0] ?? []), r = Math.sqrt(ringArea(t.rings[0] ?? []) / 2.83) * 1.1, wall = t.top - metres(4);
    lathe(m, x, z, [[r, 0], [r, wall]], 8, LOOK.brick, Math.PI / 8);
    for (const y of [wall * .4, wall * .75]) lathe(m, x, z, [[r * 1.06, y], [r * 1.06, y + .15]], 8, LOOK.stone, Math.PI / 8);
    lathe(m, x, z, [[r * 1.12, wall], [r * 1.12, wall + .2], [r * .9, wall + .2], [0, t.top + metres(2)]], 8, LOOK.lead, Math.PI / 8);
  }
  const nave = high[0];
  if (!nave) return Math.max(...low.map((p) => p.top));
  const along = orientedBox(nave.rings[0] ?? []).u, axis = (p: MapBuilding): Point2 => orientedBox(p.rings[0] ?? []).u;
  const transept = high.find((p) => p !== nave && Math.abs(axis(p)[0] * along[0] + axis(p)[1] * along[1]) < .5);
  westDoor(m, nave, turrets);
  const [x, z] = transept ? crossing(nave, transept) : centreOf(nave.rings[0] ?? []), y = nave.top - .3, r = metres(1.5);
  // The dakruiter: an octagonal lead base astride the ridges, an open lantern, a cornice and the needle with its vane.
  lathe(m, x, z, [[r * 1.15, y - .6], [r * 1.15, y + .5], [r * 1.25, y + .65]], 8, LOOK.lead, Math.PI / 8);
  colonnade(m, x, z, r, 8, y + .65, LANTERN - .9, .14, LOOK.lead, Math.PI / 8);
  lathe(m, x, z, [[r * .55, y + .65], [r * .55, y + LANTERN - .25]], 8, "#2e3236", Math.PI / 8);
  lathe(m, x, z, [[r * 1.2, y + LANTERN - .25], [r * 1.2, y + LANTERN], [r * .8, y + LANTERN + .25]], 8, LOOK.trim, Math.PI / 8);
  const tip = y + LANTERN + SPIRE;
  lathe(m, x, z, [[r * .8, y + LANTERN + .25], [r * .35, y + LANTERN + SPIRE * .3], [.03, tip]], 8, LOOK.lead, Math.PI / 8);
  lathe(m, x, z, [[0, tip - .1], [.16, tip + .05], [0, tip + .25]], 6, LOOK.gold);
  return tip + .3;
}
