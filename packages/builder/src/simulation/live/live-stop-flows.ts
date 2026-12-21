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
  const seats = new Map<string, (string | null)[]>(), priorSeats = new Map<string, (string | null)[]>();
  const previous = new Map<string, string[]>();
  return (vehicles, events, tick) => {
    for (const { kind, payload, actor } of events) {
      const side = SIDES[kind], { body, stop } = payload as { body?: unknown; stop?: unknown };
      if (!side || typeof body !== "string" || typeof stop !== "string") continue;
      let flow = flows.get(body);
      if (flow?.stop !== stop) {
        flows.set(body, flow = { stop, since: tick, alighting: 0, boarding: 0 });
        priorSeats.set(body, seats.get(body) ?? []);
        const aboard = manifests.get(body);
        if (aboard) previous.set(body, aboard);
      }
      flow[side]++;
      if (identifyRiders && actor) {
        const ids = (flow.riders ??= { alighting: [], boarding: [] })[side];
        if (ids.length < riderSampleLimit) ids.push(actor);
      }
    }
    return vehicles.map((vehicle) => {
      if (vehicle.passengers && ["rail", "train", "tram", "subway"].includes(String(vehicle.mode))) {
        const sample = railSeatSample(seats.get(vehicle.id) ?? [], vehicle.passengers, manifests.get(vehicle.id), named);
        seats.set(vehicle.id, sample);
        vehicle = { ...vehicle, railSeats: sample };
      }
      if (vehicle.passengers) manifests.set(vehicle.id, vehicle.passengers);
      const flow = flows.get(vehicle.id);
      if (!flow) return vehicle;
      const duration = vehicle.service && dwells?.[vehicle.service]?.[flow.stop];
      if (vehicle.stop === flow.stop) return { ...vehicle, alighting: flow.alighting, boarding: flow.boarding, dwellSince: flow.since,
        ...(duration && { dwellUntil: flow.since + duration }),
        ...(vehicle.railSeats && { priorRailSeats: priorSeats.get(vehicle.id) }),
        ...(previous.has(vehicle.id) && { priorPassengers: previous.get(vehicle.id) }),
        ...(flow.riders && { platformRiders: { alighting: [...flow.riders.alighting], boarding: [...flow.riders.boarding] } }) };
      flows.delete(vehicle.id); previous.delete(vehicle.id); priorSeats.delete(vehicle.id);
      return vehicle;
    });
  };
}
