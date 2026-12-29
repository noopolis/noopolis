// Alleys to the places of AD 320 Rome whose door lies behind other houses: the shortest way from the nearest street round
// everything that stands, through the gaps between the lots. Where no gap is wide enough the alley takes one plain house, which
// keeps its slot as superseded. Runs after the streets are drawn; an alley is reconstructed and unnamed.
import type { P } from "./city-map-geometry.ts";
import { ARCADES } from "./city-map-bake-rome-clearways-data.ts";
import { QUIRINAL_DOORS } from "./city-map-bake-rome-quirinal-data.ts";
import { Ground } from "./city-map-bake-rome-infill.ts";
import { metres, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import type { RawCover, RawWay } from "./city-map-bake-rome-streets.ts";

export const ALLEY_WIDTH_M = 1.8;
/** The places behind other houses, by the name of their building or open ground. */
export const ALLEY_PLACES: readonly string[] = [
  "Pistrinum Argileti", "Thermae Traiani", "Horrea Portus Tiberini", "Saepta Julia", "Porticus Octaviae", "Excubitorium Cohortis VII Vigilum",
  "Cellae Vinariae Novae", "Balnea Ampelidis", "Mithraeum of the Baths of Caracalla", "Castra Cohortis IV Vigilum", "Basilica Hilariana",
  "Basilica Constantiniana", "Lateran Baptistery", "Lateran Works", "Thermae Severianae", "Temple of Tellus", "Domus of the Valerii",
  "Insula Vici Iugarii", "Insula Collis Oppii", "Domus of the Palatine Clerks", "Via Lata Courtyard Insula", "Transtiberim Commercial Insulae",
  "Insula Portuensis", "Domus Cilonis", "Domus Aventino", "Privata Traiani", "Domus Claudiana", "Insula Clivi Scauri", "Domus Carinarum",
  "Domus Cispia", "Basilica Ulpia", "Forum of Trajan", "Campus Codetanus",
  "Insula Viae Salariae Veteris",
];
/** Fields wide enough that the layout looks for their way in from the middle: the alley runs on this far (units) into them. */
const INTO: Readonly<Record<string, number>> = { "Campus Codetanus": 10 };
/** The last pier of an aqueduct stands half out of the end of its ground (units). */
const PIER_OUT = 0.5;
/** How far round a place (units) an alley may run. */
const REACH = 130;
/** Room from the middle of an alley to a wall: half its width, a hand's breadth and half a raster cell. */
const ROOM = metres(ALLEY_WIDTH_M / 2 + 0.25) + 0.25;
/** A step through a plain house counts as this many steps in the open. */
const THROUGH_HOUSE = 9;

/** The point one unit outside the door of a ring, straight out from its wall; `door` is in metres from the middle of the ring. */
function beforeDoor(ring: readonly P[], door: readonly [number, number]): P {
  const mean = (k: 0 | 1): number => ring.reduce((sum, p) => sum + p[k], 0) / ring.length, at: P = [mean(0) + metres(door[0]), mean(1) + metres(door[1])];
  let best = Infinity, out: P = at;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, off = ((at[0] - a[0]) * dz - (at[1] - a[1]) * dx) / length;
    const along = ((at[0] - a[0]) * dx + (at[1] - a[1]) * dz) / length, away = Math.hypot(off, Math.max(0, -along, along - length));
    if (away >= best) return;
    const side = Math.sign((mean(0) - a[0]) * dz - (mean(1) - a[1]) * dx) || 1;
    best = away; out = [at[0] - (side * dz) / length, at[1] + (side * dx) / length];
  });
  return out;
}

const plain = (b: RawBuilding): boolean => !b.name && (b.use === "house" || b.use === "shop" || b.use === "works");

/** Cells in the order of their cost, the cheapest first. */
class Queue {
  private readonly heap: [number, number][] = [];
  get size(): number { return this.heap.length; }
  push(cost: number, cell: number): void {
    const h = this.heap;
    let i = h.push([cost, cell]) - 1;
    while (i > 0 && h[(i - 1) >> 1]![0] > h[i]![0]) { const up = (i - 1) >> 1; [h[i], h[up]] = [h[up]!, h[i]!]; i = up; }
  }
  pop(): [number, number] {
    const h = this.heap, top = h[0]!, last = h.pop()!;
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, least = [l, l + 1].reduce((m, k) => (k < h.length && h[k]![0] < h[m]![0] ? k : m), i);
        if (least === i) break;
        [h[i], h[least]] = [h[least]!, h[i]!];
        i = least;
      }
    }
    return top;
  }
}

function alleyTo(ring: readonly P[], open: boolean, standing: readonly RawBuilding[], ways: readonly RawWay[], water: readonly P[][][], before?: P): RawWay | undefined {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const box = [Math.min(...xs) - REACH, Math.min(...zs) - REACH, Math.max(...xs) + REACH, Math.max(...zs) + REACH] as const;
  const near = (r: readonly P[]): boolean => r.some((p) => p[0] > box[0] && p[0] < box[2] && p[1] > box[1] && p[1] < box[3]);
  const hard = new Ground(...box), soft = new Ground(...box), street = new Ground(...box), own = new Ground(...box);
  for (const b of standing) if (b.rings[0] !== ring && near(b.rings[0]!)) (plain(b) ? soft : hard).take(b.rings[0]!);
  for (const b of standing) if (ARCADES.has(b.name ?? "") && near(b.rings[0]!)) hard.takeLine([...b.rings[0]!, b.rings[0]![0]!], PIER_OUT);
  for (const rings of water) if (near(rings[0]!)) hard.take(rings[0]!);
  for (const w of ways) if (near(w.points)) street.takeLine(w.points, 0.4);
  own.take(ring);
  for (const g of [hard, soft, street, own]) g.measure();
  const { cols, rows } = hard, cost = new Float64Array(cols * rows).fill(Infinity), from = new Int32Array(cols * rows).fill(-1), queue = new Queue();
  const inside = (cell: number): boolean => own.distance[cell] === 0;
  const atDoor = (cell: number): boolean => { const p = hard.at(cell % cols, Math.floor(cell / cols)); return !before || Math.hypot(p[0] - before[0], p[1] - before[1]) < 0.6; };
  // An open square is reached at its edge from outside, a building in front of its wall.
  cost.forEach((_, cell) => { const d = own.distance[cell]!; if (!inside(cell) && d > (open ? 0 : 0.6) && d < (open ? 0.8 : before ? 2 : 1.4) && (!before || d >= ROOM) && hard.distance[cell]! >= ROOM && atDoor(cell)) { cost[cell] = 0; queue.push(0, cell); } });
  const step = (cell: number): number => (hard.distance[cell]! < ROOM || inside(cell) || (before && own.distance[cell]! < ROOM) ? Infinity : soft.distance[cell]! < ROOM ? THROUGH_HOUSE : 1);
  let end = -1;
  while (queue.size) {
    const [c, cell] = queue.pop();
    if (c > cost[cell]!) continue;
    if (street.distance[cell]! === 0) { end = cell; break; }
    const i = cell % cols, j = Math.floor(cell / cols);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= cols || j + dj >= rows) continue;
      const next = (j + dj) * cols + i + di, total = c + Math.hypot(di, dj) * step(next);
      if (total < cost[next]!) { cost[next] = total; from[next] = cell; queue.push(total, next); }
    }
  }
  if (end < 0) return undefined;
  const cells: number[] = [];
  for (let cell = end; cell >= 0; cell = from[cell]!) cells.unshift(cell);
  const at = (cell: number): P => hard.at(cell % cols, Math.floor(cell / cols)), dear = (cell: number): boolean => step(cell) > 1;
  // Pulled straight: a corner is left out where the straight line crosses no wall the path goes round.
  const points: P[] = [at(cells[0]!)];
  for (let k = 0; k < cells.length - 1;) {
    let next = k + 1;
    for (let far = cells.length - 1; far > k + 1; far--) {
      const a = at(cells[k]!), b = at(cells[far]!), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25), line = Array.from({ length: n }, (_, s): number => hard.cellOf([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]));
      if (line.every((cell) => Number.isFinite(step(cell))) && line.filter(dear).length <= cells.slice(k, far).filter(dear).length) { next = far; break; }
    }
    k = next;
    points.push(at(cells[k]!));
  }
  if (before) points[0] = before;
  return { kind: "footway", widthM: ALLEY_WIDTH_M, points };
}

/** An alley, from the door out to the street, for every place of ALLEY_PLACES that is standing. */
export function doorAlleys(buildings: readonly RawBuilding[], covers: readonly RawCover[], ways: readonly RawWay[], water: readonly P[][][]): RawWay[] {
  const standing = buildings.filter((b) => !b.superseded), out: RawWay[] = [];
  for (const name of [...ALLEY_PLACES, ...Object.keys(QUIRINAL_DOORS)]) {
    const building = standing.find((b) => b.name === name), cover = building ? undefined : covers.find((c) => c.name === name && !c.ghost);
    const ring = (building ?? cover)?.rings[0];
    const door = QUIRINAL_DOORS[name], alley = ring && alleyTo(ring, !building, standing, [...ways, ...out], water, door && beforeDoor(ring, door));
    const into = INTO[name], first = alley?.points[0];
    if (into && ring && first) {
      const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length - first[0], z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length - first[1], k = into / Math.hypot(x, z);
      alley.points.unshift([first[0] + x * k, first[1] + z * k]);
    }
    if (alley) out.push(alley);
  }
  return out;
}

/** The spots nothing may be laid on: before the door of every place of the Quirinal, and before and behind its city gates. */
export function doorGround(buildings: readonly RawBuilding[]): P[] {
  return buildings.filter((b) => !b.superseded).flatMap((b): P[] => {
    const ring = b.rings[0]!, door = b.name ? QUIRINAL_DOORS[b.name] : undefined;
    if (door) return [beforeDoor(ring, door)];
    if (!b.name?.startsWith("Porta ") || ring.length !== 4) return [];
    // The two long faces of the gate.
    return [0, 2].map((i): P => [(ring[i]![0] + ring[i + 1]![0]) / 2, (ring[i]![1] + ring[i + 1]![1]) / 2]);
  });
}
