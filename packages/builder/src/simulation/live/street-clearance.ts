import type { Society } from "@noopolis/model";
import { vehicleDeclarations } from "./live-fleet.ts";
import type { FleetClearance, FleetRoute, FleetWorld } from "./live-fleet.ts";
import { streetClearancePath, tripIndoorFractions } from "../../worlds/contract/index.ts";
import { liveStreets } from "./live-streets.ts";
import type { LiveStreetsReader, ParkingSlot } from "./live-streets.ts";
import type { ParkedVehicle, VehicleMode } from "./live-types.ts";

export interface ClearanceBody { place?: string | undefined; at?: number[]; size?: number[]; [key: string]: unknown }
export interface ClearanceWorld extends FleetWorld {
  routes?: Record<string, FleetRoute>;
  bodies?: Record<string, ClearanceBody>;
}
export interface ClearanceSettings {
  unmapped?: Iterable<string>;
  anchors?: Record<string, string>;
  parking?: Record<string, Record<string, string>>;
}

// Centered envelopes enclose the drawn vehicles, including wheels and the horse's head.
const dimensions: Record<VehicleMode, number[]> = { car: [2.44, 1.19, 0.96], cart: [3.18, 1.08, 1.58], bicycle: [1.72, 0.62, 1.32] };
const vehiclePriority = (mode: VehicleMode): number => (mode === "bicycle" ? 1 : 0);
const poseAt = (slot: ParkingSlot): number[] => [...slot.at, slot.heading].map((v) => Math.round(v * 1e4) / 1e4);
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const n = (values: number[] | undefined, i: number): number => values?.[i] ?? NaN;

function overlapsSlot(slot: ParkingSlot, body: ClearanceBody): boolean {
  if (!Array.isArray(body.at) || !Array.isArray(body.size)) return false;
  const x = n(body.at, 0), y = n(body.at, 1), z = n(body.at, 2), heading = n(body.at, 3),
    length = n(body.size, 0), width = n(body.size, 1), height = n(body.size, 2);
  if (n(slot.at, 1) > y + height || n(slot.at, 1) + 1.6 < y) return false;
  const delta: [number, number] = [x - n(slot.at, 0), z - n(slot.at, 2)],
    span = (a: [number, number], b: [number, number]) => Math.abs(a[0] * b[0] + a[1] * b[1]);
  const axes = (h: number): [[number, number], [number, number]] => [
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

interface Owner extends ParkedVehicle {
  native: ClearanceBody | undefined;
  size: number[];
  bays: Map<string, ParkingSlot>;
  mapping: Record<string, string>;
}
interface Target { site: string; door: boolean; key: string; anchor?: Parameters<typeof tripIndoorFractions>[3] }

// Compile from the same scene graph and native rule selection as the World view.
// The native kernel owns admission, queueing, occupancy and the simulation clock.
export function installStreetClearance(project: Society, world: ClearanceWorld, settings: ClearanceSettings,
  getStreets: LiveStreetsReader = liveStreets(project)): boolean {
  const plans = vehicleDeclarations(world);
  if (!plans) return false;
  const routes = world.routes || {};
  const pending = plans.moves.filter((m) => !Object.hasOwn(routes[m.route]?.clearance || {}, m.driver));
  if (!pending.length) return false;
  const streets = getStreets();
  if (!streets) return false;
  const { city, router: route, locate } = streets;
  // Real-city maps without parking bays route carts and vehicles door-to-door instead of marking them blocked.
  if (!city.streetPaths.parking?.size) return false;
  const absent = new Set(settings.unmapped || []),
    counts = new Map<string, number>(),
    destCounts = new Map<string, number>(),
    occupied = new Set<string>();
  const known = Object.entries(world.bodies || {});
  for (const [id, slot] of city.streetPaths.parking || [])
    if (known.some(([, body]) => overlapsSlot(slot, body))) occupied.add(id);
  const owners = new Map<string, Owner>(),
    needed = new Set(pending.map((move) => move.id));
  function destination(owner: Owner, place: string | undefined): Target | null {
    if (place === undefined || absent.has(place)) return null;
    const key = settings.anchors?.[place] || place;
    const where = locate(key, owner.driver);
    return where.offstage || !where.siteId ? null : { site: where.siteId, door: !!where.door, key, anchor: where };
  }
  function reserve(owner: Owner, target: Target | null, initial: boolean): ParkingSlot | null {
    if (!target) return null;
    let slot = owner.bays.get(target.site);
    if (!slot) {
      const candidates = route.parkingSpaces(target.site);
      const exact = candidates.filter((s) => s.length >= n(owner.size, 0) && s.width >= n(owner.size, 1));
      // A historical behavior can run 3.18m carts on a modern layout whose curbside car bays are 2.48m long; each car
      // bay's curb pitch (2 * 1.13 * length >= 5.5m) still clears adjacent bays for a cart once length >= car length.
      const minCarBayLength = n(dimensions.car, 0) * (city.residentScale ?? 1);
      const eligible = exact.length || owner.mode !== "cart"
        ? exact
        : candidates.filter((s) => s.kind !== "bicycle" && s.length >= minCarBayLength && s.width >= n(owner.size, 1));
      const spaces = owner.mode === "bicycle"
        ? [...eligible.filter((s) => s.kind === "bicycle"), ...eligible.filter((s) => s.kind !== "bicycle")]
        : eligible;
      if (initial && owner.native) {
        const native = owner.native;
        // An authored body can share later generated routes only from its actual bay.
        slot = spaces.find(
          (s) =>
            s.at.every((v, i) => Math.abs(v - n(native.at, i)) < 0.015) &&
            Math.cos(s.heading - n(native.at, 3)) > 0.999,
        );
      } else {
        slot = spaces.find((s) => !occupied.has(s.id) && !counts.has(s.id));
        if (!slot && !initial) {
          // A real destination may already be reserved. Simfile holds the approaching body until it clears.
          const otherSites = new Set([...owner.bays.values()].map((s) => s.id));
          const arrivals = spaces.filter((s) => !otherSites.has(s.id));
          for (const candidate of arrivals.length ? arrivals : spaces) {
            const cDest = destCounts.get(candidate.id) || 0, sDest = slot ? destCounts.get(slot.id) || 0 : Infinity;
            if (!slot || cDest < sDest || (cDest === sDest && (counts.get(candidate.id) || 0) < (counts.get(slot.id) || 0))) slot = candidate;
          }
        }
      }
      if (!slot) return null;
      owner.bays.set(target.site, slot);
      counts.set(slot.id, (counts.get(slot.id) || 0) + 1);
      if (initial) occupied.add(slot.id);
      else destCounts.set(slot.id, (destCounts.get(slot.id) || 0) + 1);
    }
    owner.mapping[target.key] = slot.id;
    return slot;
  }
  // All initial positions are reserved first, independently of rule insertion order.
  // Larger vehicles reserve their bays before bicycles so cars keep dedicated car bays.
  for (const start of [...plans.parked].sort((a, b) => vehiclePriority(a.mode) - vehiclePriority(b.mode) || compare(a.id, b.id))) {
    if (!needed.has(start.id)) continue;
    const native = world.bodies?.[start.id],
      scale = city.residentScale ?? 1;
    const owner: Owner = {
      ...start,
      native,
      size: native?.size || dimensions[start.mode].map((v) => Math.round(v * scale * 1e5) / 1e5),
      bays: new Map(),
      mapping: Object.create(null) as Record<string, string>,
    };
    if (native && native.place !== start.place) continue;
    const bay = reserve(owner, destination(owner, start.place), true);
    if (!bay) continue;
    owners.set(start.id, owner);
    world.bodies ??= {};
    world.bodies[start.id] ??= { place: start.place, at: poseAt(bay), size: owner.size };
  }
  for (const move of pending.sort((a, b) => compare(a.id, b.id) || compare(a.route, b.route))) {
    const spec = routes[move.route];
    if (!spec) continue;
    const clearance: Record<string, FleetClearance> = (spec.clearance ??= {});
    if (Object.hasOwn(clearance, move.driver)) continue;
    const owner = owners.get(move.id);
    const from = owner ? destination(owner, spec.from) : null,
      to = owner ? destination(owner, spec.to) : null;
    const start = owner ? reserve(owner, from, false) : null,
      end = owner ? reserve(owner, to, false) : null;
    const geometry = (a: Target, b: Target, first: ParkingSlot, last: ParkingSlot, body: Owner) => {
      const path = route(a.site, b.site, body.mode, { vehicleId: body.id, fromParking: first, toParking: last });
      const { lead, tail, hasLift } = path
        ? tripIndoorFractions(path.length, body.mode, city.residentScale ?? 1, a.anchor, b.anchor)
        : { lead: 0, tail: 0, hasLift: false };
      return streetClearancePath(path, hasLift ? lead : a.door, hasLift ? tail : b.door, body.mode === "bicycle");
    };
    const path = owner && from && to && start && end ? geometry(from, to, start, end, owner) : null;
    const reverse = path && owner && from && to && start && end && spec.direction !== "one_way" ? geometry(to, from, end, start, owner) : null;
    clearance[move.driver] =
      owner && path && (spec.direction === "one_way" || reverse)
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
