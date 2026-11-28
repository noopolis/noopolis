import { citySurfaceIndex } from "./city-surfaces.js";
import { sampledPath, StreetGraph } from "./street-paths-graph.js";

const standing = new Set(["sidewalk", "pavement", "footpath", "courtyard", "park-path", "regional-road"]);
const ground = new WeakMap();
const publicPaths = new WeakMap();
const gap = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const span = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function waitingPath(points) {
  const legs = [];
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1], to = points[i], length = span(from, to);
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
      const top = index.sample(x + dx, z + dz, false, y + 1.36 * scale);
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
    if (!at) continue;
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
  const near = entry.at, base = [...near];
  // On a narrow railway frontage the boarding edge itself is the clear aisle.
  if (!onPavement && gap(near, root) < 1.3 * scale) {
    base[0] = root[0] + nx * .34 * scale;
    base[2] = root[2] + nz * .34 * scale;
  }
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
  const approach = !onPavement && gap(near, root) >= 1.3 * scale ? [root, near, first.at] : [root, first.at];
  function insert(points) {
    const at = points.at(-1);
    if (gap(at, root) < .76 * scale || slots.some(slot => gap(slot.at, at) < .79 * scale)) return;
    slots.push(waitingPath(points));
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
      if (i % 3 === 0 || j % 3 === 0) pending.push(next);
      // The signed rail frontage has standing room on its boarding edge too.
      // Leave each third column open from the sidewalk to the train doors.
      if (i % 3 !== 0 && (j % 3 !== 0 || (!onPavement && j === 0))) {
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
      insert([root, ...next.value]);
    }
    return slots[index];
  };
}
