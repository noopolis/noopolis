// Fills the streets of a modern city up to a measured day (worlds/engines/street/layout/through-traffic.ts): every
// quarter of an hour the world worker counts the residents who drive and sends out the rest as through traffic. It rides
// in the flows of the sample, so a recording holds it, and an older recording, which has none, plays as it did.
import type { SessionInput, SimSample, ThroughFlow } from "./live-types.ts";

const QUARTER = 15, KEPT = 16;

export interface ThroughStreets {
  /** Whether the residents who drive are counted at a tick, which then needs its full sample. */
  due(tick: number): boolean;
  add(sample: SimSample): void;
}

/** The value of a list of hours at a minute of the day, each hour's own at its middle. */
const atMinute = (hours: readonly number[], minute: number): number => {
  const hour = ((minute / 60 - .5) % 24 + 24) % 24, at = Math.floor(hour), now = hours[at]!;
  return now + (hours[(at + 1) % 24]! - now) * (hour - at);
};

export function throughStreets({ settings, minutesPerTick = 1 / 60 }: Pick<SessionInput, "settings" | "minutesPerTick">): ThroughStreets | undefined {
  const hours = settings.vehiclesByHour;
  if (!hours) return undefined;
  const every = Math.max(1, Math.round(QUARTER / minutesPerTick));
  const wanted = (mode: string, quarter: number): number => atMinute(hours[mode]!, settings.startMinute + (quarter + .5) * every * minutesPerTick);
  let now: ThroughFlow | undefined;
  return {
    due: (tick) => tick % every === 0,
    add(sample) {
      const quarter = Math.floor(sample.tick / every), from = quarter * every;
      if (now?.from !== from) {
        const last = now, passed = last ? (from - last.from) / every : 0, drive = (sample.flows ?? sample.crowd)?.byProfile;
        // The quarters before this one as they were counted, or as the day has them before the session opened.
        const counts = Object.fromEntries(Object.keys(hours).map((mode) => [mode, Array.from({ length: KEPT }, (_, back) =>
          back ? (back >= passed ? last?.counts[mode]?.[back - passed] : undefined) ?? Math.round(wanted(mode, quarter - back))
            : Math.round(Math.max(0, wanted(mode, quarter) - (drive?.[mode] ?? 0))))]));
        now = { from, every, counts };
      }
      sample.flows = { ...(sample.flows ?? { byProfile: { ...sample.crowd?.byProfile }, byCorridor: {} }), through: now! };
    },
  };
}

/** The through traffic of a pass that began at tick `base`, on the count of its session. */
export const shiftThrough = <T extends { through?: ThroughFlow | undefined }>(flows: T, base: number): T =>
  flows.through ? { ...flows, through: { ...flows.through, from: flows.through.from + base, ...(flows.through.road && { road: { ...flows.through.road, start: flows.through.road.start + base } }) } } : flows;
