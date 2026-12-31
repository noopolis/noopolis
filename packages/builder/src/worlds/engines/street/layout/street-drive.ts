// What a driver is told about its vehicle and its road, and what it answers.
import type { GridBody, RoadSpot } from "./street-box-overlap.ts";
import type { Room } from "./street-road-room.ts";
export type { RoadSpot };

export interface DrivenCar {
  dist: number; travel: number; speed: number; accel: number; swerve: number;
  x: number; z: number; heading: number; hidden: boolean; routeIdx?: number | undefined;
}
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
export interface RoadDrivers {
  atTick(): number | undefined; renderAt(): number | undefined; interpAlpha?(): number;
  bounds(): readonly [number, number, number, number] | undefined;
  cover(b: readonly [number, number, number, number]): void;
  begin(road: number, keepStatic?: boolean, warmup?: boolean): void; interp(road: number): void; clear(): void;
  block(x: number, z: number, heading: number, length: number, width?: number, passable?: boolean, isStatic?: boolean, speed?: number, prev?: readonly [number, number, number], incident?: boolean): void;
  /** The tick an accident last closed a road here, undefined if none did. */
  closedAt?(): number | undefined;
  near?(x: number, z: number, reach: number): readonly GridBody[];
  routeOf?(id: string): number | undefined;
  drive(car: Drive): DrivenCar | undefined; has(id: string): boolean; drop(id: string): void;
  read(id: string, length: number, open: boolean, at: (dist: number) => RoadSpot): DrivenCar | undefined;
  free(x: number, z: number, heading: number, long: number, wide: number, pad?: number): boolean;
  hideOverlapping(x: number, z: number, heading: number, long: number, wide: number, pad?: number): void;
  enter(car: Drive, dist: number, hidden: boolean, speed?: number, delayed?: boolean): DrivenCar;
}
