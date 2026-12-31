// Shared by the street placement pass and the accident reader that loads on first approach.
import type { BusLine } from "./street-bus-lines.ts";
import type { RoadRoom } from "./street-road-room.ts";
import type { ViewRoadRoute } from "./street-traffic-routes.ts";

export interface RoadTrafficPose {
  tow?: import("../../../shared/layout/index.ts").RecoveryGear;
  damage?: import("../../../shared/layout/index.ts").CrashAppearance;
  response?: { model: string; siren: boolean; flash: "port" | "starboard" | null };
  id?: string | undefined;
  vehicleId?: unknown;
  driver?: string | undefined;
  riderCount?: number | undefined;
  railSeats?: readonly (string | null)[] | undefined;
  alpha?: number | undefined;
  mode?: string | undefined;
  vehicleModel?: string | undefined;
  at?: readonly number[] | undefined;
  heading?: number | undefined;
  scale?: number | undefined;
  moving?: boolean | undefined;
  waiting?: unknown;
  parked?: boolean | undefined;
  offstage?: boolean | undefined;
  service?: unknown;
  parkingPlace?: unknown;
  navigation?: unknown;
  architecture?: string | undefined;
}

export interface ViewSignalSpec {
  readonly id: string;
  readonly at: readonly [number, number, number];
  readonly poleAt: readonly [number, number, number];
  readonly heading: number;
  readonly cycleTicks: number;
  readonly openTicks: number;
  readonly offsetTicks: number;
}

export interface ViewParkedPlace {
  readonly id: string;
  readonly kind: "garage" | "surface" | "street" | "depot" | "taxi_rank";
  readonly at: readonly [number, number];
  readonly spots: readonly (readonly [number, number, number, number])[];
}

export interface ViewRoadTraffic {
  readonly driveSide: "left" | "right";
  readonly signals: readonly ViewSignalSpec[];
  readonly places: readonly ViewParkedPlace[];
  readonly routes: readonly ViewRoadRoute[];
  readonly totalRouteLength: number;
  readonly laneOffsetAt?: (x: number, z: number, heading: number, fallbackScale: number) => number;
  readonly roomAt?: RoadRoom | undefined;
  readonly busRoomAt?: RoadRoom | undefined;
  readonly busLines?: ReadonlyMap<string, BusLine> | undefined;
}
