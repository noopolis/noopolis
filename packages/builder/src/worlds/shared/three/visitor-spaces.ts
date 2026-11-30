// @ts-nocheck
import { citySurfaceIndex } from "../layout/city-surfaces.ts";
import { seatExitLanes } from "../layout/indoor-walk.ts";
import { nativeWorld } from "@noopolis/model";
import { moveAgents } from "../layout/street-walk-routes.ts";
import { publicWaitingBays } from "./street-waiting-space.ts";

function plannedVisits(project, visit) {
  const places = [...project.teams, ...(project.outdoorPlaces || [])];
  const names = new Map(places.flatMap(place => [[place.id.toLowerCase(), place.id], [place.name.toLowerCase(), place.id]]));
  const world = nativeWorld(project);
  const add = (id, place) => {
    if (typeof place !== "string") return;
    const alias = project.liveSession?.anchors?.[place];
    const key = alias || names.get(place.toLowerCase()) || world?.places?.[place]?.label || place;
    visit(names.get(key.toLowerCase()) || key, id);
  };
  for (const person of project.people) {
    for (const trip of person.trips || []) {
      add(person.id, trip.from);
      add(person.id, trip.to);
    }
  }
  if (!world) return;
  for (const [id, place] of Object.entries(world.presence || {})) add(id, place);
  for (const [key, actors] of moveAgents(world)) {
    const route = world.routes?.[key];
    for (const id of actors) { add(id, route?.from); add(id, route?.to); }
  }
}

// Reserve planned guests by identity so compiling and seeking do not depend
// on who asked for the room first. The same group of slots serves all aliases.
export function visitorReservations(project, describe) {
  let intended;
  const booked = new WeakMap(), occupied = new WeakMap();
  function book(area, id, overflow) {
    const people = booked.get(area), taken = occupied.get(area.scope || area);
    if (!people.has(id)) {
      const point = area.points().find(p => !taken.has(p)) ||
        (overflow && (area.extra?.().find(p => !taken.has(p)) || area.outside?.(id)));
      if (point) { people.set(id, point); taken.add(point); }
    }
    return people.get(id);
  }
  return (area, id) => {
    if (!intended) {
      intended = new Map();
      plannedVisits(project, (key, person) => {
        const space = describe(key, person);
        if (!space) return;
        if (!intended.has(space)) intended.set(space, new Set());
        intended.get(space).add(person);
      });
    }
    const scope = area.scope || area;
    if (!occupied.has(scope)) {
      occupied.set(scope, new Set());
      const visits = [];
      for (const [space, guests] of intended) if ((space.scope || space) === scope) {
        booked.set(space, new Map());
        for (const guest of [...guests].sort()) visits.push([space, guest]);
      }
      // Fill each requested room first, then use free places on its floor.
      for (const [space, guest] of visits) book(space, guest, false);
      for (const [space, guest] of visits) book(space, guest, true);
    }
    if (!booked.has(area)) booked.set(area, new Map());
    return book(area, id, true);
  };
}

// A full park or floor can use standing room off the public footway. Share
// those claims across venues and leave the signed transit frontages clear.
export function outsideVisitorSpaces(city) {
  const assigned = [], sources = new WeakMap(), scale = city.residentScale ?? 1;
  const close = (p, q, radius) => Math.hypot(p[0] - q[0], p[2] - q[2]) < radius * scale;
  const stops = Object.values(city.streetPaths?.stops || {}).flat();
  const parks = [...(city.buildings?.values() || [])].filter(place => place.stay);
  function* outside(door, entrance) {
    const walk = city.streetPaths.walk, node = walk.nodeAt(entrance);
    if (!node) return;
    const near = [...node.out.values()].find(e => e.surface === "entrance")?.to || entrance;
    const approach = walk.paths(door).to(near);
    if (!approach) return;
    for (const path of publicWaitingBays(city, near)) {
      const at = path.at(-1);
      if (stops.some(s => close(at, s.walk, 9.4)) || assigned.some(p => close(at, p, .82)) || parks.some(b =>
        Math.abs(b.x - at[0]) < b.shell.width / 2 + .5 * scale && Math.abs(b.z - at[2]) < b.shell.depth / 2 + .5 * scale)) continue;
      const points = [...approach.map(e => e.from), ...path], parkPath = [];
      for (let i = 1; i < points.length; i++) {
        const from = points[i - 1], to = points[i], length = Math.hypot(...to.map((v, k) => v - from[k]));
        if (length < .0001) continue;
        const edge = walk.nodeAt(from)?.out.get(walk.nodeAt(to));
        parkPath.push(edge || { from, to, length, surface: "footpath" });
      }
      assigned.push(at);
      yield { at, parkPath, outside: true };
    }
  }
  return (door, entrance = door) => {
    if (!sources.has(door)) sources.set(door, outside(door, entrance));
    return sources.get(door).next().value;
  };
}

// Trace clear lanes through the same furniture the cutaway draws. A standing
// place is a leaf: another visitor can always pass between it and the door.
// A council stands in a ring around its table: the place farthest from the door
// first, then each next place as far around the ring from the others as it can be.
function aroundTable(nodes, [gx, gz, r], sy, step, entry) {
  const angle = n => Math.atan2(n.at[2] - gz, n.at[0] - gx);
  const onRing = n => Math.abs(Math.hypot(n.at[0] - gx, n.at[2] - gz) - r * sy) < step * 1.2;
  const ring = nodes.filter(onRing), rest = nodes.filter(n => !onRing(n));
  const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const reach = n => Math.hypot(n.at[0] - entry[0], n.at[2] - entry[2]);
  const order = [];
  ring.sort((a, b) => reach(b) - reach(a));
  while (ring.length) {
    let best = 0, score = -1;
    ring.forEach((n, i) => {
      const s = order.length ? Math.min(...order.map(o => apart(angle(n), angle(o)))) : reach(n);
      if (s > score + 1e-9) { best = i; score = s; }
    });
    order.push(...ring.splice(best, 1));
  }
  return [...order, ...rest.sort((a, b) => a.branches - b.branches || b.depth - a.depth)];
}

export function floorVisitorSpaces(floor, geometry) {
  const { base, sy, passages, seats } = floor;
  const rooms = new Map();
  let surface, exits;
  function prepare(passage) {
    if (!surface) {
      const limits = passages.map(p => p.bounds);
      const bounds = [0, 1, 2, 3].map((_, i) => (i % 2 ? Math.max : Math.min)(...limits.map(b => b[i])));
      surface = citySurfaceIndex(bounds, geometry());
      exits = seatExitLanes(floor);
    }
    const [left, right, back, front] = passage.bounds, [doorX, , doorZ] = passage.door;
    const side = Math.sign((front + back) / 2 - doorZ), step = .39 * sy, radius = .23 * sy;
    const entry = [doorX, base, doorZ + side * (radius + .12 * sy)];
    const gap = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
    function clear(at) {
      const [x, , z] = at;
      if (x < left + radius || x > right - radius || z < back + radius || z > front - radius ||
          seats.some(s => gap(s.at, at) < .7 * sy)) return false;
      for (const dx of [-radius, 0, radius]) for (const dz of [-radius, 0, radius]) {
        const y = surface.sample(x + dx, z + dz, false, base + 1.5 * sy);
        if (y < base - .08 * sy || y > base + .23 * sy) return false;
      }
      return true;
    }
    const root = { x: 0, z: 0, at: entry, depth: 0, branches: 0 };
    const queue = [root], seen = new Set(["0/0"]);
    for (const node of queue) {
      for (const [dx, dz] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
        const x = node.x + dx, z = node.z + dz, key = x + "/" + z;
        if (z < 0 || seen.has(key)) continue;
        const at = [doorX + x * step, base, entry[2] + side * z * step];
        if (!clear(at)) { seen.add(key); continue; }
        const half = [(node.at[0] + at[0]) / 2, base, (node.at[2] + at[2]) / 2];
        if (!clear(half)) continue;
        seen.add(key);
        node.branches++;
        queue.push({ x, z, at, depth: node.depth + 1, branches: 0, prev: node });
      }
    }
    const spots = [], lanes = [];
    const clearance = .8 * sy;
    if (passage.gather) queue.splice(0, queue.length, ...aroundTable(queue, passage.gather, sy, step, entry));
    else queue.sort((a, b) => a.branches - b.branches || b.depth - a.depth);
    for (const node of queue) {
      if (gap(node.at, entry) < clearance || lanes.some(p => gap(p, node.at) < clearance) ||
          spots.some(s => gap(s.at, node.at) < clearance)) continue;
      const blocksChair = exits.some(([a, b]) => {
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const t = Math.max(0, Math.min(1, ((node.at[0] - a[0]) * dx + (node.at[2] - a[2]) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(node.at[0] - a[0] - t * dx, node.at[2] - a[2] - t * dz) < clearance;
      });
      if (blocksChair) continue;
      const path = [];
      for (let n = node; n; n = n.prev) path.push(n.at);
      if (spots.some(s => path.some(p => gap(p, s.at) < clearance))) continue;
      lanes.push(...path.slice(1));
      const waypoints = [passage.door];
      for (const p of path.reverse()) {
        const a = waypoints.at(-2), b = waypoints.at(-1);
        if (a && ((a[0] === b[0] && b[0] === p[0]) || (a[2] === b[2] && b[2] === p[2]))) waypoints.pop();
        waypoints.push(p);
      }
      spots.push({ at: node.at, guestPath: waypoints });
    }
    return spots;
  }
  function room(passage) {
    if (!rooms.has(passage)) {
      let points;
      rooms.set(passage, { scope: floor, points: () => points ??= prepare(passage),
        extra: () => passages.filter(other => other !== passage).flatMap(other => room(other).points()) });
    }
    return rooms.get(passage);
  }
  return room;
}
