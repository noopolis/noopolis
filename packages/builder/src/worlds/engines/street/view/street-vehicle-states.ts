// The traffic bodies as the vehicle panel (vehicle-inspection.ts) reads them, each frame.
import type { TrafficInstance, TrafficPose } from "../../../shared/three/index.ts";
import type { VehicleState } from "../layout/vehicle-inspection.ts";

const fields = ["vehicleId", "driver", "service", "parkingPlace", "from", "to", "navigation", "stop", "stopName",
  "nextStop", "nextStopName"] as const;

// The vehicles among the traffic bodies as the vehicle panel reads them, keeping only the fields it can use. Walkers
// are most of the traffic and the panel neither counts nor lists them, so they are passed over unread; so are still
// props (a cafe's tables, an opened window's room and leaves), parked with no vehicle of their own.
export function* vehicleStates(traffic: readonly (TrafficInstance | TrafficPose)[]): Generator<VehicleState> {
  for (const item of traffic) {
    if (!item.mode || item.mode === "walk" || ("fleet" in item && item.fleet?.pose.parked && !item.vehicleId && !item.driver && !item.service)) continue;
    const state: VehicleState = { mode: item.mode };
    for (const key of fields) {
      const value = item[key];
      if (typeof value === "string") state[key] = value;
    }
    if (item.waiting) state.waiting = true;
    if (item.parked !== undefined) state.parked = item.parked;
    if (typeof item.layoverUntil === "number") state.layoverUntil = item.layoverUntil;
    if (item.passengers !== undefined) state.passengers = item.passengers;
    yield state;
  }
}

// A train's cars and doors draw separately, but describe one live vehicle to the inspector and captures.
export function trafficEntities(traffic: TrafficInstance[]): readonly (TrafficPose | TrafficInstance)[] {
  if (!traffic.some(item => item.consist)) return traffic;
  const seen = new Set<TrafficPose>(), entities: (TrafficPose | TrafficInstance)[] = [];
  for (const item of traffic) {
    if (!item.consist) entities.push(item);
    else if (!seen.has(item.consist)) { seen.add(item.consist); entities.push(item.consist); }
  }
  return entities;
}
