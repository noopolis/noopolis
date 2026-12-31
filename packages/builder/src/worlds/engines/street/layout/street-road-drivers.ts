import type { GridBody } from "./street-box-overlap.ts";
import type { Drive, DrivenCar, RoadSpot } from "./street-drive.ts";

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
