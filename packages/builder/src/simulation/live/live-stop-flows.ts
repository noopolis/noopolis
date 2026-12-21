// Who stepped off and on each public vehicle at the stop it stands at, so the view can draw them on the platform.
import type { FrameVehicle, SimEvent } from "./live-types.ts";

interface StopFlow { stop: string; since: number; alighting: number; boarding: number; riders?: NonNullable<FrameVehicle["platformRiders"]> }

const SIDES: Readonly<Record<string, "alighting" | "boarding">> = { "service.alighted": "alighting", "service.boarded": "boarding" };
/** The riders' events: only these flows read them, in the world worker. A rush hour holds hundreds a tick and a jump
 *  tens of thousands, so the page gets its frames without them (live-engine.ts). */
export const RIDE_EVENTS: readonly string[] = Object.keys(SIDES);

// Keep a bounded sample of recorded identities in detailed population frames, including a busy rush.
const riderSampleLimit = 16;

export function stopFlowTracker(identifyRiders = false): (vehicles: readonly FrameVehicle[], events: readonly SimEvent[], tick: number) => FrameVehicle[] {
  const flows = new Map<string, StopFlow>();
  return (vehicles, events, tick) => {
    for (const { kind, payload, actor } of events) {
      const side = SIDES[kind], { body, stop } = payload as { body?: unknown; stop?: unknown };
      if (!side || typeof body !== "string" || typeof stop !== "string") continue;
      let flow = flows.get(body);
      if (flow?.stop !== stop) flows.set(body, flow = { stop, since: tick, alighting: 0, boarding: 0 });
      flow[side]++;
      if (identifyRiders && actor) {
        const ids = (flow.riders ??= { alighting: [], boarding: [] })[side];
        if (ids.length < riderSampleLimit) ids.push(actor);
      }
    }
    return vehicles.map((vehicle) => {
      const flow = flows.get(vehicle.id);
      if (!flow) return vehicle;
      if (vehicle.stop === flow.stop) return { ...vehicle, alighting: flow.alighting, boarding: flow.boarding, dwellSince: flow.since,
        ...(flow.riders && { platformRiders: { alighting: [...flow.riders.alighting], boarding: [...flow.riders.boarding] } }) };
      flows.delete(vehicle.id);
      return vehicle;
    });
  };
}
