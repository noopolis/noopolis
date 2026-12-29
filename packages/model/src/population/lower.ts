// Pure lowering helpers from Noopolis population spreads, anchors and activities to Simfile 0.2 values.
import type { PlaceAffordance } from "../project/place-kinds.ts";
import {
  populationWeekdays,
  type AnchorSpec,
  type DurationSpread,
  type PlaceChoice,
  type PopulationActivity,
  type SpeedSpread,
  type TimeSpread,
} from "./schema.ts";

export interface PopulationPlace {
  id: string;
  district?: string | undefined;
  use?: string | undefined;
  kind?: string | undefined;
  isHome?: boolean | undefined;
  capacity?: number | undefined;
  busyness?: number | undefined;
  affordances: readonly PlaceAffordance[];
}

const EXCLUDED_CROWD_MODES = new Set(["bicycle", "car", "cart", "horse", "boat", "lift"]);
const MIN_WALK_SPEED = 0.3;
const MAX_WALK_SPEED = 3;
const DEFAULT_WALK_MPS = 1.34;

export const roundTo = (value: number, digits = 3): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const clampSpeed = (value: number): number => roundTo(Math.min(MAX_WALK_SPEED, Math.max(MIN_WALK_SPEED, value)), 3);

export function formatDurationMinutes(minutes: number): string {
  const clamped = Math.max(0, roundTo(minutes, 2));
  if (clamped === 0) return "0s";
  if (clamped >= 60 && Number.isInteger(clamped) && clamped % 60 === 0) return `${clamped / 60}h`;
  if (clamped < 1) return `${Math.max(1, Math.round(clamped * 60))}s`;
  return `${clamped}m`;
}

function parseClockMinutes(clock: string): number {
  const [h = 0, m = 0] = clock.split(":").map(Number);
  return h * 60 + m;
}

function formatClockMinutes(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(wrapped / 60)).padStart(2, "0") + ":" + String(wrapped % 60).padStart(2, "0");
}

function shiftClock(clock: string, offsetMinutes: number): string {
  return formatClockMinutes(parseClockMinutes(clock) - offsetMinutes);
}

export function lowerTimeSpread(spread: TimeSpread, offsetMinutes: number, wholeDay = false): string | { uniform: [string, string] } | { normal: [string, string] } {
  const offset = Math.round(offsetMinutes);
  if (typeof spread === "string") return shiftClock(spread, offset);
  if ("from" in spread) {
    const rawLow = parseClockMinutes(spread.from) - offset;
    const rawHigh = parseClockMinutes(spread.to) - offset;
    // A morning window ending shortly before session start (within 3 hours) clamps to tick 0 instead of wrapping to 23:xx.
    // A list of a whole day misses nothing: what ends before its start is the end of that day.
    if (!wholeDay && rawLow < 0 && rawHigh <= 0 && rawLow >= -180 && rawHigh >= rawLow) return "00:00";
    const low = ((rawLow % 1440) + 1440) % 1440;
    const high = ((rawHigh % 1440) + 1440) % 1440;
    if (low === high) return formatClockMinutes(low);
    if (low < high) return { uniform: [formatClockMinutes(low), formatClockMinutes(high)] };
    return high > 0 ? { uniform: ["00:00", formatClockMinutes(high)] } : formatClockMinutes(low);
  }
  const mean = shiftClock(spread.mean, offset);
  return spread.sd > 0 ? { normal: [mean, formatDurationMinutes(spread.sd)] } : mean;
}

// A station and its following appointment are drawn independently. Without an authored
// trip estimate, finish the transfer window a train headway before appointments begin.
export function railTransferTime(start: TimeSpread, startMinute: number, takes: number | undefined, headway: number) {
  const appointment = lowerTimeSpread(start, startMinute);
  const lead = takes ?? headway;
  const before = (time: string, minutes: number) => formatClockMinutes(Math.max(0, parseClockMinutes(time) - minutes));
  if (typeof appointment === "string") return before(appointment, lead);
  if ("normal" in appointment) return { normal: [before(appointment.normal[0], lead), appointment.normal[1]] };
  const [first, last] = appointment.uniform;
  const width = takes === undefined ? parseClockMinutes(last) - parseClockMinutes(first) : 0;
  const from = before(first, lead + width), to = before(last, lead + width);
  return from === to ? from : { uniform: [from, to] };
}

export function lowerDurationSpread(spread: DurationSpread, deltaMinutes = 0): string | { uniform: [string, string] } | { normal: [string, string] } {
  if (typeof spread === "number") return formatDurationMinutes(Math.max(0, spread + deltaMinutes));
  if ("from" in spread) {
    const low = Math.max(0, spread.from + deltaMinutes);
    const high = Math.max(low, spread.to + deltaMinutes);
    return low === high ? formatDurationMinutes(low) : { uniform: [formatDurationMinutes(low), formatDurationMinutes(high)] };
  }
  const mean = Math.max(0, spread.mean + deltaMinutes);
  return spread.sd > 0 ? { normal: [formatDurationMinutes(mean), formatDurationMinutes(spread.sd)] } : formatDurationMinutes(mean);
}

export function lowerWalkSpeed(spread: SpeedSpread | undefined, multiplier: number, scale: number): number | { uniform: [number, number] } | { normal: [number, number] } {
  const factor = multiplier * scale;
  if (spread === undefined) return clampSpeed(DEFAULT_WALK_MPS * factor);
  if (typeof spread === "number") return clampSpeed(spread * factor);
  if ("from" in spread) {
    const low = clampSpeed(spread.from * factor);
    const high = clampSpeed(spread.to * factor);
    return low < high ? { uniform: [low, high] } : low;
  }
  const mean = clampSpeed(spread.mean * factor);
  const sd = roundTo(Math.max(0, spread.sd * factor), 3);
  return sd > 0 ? { normal: [mean, sd] } : mean;
}

const offersAffordance = (place: PopulationPlace, need: string): boolean => {
  if (need === "home" && place.isHome) return true;
  if (place.kind === need || place.use === need) return true;
  return place.affordances.some((a) => a.kind === need || a.satisfies.includes(need));
};

export function resolveAnchorPlaces(anchor: AnchorSpec, places: readonly PopulationPlace[]): string[] | Record<string, number> {
  const byAffordance = places.filter((p) => offersAffordance(p, anchor.affordance));
  const byKinds = anchor.kinds ? byAffordance.filter((p) => (p.use && anchor.kinds?.includes(p.use)) || (p.kind && anchor.kinds?.includes(p.kind))) : byAffordance;
  const byDistricts = anchor.districts ? byKinds.filter((p) => p.district && anchor.districts?.includes(p.district)) : byKinds;
  if (anchor.places) {
    for (const id of anchor.places) if (!byDistricts.some(p => p.id === id)) throw Error(`No eligible ${anchor.affordance} at ${id}`);
    return [...new Set(anchor.places)].sort();
  }
  const chosen = byDistricts.length ? byDistricts : byKinds.length ? byKinds : byAffordance.length ? byAffordance : places;
  const sorted = [...chosen].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (anchor.weightBy !== "capacity") return sorted.map((p) => p.id);
  const weights: Record<string, number> = {};
  for (const place of sorted) weights[place.id] = Math.max(1, roundTo(place.capacity ?? 1, 2));
  return weights;
}

export function resolvePlaceChoice(
  choice: PlaceChoice,
  places: readonly PopulationPlace[],
  avgLikes: Readonly<Record<string, number>>,
  avgAversion: number,
): Record<string, number> {
  const matching = places.filter((p) => choice.affordance.some((need) => offersAffordance(p, need)));
  const pool = matching.length ? matching : places.filter((p) => !p.isHome);
  const candidates = pool.length ? pool : places;
  const scored = candidates.map((place) => {
    let utility = 0;
    const seen = new Set<string>();
    for (const affordance of place.affordances) {
      for (const tag of [affordance.kind, ...affordance.satisfies]) {
        if (seen.has(tag)) continue;
        seen.add(tag);
        utility += avgLikes[tag] ?? 0;
      }
    }
    utility -= avgAversion * (place.busyness ?? 0);
    return { id: place.id, weight: Math.max(0.01, roundTo(Math.exp(Math.max(-4, Math.min(4, utility))), 2)) };
  });
  const limit = choice.candidates ?? 12;
  const kept = scored
    .sort((a, b) => b.weight - a.weight || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, limit)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return Object.fromEntries(kept.map((item) => [item.id, item.weight]));
}

export function safeAnchorName(preferred: string, placeIds: ReadonlySet<string>): string {
  if (!placeIds.has(preferred)) return preferred;
  let candidate = `anchor-${preferred}`;
  for (let i = 2; placeIds.has(candidate); i++) candidate = `anchor-${preferred}-${i}`;
  return candidate;
}

export function normalizeModes(
  groupModes: Readonly<Record<string, number>> | undefined,
  traitModes: Readonly<Record<string, number>>,
  available: ReadonlySet<string>,
): Record<string, number> | undefined {
  const merged: Record<string, number> = { ...groupModes, ...traitModes };
  const result: Record<string, number> = {};
  for (const mode of [...available].sort()) {
    if (EXCLUDED_CROWD_MODES.has(mode)) {
      result[mode] = 0;
      continue;
    }
    if (merged[mode] !== undefined) result[mode] = roundTo(merged[mode], 3);
  }
  const hasNonZero = [...available].some((mode) => (result[mode] ?? 1) > 0);
  if (!hasNonZero) result.walk = 1;
  return Object.keys(result).length ? result : undefined;
}

export function lowerGoal(
  activity: PopulationActivity,
  anchors: { home: string; work?: string | undefined },
  places: readonly PopulationPlace[],
  avgLikes: Readonly<Record<string, number>>,
  avgAversion: number,
  startMinute: number,
  wholeDay = false,
): Record<string, unknown> {
  let at: string | Record<string, number>;
  if (activity.at === "home") at = anchors.home;
  else if (activity.at === "work") at = anchors.work ?? anchors.home;
  else at = resolvePlaceChoice(activity.at, places, avgLikes, avgAversion);

  const goal: Record<string, unknown> = { at };
  if (activity.notBefore !== undefined) goal.not_before = lowerTimeSpread(activity.notBefore, startMinute, wholeDay);
  if (activity.at !== "home" || activity.notBefore === undefined) {
    goal.by = lowerTimeSpread(activity.start, startMinute, wholeDay);
  }
  if (activity.earlyMinutes !== undefined) goal.early = formatDurationMinutes(activity.earlyMinutes);
  if (activity.lateMinutes !== undefined) goal.late = formatDurationMinutes(activity.lateMinutes);
  if (activity.giveUpMinutes !== undefined) goal.give_up = formatDurationMinutes(activity.giveUpMinutes);
  const stayValue = lowerDurationSpread(activity.stay);
  if (stayValue !== "0s") goal.stay = stayValue;
  if (activity.days && activity.days.length < 7) {
    const on = [...new Set(activity.days.map((d) => populationWeekdays.indexOf(d)))].sort((a, b) => a - b);
    goal.days = { every: 7, on };
  }
  if (activity.takes !== undefined) {
    goal.takes = typeof activity.takes === "number"
      ? formatDurationMinutes(activity.takes)
      : { about: formatDurationMinutes(activity.takes.about), error: formatDurationMinutes(activity.takes.error) };
  }
  if (activity.through?.length) {
    goal.through = activity.through.map((entry) =>
      typeof entry === "string" ? entry : { at: entry.at, detour: formatDurationMinutes(entry.detourMinutes) });
  }
  return goal;
}

function earliestGoalMinute(by: unknown): number | undefined {
  if (typeof by === "string") return parseClockMinutes(by);
  if (by && typeof by === "object") {
    if ("uniform" in by && Array.isArray(by.uniform) && typeof by.uniform[0] === "string") {
      return parseClockMinutes(by.uniform[0]);
    }
    if ("normal" in by && Array.isArray(by.normal) && typeof by.normal[0] === "string") {
      return parseClockMinutes(by.normal[0]);
    }
  }
  return undefined;
}

/**
 * Prepends a deterministic, zero-stay home wake-up gate so cohort members stay asleep at tick 0
 * and plan their first trip on demand across the opening window instead of all at once.
 */
export function staggerWakeGoal(
  homeAnchor: string,
  firstGoal: Record<string, unknown> | undefined,
  maxWindowMinutes: number,
): Record<string, unknown> | undefined {
  if (!firstGoal || firstGoal.at === homeAnchor || firstGoal.not_before !== undefined) return undefined;
  const earliest = earliestGoalMinute(firstGoal.by);
  const endMinute = earliest !== undefined && earliest >= 35
    ? Math.max(2, Math.min(Math.round(maxWindowMinutes), earliest - 20))
    : Math.max(2, Math.min(3, Math.round(maxWindowMinutes)));
  return {
    at: homeAnchor,
    not_before: { uniform: ["00:01", formatClockMinutes(endMinute)] },
  };
}
