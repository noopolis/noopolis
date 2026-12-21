// Who stepped off and on each public vehicle at the stop it stands at, so the view can draw them on the platform.
import { railSeatSample } from "./live-rail-seats.ts";
import type { FrameVehicle, SimEvent } from "./live-types.ts";

interface StopFlow { stop: string; since: number; alighting: number; boarding: number; riders?: NonNullable<FrameVehicle["platformRiders"]> }

const SIDES: Readonly<Record<string, "alighting" | "boarding">> = { "service.alighted": "alighting", "service.boarded": "boarding" };
/** The riders' events: only these flows read them, in the world worker. A rush hour holds hundreds a tick and a jump
 *  tens of thousands, so the page gets its frames without them (live-engine.ts). */
export const RIDE_EVENTS: readonly string[] = Object.keys(SIDES);

// Keep a bounded sample of recorded identities in detailed population frames, including a busy rush.
const riderSampleLimit = 16;

export function stopFlowTracker(identifyRiders = true, dwells?: Record<string, Record<string, number>>,
  named: (id: string) => boolean = id => !id.includes(".")): (vehicles: readonly FrameVehicle[], events: readonly SimEvent[], tick: number) => FrameVehicle[] {
  const flows = new Map<string, StopFlow>();
  const manifests = new Map<string, string[]>();
  const exits = new Map<string, FrameVehicle[]>();
  const seats = new Map<string, (string | null)[]>(), priorSeats = new Map<string, (string | null)[]>();
  return (vehicles, events, tick) => {
    const rail = new Map(vehicles.filter(v => ["rail", "train", "tram", "subway"].includes(String(v.mode))).map(v => [v.id,v]));
    const changes = new Map<string, Set<string>>();
    for (const { kind, payload, actor } of events) {
      const side = SIDES[kind], { body, stop } = payload as { body?: unknown; stop?: unknown };
      if (!side || typeof body !== "string" || typeof stop !== "string") continue;
      let flow = flows.get(body);
      if (flow?.stop !== stop) {
        flows.set(body, flow = { stop, since: tick, alighting: 0, boarding: 0 });
        priorSeats.set(body, seats.get(body) ?? []);
      }
      flow[side]++;
      // Summary ticks keep service events and poses but omit the manifest.
      // Reconstruct its sorted order before assigning this stop's visible seats.
      const train = rail.get(body);
      if (actor && train && !train.passengers) {
        let aboard = changes.get(body);
        if (!aboard) { aboard = new Set(manifests.get(body)); changes.set(body, aboard); }
        if (side === "boarding") aboard.add(actor); else aboard.delete(actor);
      }
      if ((identifyRiders || rail.has(body)) && actor) {
        const ids = (flow.riders ??= { alighting: [], boarding: [] })[side];
        if (ids.length < riderSampleLimit) ids.push(actor);
      }
    }
    return vehicles.map((vehicle) => {
      if (rail.has(vehicle.id)) {
        const updated = changes.get(vehicle.id);
        const passengers = vehicle.passengers ?? (updated && [...updated].sort());
        if (passengers) {
          const sample = railSeatSample(seats.get(vehicle.id) ?? [], passengers, manifests.get(vehicle.id), named);
          seats.set(vehicle.id, sample); manifests.set(vehicle.id, passengers);
        }
        vehicle = { ...vehicle, railSeats: seats.get(vehicle.id) ?? [] };
      }
      const flow = flows.get(vehicle.id);
      const active = (exits.get(vehicle.id) ?? []).filter(e => tick - (e.dwellUntil ?? tick) <= 16);
      if (active.length) {
        exits.set(vehicle.id, active);
        const recentExchanges = active.filter(e => e.stop !== vehicle.stop || e.dwellSince !== flow?.since);
        if (recentExchanges.length) vehicle = { ...vehicle, recentExchanges };
      } else exits.delete(vehicle.id);
      if (!flow) return vehicle;
      const duration = rail.has(vehicle.id) && vehicle.service && dwells?.[vehicle.service]?.[flow.stop];
      if (vehicle.stop === flow.stop) {
        const stopped: FrameVehicle = { ...vehicle, alighting: flow.alighting, boarding: flow.boarding, dwellSince: flow.since,
          ...(duration && { dwellUntil: flow.since + duration }),
          ...(vehicle.railSeats && { priorRailSeats: priorSeats.get(vehicle.id) }),
          ...(flow.riders && { platformRiders: { alighting: [...flow.riders.alighting], boarding: [...flow.riders.boarding] } }) };
        if (vehicle.railSeats && flow.alighting && vehicle.at && !active.some(e => e.dwellSince === flow.since &&
          e.alighting === flow.alighting && e.boarding === flow.boarding)) exits.set(vehicle.id, [...active.filter(e => e.dwellSince !== flow.since), {
          id: vehicle.id, mode: vehicle.mode, service: vehicle.service, stop: flow.stop, at: vehicle.at,
          dwellSince: stopped.dwellSince, dwellUntil: stopped.dwellUntil ?? flow.since + 2, railSeats: vehicle.railSeats,
          priorRailSeats: stopped.priorRailSeats, alighting: flow.alighting, boarding: flow.boarding,
        }]);
        return stopped;
      }
      flows.delete(vehicle.id); priorSeats.delete(vehicle.id);
      return vehicle;
    });
  };
}
