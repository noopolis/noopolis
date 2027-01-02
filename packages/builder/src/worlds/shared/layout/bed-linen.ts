// One history per mattress, read from the local clock. A seek or a new observer needs no history of drawn frames.
import type { Person } from "@noopolis/model";
import { liveNoise, smooth } from "../../core/index.ts";
import type { PlacedBed } from "./interior-types.ts";
import { robotPillowOffset } from "./robot-measures.ts";

export type LinenHabit = "make" | "leave" | "wash";
export interface Sleeper { person: Pick<Person, "traits" | "id">; wake: number; bed: PlacedBed }
export interface LinenPlan {
  berths: readonly PlacedBed[]; keeper: PlacedBed; habit: LinenHabit; start: number; replace: number;
}
export interface LinenState {
  plan: LinenPlan;
  stage: "sleep" | "mess" | "making" | "made" | "stripping" | "bare" | "fresh";
  straight: number;
  gather: number;
  basket: number;
  progress: number;
}

export function linenHabit(person: Sleeper["person"], seed: string, day: number): LinenHabit {
  const traits = person.traits?.join(" ") ?? "";
  if (/evasive|lazy|untidy|messy|slovenly/iu.test(traits)) return "leave";
  const draw = liveNoise(seed, person.id, "linen");
  const neat = /organi[sz]ed|orderly|tidy|meticulous|neat|methodical/iu.test(traits);
  if (!neat && draw < .38) return "leave";
  // A regular change of linen, staggered across the week. Some people change a bed more often.
  const interval = !neat && draw > .86 ? 3 : 7;
  return (day + Math.floor(draw * interval)) % interval === 0 ? "wash" : "make";
}

// Keep the clock with the observer. Saved plan values contain no schedule or project.
const occupancy = new WeakMap<LinenPlan, (minute: number) => boolean>();
export function linenPlan(sleepers: readonly Sleeper[], seed: string, day: number, occupied?: (minute: number) => boolean): LinenPlan {
  const habits = sleepers.map(({ person }) => linenHabit(person, seed, day));
  const index = Math.max(0, habits.includes("wash") ? habits.indexOf("wash") : habits.indexOf("make"));
  const start = Math.max(...sleepers.map(({ wake }) => wake)) + 2;
  const plan = { berths: sleepers.map(s => s.bed), keeper: sleepers[index]!.bed, habit: habits[index]!, start, replace: start + 110 };
  if (occupied) occupancy.set(plan, occupied);
  return plan;
}

export const LINEN_MINUTES = 6;
export function linenAt(plan: LinenPlan, minute: number): LinenState {
  const { start, replace, habit } = plan;
  const m = (minute % 1440 + 1440) % 1440;
  if (m < start - 2 || occupancy.get(plan)?.(m))
    return { plan, stage: "sleep", straight: 0, gather: 0, basket: 0, progress: 0 };
  const work = (from: number): number => smooth(from + 1, from + LINEN_MINUTES - .25, m);
  const first = work(start), fresh = work(replace);
  const wash = habit === "wash";
  const stage = m < start || habit === "leave" ? "mess"
    : m < start + LINEN_MINUTES ? wash ? "stripping" : "making"
    : !wash ? "made" : m < replace ? "bare" : m < replace + LINEN_MINUTES ? "fresh" : "made";
  return { plan, stage, straight: habit === "leave" ? 0 : wash ? fresh : first, gather: wash ? first - fresh : 0,
    basket: wash ? smooth(.56, .96, first) : 0, progress: m < replace ? first : fresh };
}

/** A local frame in room units, origin on the top sheet between pillows, +x across and +z towards the foot. */
export function linenFrame({ at, cover, heading, scale }: PlacedBed) {
  const c = Math.cos(heading), s = Math.sin(heading), forward = robotPillowOffset * scale;
  const origin = [at[0] + c * forward + s * cover.offset, at[1], at[2] + s * forward - c * cover.offset] as const;
  const unit = cover.length / 1.81;
  return { origin, unit, width: cover.width / unit, heading, point(x: number, y: number, z: number): [number, number, number] {
    return [origin[0] - (s * x + c * z) * unit, origin[1] + y * unit, origin[2] + (c * x - s * z) * unit];
  } };
}

export interface OpenFlat {
  books?: ReadonlyMap<string, { at: readonly number[]; turn: readonly number[]; side: number }>;
  meals?: ReadonlyMap<string, { elapsed: number; duration: number }>;
  night?: { minute: number; seed: string; partners: ReadonlyMap<string, string> };
  floor?: Partial<Pick<import("./city-floors.ts").WorldFloor, "frame" | "ceiling" | "partitions" | "passages">> | undefined;
  eye?: readonly number[] | undefined;
  front?: readonly number[];
  pending?: boolean;
  preload?: boolean;
  beds: LinenState[];
  fixtures: readonly import("./city-solids.ts").PlacedFixture[];
  near: boolean;
  lockdown?: boolean;
  residents?: boolean;
  pyjamas?: ReadonlySet<string>;
  dishes?: readonly import("./dish-spots.ts").DishSpot[];
  things?: readonly import("./thing-spots.ts").ThingSpot[];
}
