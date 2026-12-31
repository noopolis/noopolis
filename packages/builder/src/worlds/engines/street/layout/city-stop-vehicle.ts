// A bus or a tram that passes a stop, as the clearance of stop furniture and waiting people sees it.

/** A bus or a tram at one place of its way, half its length and width. */
export interface PassingVehicle { x: number; z: number; c: number; s: number; long: number; wide: number }

/** Beside a passing bus or tram: a person's half width and a hand more. */
export const STOP_VEHICLE_CLEARANCE = 0.14;

/** Whether a point lies in the way of a bus or a tram, or closer beside it than a person needs. */
export const inTheWay = ({ x, z, c, s, long, wide }: PassingVehicle, px: number, pz: number, extraMargin = 0): boolean => {
  const dx = px - x, dz = pz - z, clear = STOP_VEHICLE_CLEARANCE + extraMargin;
  return Math.abs(dx * c + dz * s) < long + clear && Math.abs(dz * c - dx * s) < wide + clear;
};

/** The vehicles of `vehiclesPassingStops`, one by one. */
export function* unpackVehicles(passing: readonly number[]): Generator<PassingVehicle> {
  for (let i = 0; i + 4 < passing.length; i += 5) {
    const [x, z, h, long, wide] = passing.slice(i, i + 5) as [number, number, number, number, number];
    yield { x, z, c: Math.cos(h), s: Math.sin(h), long, wide };
  }
}
