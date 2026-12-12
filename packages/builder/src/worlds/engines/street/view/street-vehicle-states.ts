// The traffic bodies as the vehicle panel (vehicle-inspection.ts) reads them, each frame.
import type { TrafficInstance } from "../../../shared/three/index.ts";
import type { VehicleState } from "../layout/vehicle-inspection.ts";

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

// The vehicles among the traffic bodies as the vehicle panel reads them, keeping only the fields it can use. Walkers
// are most of the traffic and the panel neither counts nor lists them, so they are passed over unread; so are still
// props (a cafe's tables, an opened window's room and leaves), parked with no vehicle of their own.
export function* vehicleStates(traffic: readonly TrafficInstance[]): Generator<VehicleState> {
  for (const item of traffic) {
    if (item.mode === "walk" || (item.fleet?.pose.parked && !item.vehicleId && !item.driver && !item.service)) continue;
    const fields = { vehicleId: text(item.vehicleId), driver: item.driver, service: text(item.service), waiting: item.waiting ? true : undefined,
      parked: item.parked, parkingPlace: text(item.parkingPlace), from: text(item.from), to: text(item.to), navigation: text(item.navigation),
      stop: text(item.stop), stopName: text(item.stopName), nextStop: text(item.nextStop), nextStopName: text(item.nextStopName),
      layoverUntil: typeof item.layoverUntil === "number" ? item.layoverUntil : undefined, passengers: item.passengers };
    yield { mode: item.mode, ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) };
  }
}
