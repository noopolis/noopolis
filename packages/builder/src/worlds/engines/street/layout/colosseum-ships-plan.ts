// The show with ships in the arena of the Colosseum, year 80, as a clock of seconds: the floor of boards goes, the water
// comes, two fleets fight, the water leaves and the floor is back. Attested: Titus "suddenly filled this same theatre with
// water" for a fight of Corcyreans and Corinthians (Cassius Dio 66.25). Inferred: the depth, after Crapper's study of the
// pipes (1.5 m), the course of the fight, and that the show takes minutes where the pipes took an hour.
// docs/cities/rome/colosseum.md has the sources.
import { SAND } from "./colosseum-plan.ts";

/** Heights in metres over the arcade floor, as all of the building: the full water and the floor of the basin. */
export const WATER_TOP = SAND - .5, WATER_DEEP = 1.5, BASIN = WATER_TOP - WATER_DEEP;
/** The hull of the ship found at Pisa (San Rossore C): 13.3 m over all, 2.68 m wide, twelve rowers with one oar each. */
export const HULL = { long: 13.3, wide: 2.68, draught: .45, ram: .45, oars: 6, oar: 3.55 } as const;

/** Seconds of the show at which each part begins. */
export const SHOW = { clear: 0, open: 5, fill: 17, enter: 34, fight: 72, leave: 152, drain: 190, close: 206, end: 218 } as const;

const part = (t: number, from: number, to: number): number => Math.min(1, Math.max(0, (t - from) / (to - from)));
export const eased = (x: number): number => x * x * (3 - 2 * x);

/** How far the floor is away, from 0 (it lies there) to 1: it opens from the middle to both ends, and closes from there. */
export const floorAway = (t: number): number => Math.min(part(t, SHOW.open, SHOW.fill - 2), 1 - part(t, SHOW.close, SHOW.end - 2));
/** How high the water stands, metres over the arcade floor, or undefined while the basin is dry. */
export function waterAt(t: number): number | undefined {
  const full = Math.min(part(t, SHOW.fill, SHOW.fill + 24), 1 - part(t, SHOW.drain, SHOW.close - 2));
  return full > 0 ? BASIN + .02 + (WATER_DEEP - .02) * full : undefined;
}

/** How loudly the house takes part, from 0 to 1: most when a ram strikes and at the end. */
export function thrill(t: number, strikes: readonly number[]): number {
  if (t < SHOW.fill || t > SHOW.drain + 8) return 0;
  const near = (at: number, long: number): number => (t < at ? 0 : Math.max(0, 1 - (t - at) / long));
  return Math.max(t > SHOW.fight ? .35 : .15, ...strikes.map((at) => near(at, 9)), near(SHOW.leave, 12));
}
