// How many vehicles drive in a modern city at each hour: the trips of its residents, and through traffic for the rest
// of a measured day. The day curve is the City of Paris's: how full its streets are, hour by hour (share of the time a
// car stands or drives over a counter), over 15.3 million hourly counts from November 2025 to December 2026, all days,
// local time, without the ring road, the fullest hour as 1. Source: opendata.paris.fr, "Comptage routier - Données
// trafic issues des capteurs permanents", read on 29 December 2026.
import type { ThroughFlow } from "../../../core/index.ts";

export const STREETS_BY_HOUR: readonly number[] = [
  .51, .41, .30, .24, .18, .16, .20, .33, .52, .73, .78, .82, .87, .89, .84, .86, .93, .98, 1, .98, .89, .69, .53, .51,
];
/** What drives there, as shares of all of it. */
const SHARES = { car: .84, van: .1, taxi: .06 } as const;
/** Vehicles on each kilometre of lane in the fullest hour: as many as the residents of a city bring in its morning peak
 * (the mean from 8 to 9 h of a session that opens at 5:30); any other city takes that of Berlin. */
const PEAK_PER_KM: Readonly<Record<string, number>> = { berlin: 2.7, paris: 27, amsterdam: 2.3, tokyo: .85, "new-york": 1, florence: 5.9, "buenos-aires-almagro": 1.6 };

/** The vehicles that drive on `km` of a city's lanes in each hour of the day, residents and through traffic together. */
export function vehiclesByHour(cityId: string, km: number): Record<keyof typeof SHARES, number[]> {
  const hours = (share: number): number[] => STREETS_BY_HOUR.map((full) => Math.round(km * (PEAK_PER_KM[cityId] ?? PEAK_PER_KM["berlin"]!) * full * share * 10) / 10);
  return { car: hours(SHARES.car), van: hours(SHARES.van), taxi: hours(SHARES.taxi) };
}

/** The through vehicles of a kind on each road: `most` at once lately, and those on a road that began their way at a tick. */
export interface ThroughRoads { readonly most: Int32Array; readonly since: (start: number) => Int32Array }

const known = new WeakMap<ThroughFlow, Map<string, ThroughRoads>>();
/** Shares the through vehicles of a kind out over the roads. One that has set out drives its road to the end, whatever
 * their number is by then: nobody comes or goes on the way. */
export function throughRoads(flow: ThroughFlow, mode: string, share: (count: number) => Int32Array): ThroughRoads {
  let kinds = known.get(flow);
  if (!kinds) known.set(flow, kinds = new Map());
  let roads = kinds.get(mode);
  if (!roads) {
    const { from, every } = flow, stretches = (flow.counts[mode] ?? [0]).map(share);
    roads = {
      most: stretches[0]!.map((_, r) => Math.max(...stretches.map((counts) => counts[r]!))),
      since: (start) => stretches[Math.min(stretches.length - 1, Math.max(0, Math.ceil((from - start) / every)))]!,
    };
    kinds.set(mode, roads);
  }
  return roads;
}
