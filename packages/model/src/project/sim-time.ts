import type { SimClock } from "./simfile.ts";

const seconds: Record<string, number> = { ms: .001, s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

export function tickSeconds(clock: SimClock): number {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/.exec((clock.sim_per_tick || clock.tick) as string);
  if (!match || !Number(match[1])) throw Error("World time per tick must be positive.");
  return Number(match[1]) * (seconds[match[2] as string] as number);
}

export function tickMinutes(clock: SimClock): number {
  return tickSeconds(clock) / 60;
}
