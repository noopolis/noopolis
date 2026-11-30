// @ts-nocheck
import { citySurfaceIndex } from "../layout/city-surfaces.ts";
import { sampledPath, StreetGraph } from "../layout/street-paths-graph.ts";
import { corridor, parkingObstacles, rectangle } from "../layout/street-parking-geometry.ts";

const standing = new Set(["sidewalk", "pavement", "footpath", "courtyard", "park-path", "regional-road"]);
const ground = new WeakMap();
const publicPaths = new WeakMap();
const clearAisles = new WeakMap();
const gap = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const span = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function offThroughPath(city, at) {
  if (!clearAisles.has(city)) {
    const lanes = parkingObstacles(), scale = city.residentScale ?? 1, net = city.streetPaths;
    for (const edge of net.walk.edges) lanes.add(corridor(edge.from, edge.to, .65 * scale));
    for (const graph of [net.road, net.track]) for (const e of graph?.edges || [])
      lanes.add(corridor(e.from, e.to, .78 * scale));
    for (const p of net.parking?.values() || []) lanes.add(rectangle(p.at[0], p.at[2], Math.cos(p.heading),
      Math.sin(p.heading), p.length / 2 + .25 * scale, p.width / 2 + .25 * scale));
    clearAisles.set(city, lanes);
  }
  return !clearAisles.get(city).touches(rectangle(at[0], at[2], 1, 0, .01, .01));
}

function waitingPath(points, network) {
  // A straight stretch needs only its ends. Keep public junctions so road
  // closures and other routes still meet the same physical walking nodes.
  const turns = [];
  for (const point of points) {
    const b = turns.at(-1), a = turns.at(-2);
    if (b && span(point, b) < .00001) continue;
    if (a && !network.nodeAt(b) && Math.abs(span(a, point) - span(a, b) - span(b, point)) < .00001) turns.pop();
    turns.push(point);
  }
  const legs = [];
  for (let i = 1; i < turns.length; i++) {
    const from = turns[i - 1], to = turns[i], length = span(from, to);
    if (length > .00001) legs.push({ from, to, length, surface: "platform", mode: "walk" });
  }
  const path = sampledPath(legs);
  return { at: points.at(-1), distance: path?.length || 0, path };
}

function footways(walk) {
  if (!publicPaths.has(walk)) {
    const paths = new StreetGraph();
    for (const e of walk.edges)
      if (standing.has(e.surface) || ["crossing", "bridge", "stairs", "pier"].includes(e.surface))
        paths.link(e.from, e.to, e.surface, e.section);
    publicPaths.set(walk, paths);
  }
  return publicPaths.get(walk);
}

// An awning can cover a walking surface. Inspect the floor and the clearance
// around a body underneath it, including benches, railings and ticket stands.
function waitingGround(city, scale) {
  if (!ground.has(city)) ground.set(city, citySurfaceIndex(city.bounds, city.mesh.faces));
  const index = ground.get(city), buildings = [...(city.buildings?.values() || [])].filter(b => !b.stay && b.shell);
  return (x, y, z) => {
    const margin = .19 * scale;
    if (buildings.some(b => Math.abs(b.x - x) < b.shell.width / 2 + margin &&
      Math.abs(b.z - z) < b.shell.depth / 2 + margin && Math.abs(b.shell.base - y) < 1.1 * scale)) return;
    let floor;
    for (const [dx, dz] of [[0, 0], [-margin, 0], [margin, 0], [0, -margin], [0, margin]]) {
      const top = index.sample(x + dx, z + dz, false, y + 1.13 * scale);
      if (top < y - .18 * scale || top > y + .19 * scale) return;
      floor ??= top;
    }
    return [x, floor + .008 * scale, z];
  };
}

// Available standing bays beside connected public paths, ordered by walk distance.
export function* publicWaitingBays(city, near) {
  const scale = city.residentScale ?? 1, pitch = .88 * scale, floor = waitingGround(city, scale);
  const network = footways(city.streetPaths.walk), paths = network.paths(near), candidates = [];
  for (const edge of network.edges) {
    if (!standing.has(edge.surface)) continue;
    const a = paths.distance(edge.from), b = paths.distance(edge.to);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const from = a <= b ? edge.from : edge.to, to = a <= b ? edge.to : edge.from;
    const length = gap(from, to);
    if (length < pitch) continue;
    const dx = (to[0] - from[0]) / length, dz = (to[2] - from[2]) / length;
    const count = Math.floor(length / pitch);
    for (let n = 0; n < count; n++) {
      const m = (n + .5) * length / count, at = from.map((v, k) => v + (to[k] - v) * m / length);
      for (const side of [-1, 1]) {
        const x = at[0] - dz * pitch * side, z = at[2] + dx * pitch * side;
        candidates.push({ from, at, x, z, cost: Math.min(a, b) + m + pitch });
      }
    }
  }
  candidates.sort((a, b) => a.cost - b.cost);
  for (const c of candidates) {
    const at = floor(c.x, c.at[1], c.z);
    if (!at || !offThroughPath(city, at)) continue;
    const path = paths.to(c.from);
    yield [near, ...path.map(edge => edge.to), c.at, at];
  }
}

// Start at the signed stop. Aisles remain open and short side branches lead
// to standing places on either side. All coordinates come from this city.
export function waitingSpace(city, stop, signed) {
  const scale = city.residentScale ?? 1, walk = city.streetPaths.walk;
  const origin = walk.nodeAt(stop.walk), root = stop.walk, width = gap(root, stop.ride);
  if (!origin || !width || !city.mesh || !city.bounds) return;
  const apron = [...origin.out].find(([node, e]) => e.surface === "crossing" &&
    [...node.out.values()].some(edge => standing.has(edge.surface)));
  const onPavement = [...origin.out.values()].some(edge => standing.has(edge.surface));
  const entry = onPavement ? origin : apron?.[0];
  if (!entry) return;
  const nx = (root[0] - stop.ride[0]) / width, nz = (root[2] - stop.ride[2]) / width;
  const floor = waitingGround(city, scale), pitch = .88 * scale;
  const near = entry.at, base = near;
  const point = (u, v) => [base[0] + nz * u + nx * v, base[1], base[2] - nx * u + nz * v];
  const outsideFrontage = p => {
    const inland = (p[0] - root[0]) * nx + (p[2] - root[2]) * nz;
    return inland < -.22 * scale || gap(p, near) > 9 * scale ||
      signed.some(other => other !== root && gap(other, root) > .01 && gap(other, p) < gap(root, p));
  };
  const visited = new Set(["0/0"]), pending = [], slots = [];
  const shelter = [...(city.transit?.stations.values() || [])].find(s => gap(s.walk, root) < .001);
  const first = { i: 0, j: 0, at: floor(...base) || near, previous: null };
  pending.push(first);
  const approach = [root, near, first.at];
  function insert(points) {
    const at = points.at(-1);
    if (!offThroughPath(city, at) || gap(at, root) < .76 * scale || slots.some(slot => gap(slot.at, at) < .79 * scale)) return;
    slots.push(waitingPath(points, walk));
  }
  for (const node of pending) {
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = node.i + di, j = node.j + dj, key = i + "/" + j;
      if (visited.has(key) || Math.abs(j) > 3) continue;
      const p = point(i * pitch, j * pitch);
      if (outsideFrontage(p)) continue;
      const at = floor(...p);
      if (!at || !floor((at[0] + node.at[0]) / 2, base[1], (at[2] + node.at[2]) / 2)) continue;
      const next = { i, j, at, previous: node };
      visited.add(key);
      if (i % 3 === 0 || j === 0) pending.push(next);
      if (i % 3 !== 0 && j !== 0) {
        const tail = [];
        for (let step = next; step.previous; step = step.previous) tail.push(step.at);
        insert([...approach, ...tail.reverse()]);
      }
    }
  }
  const priority = slot => slot.distance + (shelter ? gap(slot.at, shelter.at) * .45 : 0);
  slots.sort((a, b) => priority(a) - priority(b));

  // When the apron fills, use bays beside connected public footways. Keep the
  // marked crossing, the track and the through path clear for moving people.
  let overflow;
  return index => {
    while (slots.length <= index) {
      overflow ??= publicWaitingBays(city, near);
      const next = overflow.next();
      if (next.done) return;
      const at = next.value.at(-1);
      if ((at[0] - root[0]) * nx + (at[2] - root[2]) * nz >= -.22 * scale)
        insert([root, ...next.value]);
    }
    return slots[index];
  };
}
