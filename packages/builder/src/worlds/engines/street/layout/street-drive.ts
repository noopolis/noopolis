// What a driver is told about its vehicle and its road, and what it answers.
import type { Room } from "./street-road-room.ts";

export interface DrivenCar {
  dist: number; travel: number; speed: number; accel: number; swerve: number;
  x: number; z: number; heading: number; hidden: boolean; routeIdx?: number | undefined;
}
export type RoadSpot = readonly [x: number, y: number, z: number, heading: number];
export interface RouteHop { readonly route: number; readonly dist: number; readonly spot: RoadSpot }
export interface Drive {
  readonly id: string; readonly place: number; readonly length: number; readonly pace: number;
  readonly long: number; readonly wide: number; readonly metre: number; readonly tickSeconds: number; readonly open: boolean;
  readonly routeIdx?: number | undefined; readonly freeFlow?: boolean | undefined;
  readonly at: (dist: number) => RoadSpot; readonly red: (dist: number, speed: number) => number;
  /** How far left and right of its line the car may move and stay inside its street. */
  readonly room?: ((dist: number) => Room) | undefined;
  readonly hop?: ((over: number, fromX: number, fromZ: number) => RouteHop | null) | undefined;
}
