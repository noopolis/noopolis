import { vehicleDeclarations } from "./live-fleet.js";
import { streetLocator } from "./live-anchors.js";
import { romanEmpireScene } from "./roman-empire-scene.js";
import { sceneKind } from "./scene-kind.js";
import { streetClearancePath } from "./street-clearance-path.js";
import { metropolisScene, neighborhoodScene } from "./street-models.js";
import { createStreetRouter } from "./street-paths.js";
import { streetNavigation } from "./street-world-navigation.js";

const cities = { city: neighborhoodScene, metropolis: metropolisScene, "roman-empire": romanEmpireScene };
// Centered envelopes enclose the drawn vehicles, including wheels and the horse's head.
const dimensions = { car: [2.44, 1.19, 0.96], cart: [3.18, 1.08, 1.58] };
const poseAt = (slot) => [...slot.at, slot.heading].map((v) => Math.round(v * 1e5) / 1e5);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function overlapsSlot(slot, body) {
  if (!Array.isArray(body.at) || !Array.isArray(body.size)) return false;
  const [x, y, z, heading] = body.at,
    [length, width, height] = body.size;
  if (slot.at[1] > y + height || slot.at[1] + 1.6 < y) return false;
  const delta = [x - slot.at[0], z - slot.at[2]],
    span = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1]);
  const axes = (h) => [
    [Math.cos(h), Math.sin(h)],
    [-Math.sin(h), Math.cos(h)],
  ];
  const bay = axes(slot.heading),
    car = axes(heading);
  return [...bay, ...car].every(
    (axis) =>
      span(delta, axis) * 2 <
      slot.length * span(bay[0], axis) +
        slot.width * span(bay[1], axis) +
        length * span(car[0], axis) +
        width * span(car[1], axis) -
        0.00001,
  );
}

// Compile from the same scene graph and native rule selection as the World view.
// The native kernel owns admission, queueing, occupancy and the simulation clock.
export function installStreetClearance(project, world, settings) {
  const plans = vehicleDeclarations(world);
  if (!plans) return false;
  const build = cities[sceneKind(project)];
  if (!build) return false;
  const pending = plans.moves.filter((m) => !Object.hasOwn(world.routes[m.route].clearance || {}, m.driver));
  if (!pending.length) return false;
  const city = build(project),
    route = createStreetRouter(city);
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const absent = new Set(settings.unmapped || []),
    counts = new Map(),
    occupied = new Set();
  const known = Object.entries(world.bodies || {});
  for (const [id, slot] of city.streetPaths.parking || [])
    if (known.some(([, body]) => overlapsSlot(slot, body))) occupied.add(id);
  const owners = new Map(),
    needed = new Set(pending.map((move) => move.id));
  function destination(owner, place) {
    if (absent.has(place)) return null;
    const key = settings.anchors?.[place] || place;
    const where = locate(key, owner.driver);
    return where.offstage || !where.siteId ? null : { site: where.siteId, door: !!where.door, key };
  }
  function reserve(owner, target, initial) {
    if (!target) return null;
    let slot = owner.bays.get(target.site);
    if (!slot) {
      const spaces = route
        .parkingSpaces(target.site)
        .filter((s) => s.length >= owner.size[0] && s.width >= owner.size[1]);
      if (initial && owner.native) {
        // An authored body can share later generated routes only from its actual bay.
        slot = spaces.find(
          (s) =>
            s.at.every((v, i) => Math.abs(v - owner.native.at?.[i]) < 0.015) &&
            Math.cos(s.heading - owner.native.at[3]) > 0.999,
        );
      } else {
        slot = spaces.find((s) => !occupied.has(s.id) && !counts.has(s.id));
        if (!slot && !initial) {
          // A real destination may already be reserved. Simfile holds the approaching body until it clears.
          const otherSites = new Set([...owner.bays.values()].map((s) => s.id));
          const arrivals = spaces.filter((s) => !otherSites.has(s.id));
          for (const candidate of arrivals.length ? arrivals : spaces) {
            if (!slot || (counts.get(candidate.id) || 0) < (counts.get(slot.id) || 0)) slot = candidate;
          }
        }
      }
      if (!slot) return null;
      owner.bays.set(target.site, slot);
      counts.set(slot.id, (counts.get(slot.id) || 0) + 1);
      if (initial) occupied.add(slot.id);
    }
    owner.mapping[target.key] = slot.id;
    return slot;
  }
  // All initial positions are reserved first, independently of rule insertion order.
  for (const start of [...plans.parked].sort((a, b) => compare(a.id, b.id))) {
    if (!needed.has(start.id)) continue;
    const native = world.bodies?.[start.id],
      scale = city.residentScale ?? 1;
    const owner = {
      ...start,
      native,
      size: native?.size || dimensions[start.mode].map((v) => Math.round(v * scale * 1e5) / 1e5),
      bays: new Map(),
      mapping: Object.create(null),
    };
    if (native && native.place !== start.place) continue;
    const bay = reserve(owner, destination(owner, start.place), true);
    if (!bay) continue;
    owners.set(start.id, owner);
    world.bodies ??= {};
    world.bodies[start.id] ??= { place: start.place, at: poseAt(bay), size: owner.size };
  }
  for (const move of pending.sort((a, b) => compare(a.id, b.id) || compare(a.route, b.route))) {
    const spec = world.routes[move.route];
    spec.clearance ??= {};
    if (Object.hasOwn(spec.clearance, move.driver)) continue;
    const owner = owners.get(move.id);
    const from = owner && destination(owner, spec.from),
      to = owner && destination(owner, spec.to);
    const start = owner && reserve(owner, from, false),
      end = owner && reserve(owner, to, false);
    const geometry = (a, b, first, last) =>
      streetClearancePath(
        route(a.site, b.site, owner.mode, { vehicleId: owner.id, fromParking: first, toParking: last }),
        a.door,
        b.door,
      );
    const path = start && end && geometry(from, to, start, end);
    const reverse = path && spec.direction !== "one_way" && geometry(to, from, end, start);
    spec.clearance[move.driver] =
      path && (spec.direction === "one_way" || reverse)
        ? { body: owner.id, path, ...(reverse && { reverse_path: reverse }) }
        : { blocked: true };
  }
  if (owners.size) {
    settings.parking ??= {};
    for (const owner of owners.values())
      settings.parking[owner.id] = { ...settings.parking[owner.id], ...owner.mapping };
  }
  return true;
}
