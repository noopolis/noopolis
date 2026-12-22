// The sellers who work the aisles of the Amphitheatre while the games run, one to an aisle: in by the same openings as
// everyone else once the last spectators are through, up and down the steps with stops, and out before the crowd rises.
// Attested: sellers with stands and baskets around the building, in the painting of the riot of AD 59, and painted
// permits of the aediles for places under its arches. Inferred: sellers on the aisles, how many, and what each carries.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { AMPHITHEATRE_PLAN as P, amphitheatreFrame, bayAngles } from "./pompeii-amphitheatre-plan.ts";
import { facingArena, IMA_SCALAE, MEDIA_SCALAE, SUMMA_DOORS, type AmphitheatreSeat } from "./pompeii-amphitheatre-seats.ts";
import { openingOf, wayToSeat } from "./pompeii-amphitheatre-ways-in.ts";
import { alongWay, WALK_PACE_M, type MovingPerson, type Way } from "./pompeii-venue-crowd.ts";

/** Metres a minute on the steps, and minutes a seller stands at either end of the aisle. */
const SELL_PACE_M = 26, STOP_MIN = 1.3;

export interface Seller {
  readonly seat: AmphitheatreSeat;
  readonly way: Way;
  /** Where along the way the aisle begins, world units: it ends where the way does. */
  readonly from: number;
  /** How far along the way the mark is where turns are counted. */
  readonly lead: number;
  readonly come: number;
  /** The minute they reach the end of the aisle, and the minute they turn for home from there. */
  readonly there: number;
  readonly leave: number;
}

const tables = new WeakMap<MapBuilding, readonly Seller[]>();

/** Everyone who sells inside. `free` gives the minute an opening is clear of arrivals and hands on the next. */
export function sellersOf(map: CityMap, b: MapBuilding, free: (opening: string) => number, home: number, lead: (way: Way) => number): readonly Seller[] {
  const hit = tables.get(b);
  if (hit) return hit;
  const f = amphitheatreFrame(map, b), out: Seller[] = [];
  for (const tier of P.tiers) for (const bay of tier.id === "ima" ? IMA_SCALAE : tier.id === "media" ? MEDIA_SCALAE : SUMMA_DOORS) {
    const [, theta] = bayAngles(bay), last = tier.rows - 1, far = tier.id === "media" ? last : 0;
    const spot = (row: number): AmphitheatreSeat => ({ base: `amphitheatre.seller.${tier.id}.${bay}`, role: "seller", at: [0, 0, 0], heading: facingArena(f, tier.rStartM, theta),
      step: 0, turn: 1, tier: tier.id, row, bay, theta, radialM: tier.rStartM + row * tier.rowDepthM + tier.rowDepthM / 2 + 0.06, aisle: bay, from: bay });
    const seat = spot(far), way = wayToSeat(map, b, seat), from = wayToSeat(map, b, spot(last - far)).length, start = lead(way), come = free(openingOf(seat));
    const there = come + ((way.length - start) * M) / WALK_PACE_M, round = 2 * (((way.length - from) * M) / SELL_PACE_M + STOP_MIN);
    out.push({ seat, way, from, lead: start, come, there, leave: there + Math.max(0, Math.floor((home - there) / round)) * round });
  }
  tables.set(b, out);
  return out;
}

/** Where a seller is at a minute, or undefined where nobody sees them. */
export function sellerAt(s: Seller, minute: number): Omit<MovingPerson, "id"> | undefined {
  const { way, there, leave } = s;
  if (minute <= there) return alongWay(way, s.lead + ((minute - s.come) * WALK_PACE_M) / M);
  if (minute >= leave) { const d = ((minute - leave) * WALK_PACE_M) / M; return d > way.length ? undefined : alongWay(way, d, true); }
  const span = way.length - s.from, walk = (span * M) / SELL_PACE_M, t = (minute - there) % (2 * (walk + STOP_MIN));
  const away = t < STOP_MIN + walk, into = (away ? t : t - STOP_MIN - walk) - STOP_MIN;
  const spot = away ? alongWay(way, Math.max(0, into / walk) * span, true) : alongWay(way, s.from + Math.max(0, into / walk) * span);
  return spot && (into < 0 ? { ...spot, stride: undefined, heading: s.seat.heading, activity: "scanning" } : spot);
}
