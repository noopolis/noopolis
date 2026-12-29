// Leads the drawn streets of AD 320 Rome clear of everything that stands: round the corners of buildings, square through the
// middle of gates, arches and aqueduct bays, narrower where the opening is narrower than the street. Runs after the house
// lots are laid; a house left standing in a street keeps its slot as superseded. The data is in -clearways-data.ts.
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { plantTree } from "../src/worlds/engines/street/layout/city-tree-plan.ts";
import { CITY_UNIT, MAP_QUANTUM } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { ARCADES, MOVED_BUILDINGS, MOVED_NODES, PASSAGES, REROUTES, TURNED, WALL_ENDS } from "./city-map-bake-rome-clearways-data.ts";
import { metres, rectRing, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import type { RawBarrier } from "./city-map-bake-rome-infill.ts";
import { inWater, nearWays } from "./city-map-bake-rome-fabric.ts";
import type { RawCover, RawWay } from "./city-map-bake-rome-streets.ts";

/** Room kept between a street in a gate and the piers on both sides, and in front of the gate. */
const SIDE_ROOM_M = 0.3;
/** Half the widest street: how far in front of a gate a street stands square to it. */
const WIDEST_HALF_M = 5;

const same = (a: P, b: P, within = 0.15): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < within;
const expect = <T extends { name?: string }>(item: T | undefined, name: string | undefined, index: number): T => {
  if (!item || (name && item.name !== name)) throw Error(`Rome clearways: ${name} is not at index ${index} but ${item?.name}.`);
  return item;
};

const centreOf = (ring: readonly P[]): P => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];

/** The gates turned square into their walls and the wall pieces cut back from the streets, every building at its old index. */
export function clearGates(buildings: readonly RawBuilding[]): RawBuilding[] {
  const out = [...buildings], added: RawBuilding[] = [];
  const has = (index: number): boolean => index < buildings.length;
  for (const t of TURNED.filter((g) => has(g.building))) {
    const b = expect(out[t.building], t.name, t.building), [x, z] = t.at ?? centreOf(b.rings[0]!);
    out[t.building] = { ...b, rings: [rectRing(x, z, t.w, t.d, t.deg)] };
  }
  for (const m of MOVED_BUILDINGS.filter((g) => has(g.building))) {
    const b = expect(out[m.building], m.name, m.building);
    out[m.building] = { ...b, rings: b.rings.map((ring) => ring.map(([x, z]): P => [x + m.by[0], z + m.by[1]])) };
  }
  for (const w of WALL_ENDS.filter((g) => has(g.building))) {
    const b = expect(out[w.building], w.name, w.building), ring = b.rings[0]!;
    const thickM = Math.min(...ring.map((p, i) => Math.hypot(p[0] - ring[(i + 1) % ring.length]![0], p[1] - ring[(i + 1) % ring.length]![1]))) * CITY_UNIT;
    const piece = (from: P, to: P): RawBuilding => ({
      ...b, rings: [rectRing((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, Math.hypot(to[0] - from[0], to[1] - from[1]) * CITY_UNIT, thickM, (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI)],
    });
    out[w.building] = piece(w.from, w.to);
    if (w.more) added.push(piece(...w.more));
  }
  return [...out, ...added];
}

/** A gate, arch or arcade in its own frame: u along it, v through it. */
interface Opening {
  centre: P; u: P; v: P;
  half: number; depth: number; approach: number;
  /** The clear opening nearest to `at` along the gate: its centre (units) and its clear width (metres). */
  near(at: number): readonly [number, number];
  arcade: boolean;
}

function openingOf(b: RawBuilding, near: Opening["near"], depthM: number, arcade: boolean, approachM = depthM + WIDEST_HALF_M + SIDE_ROOM_M): Opening {
  const ring = b.rings[0]!, a = ring[0]!, c = ring[1]!, d = ring[2]!;
  const long: P = Math.hypot(c[0] - a[0], c[1] - a[1]) > Math.hypot(d[0] - c[0], d[1] - c[1]) ? [c[0] - a[0], c[1] - a[1]] : [d[0] - c[0], d[1] - c[1]];
  const len = Math.hypot(long[0], long[1]), u: P = [long[0] / len, long[1] / len];
  return { centre: centreOf(ring), u, v: [-u[1], u[0]], half: len / 2, depth: metres(depthM), approach: metres(approachM), near, arcade };
}

function openings(buildings: readonly RawBuilding[]): Opening[] {
  const found = PASSAGES.map((g) => ({ ...g, building: g.building ?? buildings.findIndex((b) => b.name === g.name) }));
  const gates = found.filter((g) => g.building >= 0 && g.building < buildings.length).map((g) => openingOf(
    expect(buildings[g.building], g.name, g.building),
    (at) => g.openings.map(([c, w]) => [metres(c), w] as const).reduce((m, o) => (Math.abs(o[0] - at) < Math.abs(m[0] - at) ? o : m)),
    g.depthM, false, g.approachM === undefined ? undefined : g.depthM + g.approachM,
  ));
  const arcades = buildings.filter((b) => !b.superseded && ARCADES.has(b.name ?? "")).map((b) => {
    const ring = b.rings[0]!, sides = [0, 1].map((i) => Math.hypot(ring[i + 1]![0] - ring[i]![0], ring[i + 1]![1] - ring[i]![1]));
    const length = Math.max(...sides), bays = Math.max(8, Math.floor(length / metres(9.8))), step = length / bays;
    const middle = (at: number): number => (Math.max(0, Math.min(bays - 1, Math.floor((at + length / 2) / step))) + 0.5) * step - length / 2;
    return openingOf(b, (at) => [middle(at), step * CITY_UNIT - 2.3], Math.min(...sides) * CITY_UNIT * 0.5, true);
  });
  return [...gates, ...arcades];
}

const local = (o: Opening, p: P): P => [(p[0] - o.centre[0]) * o.u[0] + (p[1] - o.centre[1]) * o.u[1], (p[0] - o.centre[0]) * o.v[0] + (p[1] - o.centre[1]) * o.v[1]];
const world = (o: Opening, u: number, v: number): P => [o.centre[0] + u * o.u[0] + v * o.v[0], o.centre[1] + u * o.u[1] + v * o.v[1]];

/** How much further out than its straight way in a street leaves its old line for a gate. */
const KEEP_LINE = metres(5);
/** The point `distance` from `from` on the way to `to`; none when `to` is nearer. */
const towards = (from: P, to: P, distance: number): P[] => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return length > distance + 1 ? [[from[0] + ((to[0] - from[0]) * distance) / length, from[1] + ((to[1] - from[1]) * distance) / length]] : [];
};

/** Streets moved off walls (MOVED_NODES, REROUTES) and led square through every gate. The lane through a gate has no pavements
 *  ("service": people share it with the carts); it and the far half of the street are appended. */
export function clearWays(ways: readonly RawWay[], buildings: readonly RawBuilding[]): RawWay[] {
  const moved = ways.map((w): RawWay => ({ ...w, points: w.points.map((p) => MOVED_NODES.find(([from]) => same(from, p))?.[1] ?? p) }));
  for (const r of REROUTES) {
    if (r.way >= moved.length) continue;
    const w = expect(moved[r.way], r.name, r.way);
    moved[r.way] = { ...w, points: [...w.points.slice(0, r.from), ...r.points, ...w.points.slice(r.to + 1)] };
  }
  const gates = openings(buildings), added: RawWay[] = [];
  const ends = new Map<Opening, { way: RawWay; at: P; side: number }[]>(), crossed = new Set<Opening>();
  const out = moved.map((way): RawWay => {
    const widthM = way.widthM ?? 7;
    // Streets of Esquiline Part B already cross the arcades square.
    const list = gates.filter((g) => !(g.arcade && way.esquilineB));
    const inside = (p: P, g: Opening): boolean => { const [u, v] = local(g, p); return !g.arcade && Math.abs(u) <= g.half && Math.abs(v) <= g.approach; };
    const last = way.points.length - 1;
    /** The nearest place on the old line where a street can turn off to stand square before a gate: none beside the gate or close to another. */
    const guide = (gate: Opening, pass: P, to: P): P[] => Array.from({ length: 24 }, (_, k) => towards(pass, to, gate.approach + KEEP_LINE + k)).find(([p]) => p && Math.abs(local(gate, p)[1]) >= gate.approach &&
      !list.some((g) => { const [u, v] = local(g, p); return g !== gate && Math.abs(u) <= g.half && Math.abs(v) <= g.approach + KEEP_LINE; })) ?? [];
    // A bend inside a gate is left out, and the street goes through that gate wherever the straight line would pass.
    const bentIn = new Set(list.filter((g) => way.points.some((p, i) => i > 0 && i < last && inside(p, g))));
    let points = way.points.flatMap((p, i): P[] => {
      const gate = i > 0 && i < last ? list.find((g) => inside(p, g)) : undefined;
      return gate ? [way.points[i - 1]!, way.points[i + 1]!].flatMap((q) => guide(gate, p, q)) : [p];
    });
    // A street that begins or ends in a gate stops square in front of it, on its own side.
    for (const reverse of [false, true]) {
      const line = reverse ? [...points].reverse() : [...points], gate = list.find((g) => inside(line[0]!, g) && Math.abs(local(g, line[0]!)[1]) <= g.depth);
      if (gate && line.length > 1) {
        const side = Math.sign(local(gate, line[1]!)[1]) || 1, met = ends.get(gate) ?? [], [u] = gate.near(local(gate, met[0]?.at ?? line[1]!)[0]);
        line.splice(0, 1, world(gate, u, side * gate.approach), ...guide(gate, line[0]!, line[1]!));
        ends.set(gate, [...met, { way, at: line[0]!, side }]);
        points = reverse ? line.reverse() : line;
      }
    }
    const crossings = (a: P, b: P): { gate: Opening; t: number; u: number; side: number }[] => list.flatMap((gate) => {
      const [ua, va] = local(gate, a), [ub, vb] = local(gate, b);
      if (va * vb >= 0) return [];
      const t = va / (va - vb), u = ua + (ub - ua) * t;
      return bentIn.has(gate) || Math.abs(u) <= gate.half + metres(2) ? [{ gate, t, u, side: Math.sign(va) }] : [];
    }).sort((p, q) => p.t - q.t);
    // The street keeps its old line, and the houses their fronts, until close before the gate.
    points = points.flatMap((a, i): P[] => {
      const b = points[i + 1], hits = b ? crossings(a, b) : [], first = hits[0], final = hits.at(-1);
      return b && first && final ? [a, ...guide(first.gate, world(first.gate, first.u, 0), a), ...guide(final.gate, world(final.gate, final.u, 0), b)] : [a];
    });
    const pieces: { points: P[]; widthM: number; kind?: "service" }[] = [{ points: [points[0]!], widthM }];
    let previous: { gate: Opening; middle: P; short: P } | undefined;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!, b = points[i + 1]!;
      const hits = crossings(a, b);
      for (const { gate, u, side } of hits) {
        crossed.add(gate);
        const [c, clearM] = gate.near(u), middle = world(gate, c, 0), into = world(gate, c, side * gate.approach), outOf = world(gate, c, -side * gate.approach);
        const current = pieces.at(-1)!;
        const throatM = Math.min(widthM, clearM - 2 * SIDE_ROOM_M), short = gate.depth + metres(throatM / 2 + SIDE_ROOM_M);
        const throat = pieces.at(-2);
        if (previous && throat && current.points.length === 1 && Math.hypot(middle[0] - previous.middle[0], middle[1] - previous.middle[1]) < gate.approach + previous.gate.approach + metres(8)) {
          // Two gates close behind each other share one narrow stretch.
          throat.points.splice(-1, 1, previous.short, world(gate, c, side * short), outOf);
          throat.widthM = Math.min(throat.widthM, throatM);
          current.points = [outOf];
        } else {
          current.points.push(into);
          pieces.push({ points: [into, outOf], widthM: throatM, kind: "service" }, { points: [outOf], widthM });
        }
        previous = { gate, middle, short: world(gate, c, -side * short) };
      }
      pieces.at(-1)!.points.push(b);
    }
    added.push(...pieces.slice(1).map((p): RawWay => ({ ...way, ...p })));
    return { ...way, points: pieces[0]!.points };
  });
  // Two streets that only meet in a gate: one stretch through it joins them.
  for (const [gate, list] of ends) {
    const near = list.find((e) => e.side > 0), far = list.find((e) => e.side < 0);
    if (crossed.has(gate) || !(near ?? far)) continue;
    const from = (near ?? far)!, [u, clearM] = gate.near(local(gate, from.at)[0]);
    added.push({ ...from.way, kind: "service", widthM: Math.min(from.way.widthM ?? 7, clearM - 2 * SIDE_ROOM_M), points: [world(gate, u, gate.approach), world(gate, u, -gate.approach)] });
  }
  return [...out, ...added];
}

const toSegment = (p: P, a: P, b: P): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
};

/** Whether a point lies on the carriageway of a street. */
export const onStreet = (p: P, ways: readonly RawWay[]): boolean =>
  ways.some((w) => w.points.some((q, i) => i > 0 && toSegment(p, w.points[i - 1]!, q) < metres((w.widthM ?? 7) / 2) + 0.1));

/** Marks every plain house whose wall stands in a drawn street, or in a turned gate or moved wall, as superseded. */
export function supersedeInStreets(buildings: readonly RawBuilding[], ways: readonly RawWay[], changed: ReadonlySet<RawBuilding>, overlap: (a: P[][], b: P[][]) => number): RawBuilding[] {
  return buildings.map((b) => {
    if (b.superseded || b.name || changed.has(b) || (b.use !== "house" && b.use !== "shop" && b.use !== "works")) return b;
    const ring = b.rings[0]!, [mx, mz] = centreOf(ring), reach = Math.max(...ring.map((p) => Math.hypot(p[0] - mx, p[1] - mz)));
    const blocked = ways.some((w) => {
      const half = metres((w.widthM ?? 7) / 2) + 0.1;
      return w.points.some((q, i) => {
        const a = w.points[i - 1];
        if (!a || toSegment([mx, mz], a, q) > reach + half) return false;
        const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / 0.5));
        return ring.some((c, k) => toSegment(c, a, q) < half || Array.from({ length: steps + 1 }, (_, s): P => [a[0] + ((q[0] - a[0]) * s) / steps, a[1] + ((q[1] - a[1]) * s) / steps])
          .some((p) => toSegment(p, c, ring[(k + 1) % ring.length]!) < half));
      });
    }) || [...changed].some((c) => overlap(b.rings, c.rings) > 0.0005);
    return blocked ? { ...b, superseded: true } : b;
  });
}

/** The lanes with both ends, or only the far one, led onto the streets they meet: onto a node close by, else onto a node added there in the street's own line. */
export function joinLanes(ways: readonly RawWay[], lanes: readonly RawWay[], ends: "both" | "far" = "both", within = 3): RawWay[] {
  const out = ways.map((w): RawWay => ({ ...w, points: [...w.points] }));
  const meet = (p: P): P => {
    const node = out.flatMap((w) => w.points).find((q) => same(p, q, 1));
    if (node) return node;
    let best = within, at: { way: RawWay; before: number; q: P } | undefined;
    for (const way of out) way.points.forEach((b, i) => {
      const a = way.points[i - 1];
      if (!a || toSegment(p, a, b) >= best) return;
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = toSegment(p, a, b);
      at = { way, before: i, q: [a[0] + dx * t, a[1] + dz * t] };
    });
    at?.way.points.splice(at.before, 0, at.q);
    return at?.q ?? p;
  };
  for (const lane of lanes) out.push({ ...lane, points: lane.points.map((p, i) => ((i === 0 && ends === "both") || i === lane.points.length - 1 ? meet(p) : p)) });
  return out;
}

/** How far the crown of the tree the city draws at a point reaches from its trunk (a tree's size follows from its place), with a hand's breadth to spare. */
function crownReach(at: P): number {
  const tree = plantTree({ city: "rome", trees: [at] } as unknown as CityMap, 0);
  return tree.height * (tree.width / 2 + Math.hypot(...tree.lean)) + metres(0.3);
}

/** How far a trunk stays from a garden wall. */
const TRUNK_CLEAR = metres(0.9);

/** Moves every tree whose crown would pass through a house wall or a roof, or whose trunk would stand in a garden wall, to the nearest free ground of its own garden; one that finds none is left out. */
export function clearCrowns(trees: readonly P[], buildings: readonly RawBuilding[], covers: readonly RawCover[], ways: readonly RawWay[], water: readonly P[][][],
  walls: readonly RawBarrier[]): P[] {
  const quantised = ([x, z]: P): P => [Math.round(x * MAP_QUANTUM) / MAP_QUANTUM, Math.round(z * MAP_QUANTUM) / MAP_QUANTUM];
  const standing = buildings.filter((b) => !b.superseded).map((b) => {
    const ring = b.rings[0]!, [x, z] = centreOf(ring);
    return { ring, x, z, reach: Math.max(...ring.map((p) => Math.hypot(p[0] - x, p[1] - z))) };
  });
  const clear = (at: P): boolean => {
    const reach = crownReach(at);
    if (walls.some(({ points }) => points.some((b, i) => i > 0 && toSegment(at, points[i - 1]!, b) < TRUNK_CLEAR))) return false;
    return !standing.some((b) => Math.hypot(at[0] - b.x, at[1] - b.z) < b.reach + reach &&
      (pointInPolygon(at, b.ring) || b.ring.some((p, i) => toSegment(at, p, b.ring[(i + 1) % b.ring.length]!) < reach)));
  };
  const gardens = covers.filter((c) => !c.ghost && (c.kind === "garden" || c.kind === "trees")).map((c) => c.rings[0]!);
  const out = trees.map((at): P | undefined => (clear(quantised(at)) ? at : undefined));
  trees.forEach((from, i) => {
    if (out[i]) return;
    const garden = gardens.filter((ring) => pointInPolygon(from, ring));
    for (let radius = 0.8; radius <= 8 && !out[i]; radius += 0.8) {
      for (let k = 0; k < 16 && !out[i]; k++) {
        const at = quantised([from[0] + radius * Math.cos((k * Math.PI) / 8), from[1] + radius * Math.sin((k * Math.PI) / 8)]);
        if (garden.some((ring) => pointInPolygon(at, ring)) && clear(at) && !inWater([at], water) && !nearWays([at], ways, 1.4) &&
          !out.some((t) => t && Math.hypot(t[0] - at[0], t[1] - at[1]) < 2.5)) out[i] = at;
      }
    }
  });
  return out.filter((t) => t !== undefined);
}
