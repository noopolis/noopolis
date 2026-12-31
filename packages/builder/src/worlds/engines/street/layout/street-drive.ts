// What a driver is told about its vehicle and its road, and what it answers.
import type { GridBody } from "./street-box-overlap.ts";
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

/** All cars in view and how they are driven, step by step. */
export interface RoadDrivers {
  atTick(): number | undefined; renderAt(): number | undefined; interpAlpha?(): number;
  bounds(): readonly [number, number, number, number] | undefined; cover(b: readonly [number, number, number, number]): void;
  begin(road: number, keepStatic?: boolean, warmup?: boolean): void; interp(road: number): void; clear(): void;
  /** Clears for a new run-in over a wider area; the answer, called after it, puts the cars driven before back in their area. */
  widen(): () => void;
  block(x: number, z: number, heading: number, length: number, width?: number, passable?: boolean, isStatic?: boolean, speed?: number, prev?: readonly [number, number, number]): void;
  near?(x: number, z: number, reach: number): readonly GridBody[];
  routeOf?(id: string): number | undefined; drive(car: Drive): DrivenCar | undefined; has(id: string): boolean;
  read(id: string, length: number, open: boolean, at: (dist: number) => RoadSpot): DrivenCar | undefined;
  free(x: number, z: number, heading: number, long: number, wide: number, pad?: number): boolean;
  enter(car: Drive, dist: number, hidden: boolean): DrivenCar;
}
