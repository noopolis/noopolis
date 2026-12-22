// The floor plan of the hall of Bir-Hakeim, in metres of its own frame (s along the hall from its middle, t across it,
// height from the platforms): where people walk, sit and take the stairs. The authored model is built to these sizes.
import { CITY_UNIT } from "./city-map-format.ts";
import { BIR_HAKEIM_PLATFORM_LIP_M, birHakeimLocalToWorld, type BirHakeimTrackFrame } from "./paris-bir-hakeim-track.ts";

export const BIR_HAKEIM_PLAN = {
  /** Half the length of the platforms. */
  half: 41.2,
  /** The inner face of the walls, and the feet of the roof ribs on them. */
  wall: 7.3, rib: 6.95,
  /** The opening in each platform over its flights, open at `s0`. */
  well: { s0: 17.6, s1: 25.2, t0: 4.62, t1: 7.02 },
  /** Both flights run from the platform at `top` down to the street at `foot`: the escalator goes up, the stair down. */
  flight: { top: 18.5, foot: 30.14, street: -6.72, up: 5.4, down: 6.52 },
  /** The middles of the seat rows against each wall, `row` either way, their fronts at `front`, sitters at `seat`. */
  benches: { at: [-27.47, -10.99, 5.49, 32.96], row: 2.1, front: 6.1, seat: 6.42, height: 0.5 },
  /** The strip riders walk along behind the platform edge: people who wait stand further back. */
  strip: 4.95,
} as const;

/** Whether a person at (s, t) stands on a platform, `clear` metres from its walls, its edge, its seats and its stair well. */
export function onBirHakeimPlatform(s: number, t: number, clear = 0.2): boolean {
  const { half, rib, well, benches } = BIR_HAKEIM_PLAN, across = Math.abs(t);
  if (Math.abs(s) > half - clear || across < BIR_HAKEIM_PLATFORM_LIP_M + clear || across > rib - clear) return false;
  if (s > well.s0 - clear && s < well.s1 + clear && across > well.t0 - clear) return false;
  return !benches.at.some((at) => Math.abs(s - at) < benches.row + clear && across > benches.front - clear);
}

/** How far across the hall a rider may stand at `s`: short of the railing beside the stair well. */
export function birHakeimRiderReach(s: number): number {
  const { well, strip } = BIR_HAKEIM_PLAN;
  return s > well.s0 - 1.2 && s < well.s1 + 1.2 ? well.t0 - 0.12 : strip;
}

/** The flight riders take on side `side` of the hall, from the street to the platform, in the world. */
export function birHakeimFlight(f: BirHakeimTrackFrame, side: 1 | -1, up: boolean): [number, number, number][] {
  const { flight, well } = BIR_HAKEIM_PLAN, t = side * (up ? flight.up : flight.down), treads = 20;
  const point = (s: number, h: number): [number, number, number] => {
    const [x, z] = birHakeimLocalToWorld(f, s, t);
    return [x, f.platY + h / CITY_UNIT, z];
  };
  const route = Array.from({ length: treads + 1 }, (_, i) =>
    point(flight.foot + (flight.top - flight.foot) * i / treads, flight.street * (1 - i / treads)));
  route.push(point(well.s0 - 0.35, 0));
  return route;
}
