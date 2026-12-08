// Who stepped off and on each public vehicle at the stop it stands at, so the view can draw them on the platform.
import type { FrameVehicle, SimEvent } from "./live-types.ts";

interface StopFlow { stop: string; since: number; alighting: number; boarding: number }

const SIDES: Readonly<Record<string, "alighting" | "boarding">> = { "service.alighted": "alighting", "service.boarded": "boarding" };

export function stopFlowTracker(): (vehicles: readonly FrameVehicle[], events: readonly SimEvent[], tick: number) => FrameVehicle[] {
  const flows = new Map<string, StopFlow>();
  return (vehicles, events, tick) => {
    for (const { kind, payload } of events) {
      const side = SIDES[kind], { body, stop } = payload as { body?: unknown; stop?: unknown };
      if (!side || typeof body !== "string" || typeof stop !== "string") continue;
      let flow = flows.get(body);
      if (flow?.stop !== stop) flows.set(body, flow = { stop, since: tick, alighting: 0, boarding: 0 });
      flow[side]++;
    }
    return vehicles.map((vehicle) => {
      const flow = flows.get(vehicle.id);
      if (!flow) return vehicle;
      if (vehicle.stop === flow.stop) return { ...vehicle, alighting: flow.alighting, boarding: flow.boarding, dwellSince: flow.since };
      flows.delete(vehicle.id);
      return vehicle;
    });
  };
}
