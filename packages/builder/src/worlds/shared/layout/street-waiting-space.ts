import type { Bounds } from "./scene-camera.ts";
import { citySurfaceIndex } from "./city-surfaces.ts";
import type { SurfaceIndex } from "./city-surfaces.ts";
import { sampledPath, StreetGraph } from "./street-paths-graph.ts";
import type { SampledPath, StreetNode } from "./street-paths-graph.ts";
import { corridor, parkingObstacles, rectangle } from "./street-parking-geometry.ts";
import type { ParkingObstacles } from "./street-parking-geometry.ts";
import type { Point3, RoadLeg } from "./street-turns.ts";
import type { MeshFace } from "./city-solids.ts";

// A parked-car bay: where it sits, which way it points and how big it is.
export interface WaitingBay { at: Point3; heading: number; length: number; width: number }
// A building as far as standing room is concerned. Parks (with a `stay`) are skipped.
export interface WaitingBuilding {
  x: number;
  z: number;
  stay?: Point3 | undefined;
  shell?: { width: number; depth: number; base: number } | undefined;
}
// The street paths a city offers: footways to stand beside, roads and rails to stay clear of.
export interface WaitingNetwork {
  walk: StreetGraph;
  road?: StreetGraph | undefined;
  track?: StreetGraph | undefined;
  parking?: ReadonlyMap<string, WaitingBay> | undefined;
}
// A built street scene, as far as waiting space needs it.
export interface WaitingCity {
  bounds: Bounds;
  mesh: { faces: readonly MeshFace[] };
  residentScale?: number | undefined;
  buildings?: ReadonlyMap<string, WaitingBuilding> | undefined;
  streetPaths: WaitingNetwork;
  transit?: { stations: ReadonlyMap<string, { at: Point3; walk: Point3 }> } | undefined;
}
// A signed stop: where people wait and where the vehicle stops.
export interface WaitingStop { walk: Point3; ride: Point3 }
// One standing place: where it is, and the walk to it.
export interface WaitingSlot { at: Point3; distance: number; path: SampledPath | null }

interface Candidate { from: Point3; at: Point3; x: number; z: number; cost: number }
interface Cell { i: number; j: number; at: Point3; previous: Cell | null }

const standing = new Set(["sidewalk", "pavement", "footpath", "courtyard", "park-path", "regional-road"]);
interface CachedGround { readonly bounds: Bounds; readonly length: number; readonly index: SurfaceIndex }
const ground = new WeakMap<object, CachedGround>();
const sameBounds = (a: Bounds, b: Bounds): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

/** Reuse a city surface index already built in steps (such as weather preparation) so waiting bays never re-index synchronously. */
export function shareWaitingSurface(city: Pick<WaitingCity, "bounds" | "mesh">, index: SurfaceIndex): void {
  ground.set(city.mesh, { bounds: city.bounds, length: city.mesh.faces.length, index });
}
const groundBuildings = new WeakMap<WaitingCity, readonly WaitingBuilding[]>();
const publicPaths = new WeakMap<StreetGraph, StreetGraph>();
const clearAisles = new WeakMap<WaitingCity, ParkingObstacles>();
const gap = (a: Point3, b: Point3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
const span = (a: Point3, b: Point3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function blocksPath(at: Point3, path: SampledPath | null, clearance: number): boolean {
  if (!path) return false;
  return path.legs.some(({ from: a, to: b }) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], lenSq = dx * dx + dz * dz;
    const t = lenSq ? Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[2] - a[2]) * dz) / lenSq)) : 0;
    return Math.hypot(at[0] - a[0] - t * dx, at[2] - a[2] - t * dz) < clearance;
  });
}

function offThroughPath(city: WaitingCity, at: Point3): boolean {
  let lanes = clearAisles.get(city);
  if (!lanes) {
    lanes = parkingObstacles();
    const scale = city.residentScale ?? 1, net = city.streetPaths;
    for (const edge of net.walk.edges) lanes.add(corridor(edge.from, edge.to, .65 * scale));
    for (const graph of [net.road, net.track]) for (const e of graph?.edges || [])
      lanes.add(corridor(e.from, e.to, .78 * scale));
    for (const p of net.parking?.values() || []) lanes.add(rectangle(p.at[0], p.at[2], Math.cos(p.heading),
      Math.sin(p.heading), p.length / 2 + .25 * scale, p.width / 2 + .25 * scale));
    clearAisles.set(city, lanes);
  }
  return !lanes.touches(rectangle(at[0], at[2], 1, 0, .01, .01));
}

function waitingPath(points: Point3[], at: Point3, network: StreetGraph): WaitingSlot {
  // A straight stretch needs only its ends. Keep public junctions so road
  // closures and other routes still meet the same physical walking nodes.
  const turns: Point3[] = [];
  for (const point of points) {
    const b = turns.at(-1), a = turns.at(-2);
    if (b && span(point, b) < .00001) continue;
    if (a && b && !network.nodeAt(b) && Math.abs(span(a, point) - span(a, b) - span(b, point)) < .00001) turns.pop();
    turns.push(point);
  }
  const legs: RoadLeg[] = [];
  for (let i = 1; i < turns.length; i++) {
    const from = turns[i - 1], to = turns[i];
    if (!from || !to) continue;
    const length = span(from, to);
    if (length > .00001) legs.push({ from, to, length, surface: "platform", mode: "walk" });
  }
  const path = sampledPath(legs);
  return { at, distance: path?.length || 0, path };
}

function footways(walk: StreetGraph): StreetGraph {
  let paths = publicPaths.get(walk);
  if (!paths) {
    paths = new StreetGraph();
    for (const e of walk.edges)
      if (standing.has(e.surface) || ["crossing", "bridge", "stairs", "pier", "alley"].includes(e.surface))
        paths.link(e.from, e.to, e.surface, e.section);
    publicPaths.set(walk, paths);
  }
  return paths;
}

// An awning can cover a walking surface. Inspect the floor and the clearance
// around a body underneath it, including benches, railings and ticket stands.
function waitingGround(city: WaitingCity, scale: number): (x: number, y: number, z: number) => Point3 | undefined {
  const cached = ground.get(city.mesh);
  let index = cached && cached.length === city.mesh.faces.length && sameBounds(cached.bounds, city.bounds) ? cached.index : undefined;
  if (!index) {
    index = citySurfaceIndex(city.bounds, city.mesh.faces);
    ground.set(city.mesh, { bounds: city.bounds, length: city.mesh.faces.length, index });
  }
  let buildings = groundBuildings.get(city);
  if (!buildings) groundBuildings.set(city, buildings = [...(city.buildings?.values() || [])].filter(b => !b.stay && b.shell));
  const surface = index;
  return (x, y, z) => {
    const margin = .19 * scale;
    for (const b of buildings) {
      if (b.shell && Math.abs(b.x - x) < b.shell.width / 2 + margin &&
        Math.abs(b.z - z) < b.shell.depth / 2 + margin && Math.abs(b.shell.base - y) < 1.1 * scale) return;
    }
    let floor: number | undefined;
    const probes: [number, number][] = [[0, 0], [-margin, 0], [margin, 0], [0, -margin], [0, margin]];
    for (const [dx, dz] of probes) {
      const top = surface.sample(x + dx, z + dz, false, y + 1.13 * scale);
      if (top < y - .18 * scale || top > y + .19 * scale) return;
      floor ??= top;
    }
    return floor === undefined ? undefined : [x, floor + .008 * scale, z];
  };
}

// Available standing bays beside connected public paths, ordered by walk distance.
// Expands in progressive distance shells so nearby bus stops never allocate and sort city-wide candidates.
const BAY_SHELLS = [24, 80, 240, Infinity] as const;

export function* publicWaitingBays(city: WaitingCity, near: Point3): Generator<Point3[], void, undefined> {
  const scale = city.residentScale ?? 1, pitch = .88 * scale, floor = waitingGround(city, scale);
  const surface = ground.get(city.mesh)!.index, pad = pitch + .2 * scale;
  const network = footways(city.streetPaths.walk), paths = network.paths(near);
  const edges = network.edges, visited = new Uint8Array(edges.length);
  let deferred: Candidate[] = [];
  for (const limit of BAY_SHELLS) {
    const batch: Candidate[] = [];
    const nextDeferred: Candidate[] = [];
    for (const c of deferred) {
      if (c.cost < limit) batch.push(c);
      else nextDeferred.push(c);
    }
    for (let idx = 0; idx < edges.length; idx++) {
      if (visited[idx]) continue;
      const edge = edges[idx]!;
      if (!standing.has(edge.surface)) { visited[idx] = 1; continue; }
      const minX = Math.min(edge.from[0], edge.to[0]) - pad, maxX = Math.max(edge.from[0], edge.to[0]) + pad;
      const minZ = Math.min(edge.from[2], edge.to[2]) - pad, maxZ = Math.max(edge.from[2], edge.to[2]) + pad;
      const minY = Math.min(edge.from[1], edge.to[1]) - .2 * scale, maxY = Math.max(edge.from[1], edge.to[1]) + .2 * scale;
      if (!surface.hasSurface(minX, maxX, minZ, maxZ, minY, maxY)) { visited[idx] = 1; continue; }
      const a = paths.distance(edge.from), b = paths.distance(edge.to);
      if (!Number.isFinite(a) || !Number.isFinite(b)) { visited[idx] = 1; continue; }
      const lo = Math.min(a, b);
      if (lo >= limit) continue;
      visited[idx] = 1;
      const from = a <= b ? edge.from : edge.to, to = a <= b ? edge.to : edge.from;
      const length = gap(from, to);
      if (length < pitch) continue;
      const dx = (to[0] - from[0]) / length, dz = (to[2] - from[2]) / length;
      const count = Math.floor(length / pitch);
      for (let n = 0; n < count; n++) {
        const m = (n + .5) * length / count;
        const t = m / length;
        const at: Point3 = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
        const cost = lo + m + pitch;
        const target = cost < limit ? batch : nextDeferred;
        for (const side of [-1, 1]) {
          const x = at[0] - dz * pitch * side, z = at[2] + dx * pitch * side;
          if (!surface.hasSurface(x - .2 * scale, x + .2 * scale, z - .2 * scale, z + .2 * scale, at[1] - .2 * scale, at[1] + .2 * scale)) continue;
          target.push({ from, at, x, z, cost });
        }
      }
    }
    deferred = nextDeferred;
    batch.sort((a, b) => a.cost - b.cost);
    for (const c of batch) {
      const at = floor(c.x, c.at[1], c.z);
      if (!at || !offThroughPath(city, at)) continue;
      const path = paths.to(c.from);
      if (!path) continue;
      yield [near, ...path.map(edge => edge.to), c.at, at];
    }
  }
}

// Start at the signed stop. Aisles remain open and short side branches lead
// to standing places on either side. All coordinates come from this city.
export function waitingSpace(city: WaitingCity, stop: WaitingStop, signed: readonly Point3[]):
  ((index: number) => WaitingSlot | undefined) | undefined {
  const scale = city.residentScale ?? 1, walk = city.streetPaths.walk;
  const origin = walk.nodeAt(stop.walk), root = stop.walk, width = gap(root, stop.ride);
  if (!origin || !width || !city.mesh || !city.bounds) return;
  const apron = [...origin.out].find(([node, e]: [StreetNode, { surface: string }]) => e.surface === "crossing" &&
    [...node.out.values()].some(edge => standing.has(edge.surface)));
  const onPavement = [...origin.out.values()].some(edge => standing.has(edge.surface));
  const entry = onPavement ? origin : apron?.[0];
  if (!entry) return;
  const nx = (root[0] - stop.ride[0]) / width, nz = (root[2] - stop.ride[2]) / width;
  const floor = waitingGround(city, scale), pitch = .88 * scale;
  const near = entry.at, base = near;
  const point = (u: number, v: number): Point3 => [base[0] + nz * u + nx * v, base[1], base[2] - nx * u + nz * v];
  const outsideFrontage = (p: Point3): boolean => {
    const inland = (p[0] - root[0]) * nx + (p[2] - root[2]) * nz;
    return inland < -.22 * scale || gap(p, near) > 9 * scale ||
      signed.some(other => other !== root && gap(other, root) > .01 && gap(other, p) < gap(root, p));
  };
  const visited = new Set(["0/0"]), pending: Cell[] = [], slots: WaitingSlot[] = [];
  const shelter = [...(city.transit?.stations.values() || [])].find(s => gap(s.walk, root) < .001);
  const first: Cell = { i: 0, j: 0, at: floor(...base) || near, previous: null };
  pending.push(first);
  const approach = [root, near, first.at];
  function insert(points: Point3[], checkAisles = false): void {
    const at = points.at(-1);
    if (!at || !offThroughPath(city, at) || gap(at, root) < .76 * scale || slots.some(slot => gap(slot.at, at) < .79 * scale)) return;
    const added = waitingPath(points, at, walk);
    if (checkAisles && slots.some(slot => blocksPath(at, slot.path, .65 * scale) || blocksPath(slot.at, added.path, .65 * scale))) return;
    slots.push(added);
  }
  const steps: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const node of pending) {
    for (const [di, dj] of steps) {
      const i = node.i + di, j = node.j + dj, key = i + "/" + j;
      if (visited.has(key) || Math.abs(j) > 3) continue;
      const p = point(i * pitch, j * pitch);
      if (outsideFrontage(p)) continue;
      const at = floor(...p);
      if (!at || !floor((at[0] + node.at[0]) / 2, base[1], (at[2] + node.at[2]) / 2)) continue;
      const next: Cell = { i, j, at, previous: node };
      visited.add(key);
      if (i % 3 === 0 || j === 0) pending.push(next);
      if (i % 3 !== 0 && j !== 0) {
        const tail: Point3[] = [];
        for (let step = next; step.previous; step = step.previous) tail.push(step.at);
        insert([...approach, ...tail.reverse()]);
      }
    }
  }
  const priority = (slot: WaitingSlot): number => slot.distance + (shelter ? gap(slot.at, shelter.at) * .45 : 0);
  slots.sort((a, b) => priority(a) - priority(b));

  // When the apron fills, use bays beside connected public footways. Keep the
  // marked crossing, the track and the through path clear for moving people.
  let overflow: Generator<Point3[], void, undefined> | undefined;
  return index => {
    while (slots.length <= index) {
      overflow ??= publicWaitingBays(city, near);
      const next = overflow.next();
      if (next.done) return;
      const at = next.value.at(-1);
      if (at && (at[0] - root[0]) * nx + (at[2] - root[2]) * nz >= -.22 * scale)
        insert([root, ...next.value], true);
    }
    return slots[index];
  };
}
