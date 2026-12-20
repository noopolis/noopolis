// A What if branch: the moment it forks at, how long both arms run on, the place it watches and the one input arm B
// changes. Arm A is the design as it is. Both arms start from the same compiled design and seed, so they hold the
// same history up to the moment unless the change reaches back before it, which the comparison then reports.
import { bankingPackage, installedPackages, type CivicRule, type RoadChange, type RuleText, type Society, type Trip } from "@noopolis/model";
import { afterCivicEdit } from "./live-civic.ts";
import { MAX_WORLD_TICKS } from "./live-passes.ts";
import { scheduleTransmission, transmissionQueue, type Transmission } from "./live-transmission-schedule.ts";

/** A person who works an extra shift at a place, from `start` to `end` (clock times, "HH:MM"). */
export interface StaffChange { kind: "staff"; person: string; place: string; start: string; end: string }
/** A street section closed (or reopened) at the branch moment. */
export interface StreetChange { kind: "street"; section: string; closed: boolean; label: string }
/** A rule enacted at the branch moment; the rulebook before it holds until then. Only a design with a government has
 *  a rulebook: setting one up adds its house to the city, a second change no branch makes for the user. */
export interface RuleChange { kind: "rule"; rule: RuleText }
/** Every person's credit card limit set at the moment: a Banking setting, applied to the run's own accounts as the arm
 *  opens on them, so the design and its compiled world stay arm A's. */
export interface CreditChange { kind: "credit"; limit: number; /** Minutes after the moment it starts; absent, at the moment. */ after?: number }
/** A bulletin arm B sends `after` minutes past the moment, as a designer schedules one: on City TV for `minutes`, or to
 *  one household's building chat (`building`, the household's team id). */
export interface MessageChange { kind: "message"; text: string; sender: string; after: number; minutes: number; channel?: "tv" | "chat"; building?: string }
/** Rain over the city in arm B from `after` minutes past the moment: the climate model's drizzle and cloud cover held
 *  high from that tick on, so its rain, cloud, sun and wet ground follow from them. */
export interface WeatherChange { kind: "weather"; sky: "rain"; after: number }
/** A message the design already schedules after the moment, which arm B never sends: arm A sends it as scheduled. */
export interface WithholdChange { kind: "withhold"; id: string }
export type BranchChange = StaffChange | StreetChange | RuleChange | CreditChange | MessageChange | WeatherChange | WithholdChange;

/** The run minute a scheduled message goes out: its day and its clock time. */
export const transmissionMinute = (t: Pick<Transmission, "day" | "at">): number => (t.day ?? 0) * 1440 + Number(t.at.slice(0, 2)) * 60 + Number(t.at.slice(3, 5));
/** The messages the design schedules after run minute `until`, earliest first: the ones arm B can still withhold. */
export const pendingTransmissions = (society: Society, until: number): Transmission[] =>
  transmissionQueue(society).filter((t) => transmissionMinute(t) > until).sort((a, b) => transmissionMinute(a) - transmissionMinute(b));

/** The bulletin a message change schedules, issued at the run minute `until` the moment starts. */
export function branchBulletin(change: MessageChange, until: number): Transmission {
  const minute = Math.ceil(until + change.after), day = Math.floor(minute / 1440), clock = minute - day * 1440;
  const at = String(Math.floor(clock / 60)).padStart(2, "0") + ":" + String(clock % 60).padStart(2, "0");
  const sent = { id: "what-if-bulletin", day, at, text: change.text, sender: change.sender, minutes: change.minutes, issued: Math.floor(until) };
  if (change.channel !== "chat") return { ...sent, channel: "tv" };
  if (!change.building) throw Error("Choose the building chat the message goes to.");
  return { ...sent, channel: "chat", building: change.building };
}

export interface BranchPlan {
  /** The place whose entries, staff and trips the arms count. */
  place: string;
  /** The tick both arms fork at; arm B's change takes effect here. */
  at: number;
  /** Ticks both arms run on after the moment. */
  window: number;
  change: BranchChange;
  /** Changes both arms make at the moment, before arm B's own: settings the comparison holds equal. */
  shared?: readonly CreditChange[];
  /** Arm pairs to run, each pair on its own seed; the first keeps the design's seed. */
  trials: number;
  /** Set when the window asked for ran past the run's day and was cut to end with it: the ticks asked for. */
  asked?: number;
  /** The arm the change applies to; absent, B. With "A", arm A (and its control) carry the change and B runs the run as it is. */
  changed?: "A" | "B";
}

/** The most arm pairs one comparison runs: each pair replays the run twice, so the cost stays bounded. */
export const MAX_TRIALS = 20;

/** The plan with its window of `wanted` ticks fitted: cut to end with the run's session (`sessionTicks`, one world) and
 *  marked `asked` when it ran past it. A world steps ticks 0 to at + window - 1, and Simfile holds MAX_WORLD_TICKS of
 *  them, so tick 99,999 is the last a window may read. Throws when the plan cannot run. */
export function planWindow(asked: BranchPlan, wanted: number, sessionTicks: number): BranchPlan {
  if (asked.trials > MAX_TRIALS) throw Error("At most " + MAX_TRIALS + " pairs of runs can be compared at once.");
  const room = sessionTicks - asked.at;
  if (room < 1) throw Error("The moment is past the end of this run's session.");
  const plan: BranchPlan = wanted <= room ? { ...asked, window: wanted } : { ...asked, window: room, asked: wanted };
  if (plan.at + plan.window > MAX_WORLD_TICKS) throw Error("The window runs past tick " + (MAX_WORLD_TICKS - 1).toLocaleString("en") + ", the last one world holds. Pick a shorter window or an earlier moment.");
  return plan;
}

/** The seed of trial `index`: the design's own first, then seeds derived from it, the same for both arms. */
export const trialSeed = (seed: string | undefined, index: number): string | undefined =>
  index === 0 ? seed : (seed ?? "noopolis") + "/trial-" + index;

const homeOf = (society: Society, personId: string): string | undefined => {
  const person = society.people.find((each) => each.id === personId);
  return person?.trips?.[0]?.from ?? person?.teamIds.find((id) => society.teams.find((team) => team.id === id)?.groupType === "Household");
};

/** The clock minute of the run (from the first day's midnight) that tick `at` starts. */
export const momentMinute = (startMinute: number, minutesPerTick: number, at: number): number => startMinute + at * minutesPerTick;

/** Arm B's design: arm A's with the change, or the same design when the change happens in the engine (a street).
 *  `until` is the run minute the moment starts, which a rule needs. */
export function branchDesign(society: Society, change: BranchChange, until = 0): Society {
  if (change.kind === "street" || change.kind === "credit" || change.kind === "weather") return society;
  if (change.kind === "withhold") {
    const queue = transmissionQueue(society);
    if (!queue.some((t) => t.id === change.id)) throw Error("That message is no longer scheduled, so there is nothing to withhold.");
    return { ...society, liveSession: { ...society.liveSession, transmissions: queue.filter((t) => t.id !== change.id) } };
  }
  if (change.kind === "message") {
    const transmissions = scheduleTransmission(transmissionQueue(society), branchBulletin(change, until));
    return { ...society, liveSession: { ...society.liveSession, transmissions } };
  }
  if (change.kind === "rule") {
    const civics = society.civics;
    if (!civics) throw Error("This city has no government, so it has no rulebook to change. Set one up under Government first.");
    const before: CivicRule[] = civics.rulebook.rules;
    const rules = [...before.filter((rule) => rule.id !== change.rule.id), { ...change.rule, version: 1 }];
    return afterCivicEdit({ ...society, civics: { ...civics, rulebook: { ...civics.rulebook, rules } } }, before, until);
  }
  const home = homeOf(society, change.person);
  if (!home) throw Error("This person has no home to start the shift from.");
  const trips = society.people.find((person) => person.id === change.person)?.trips ?? [];
  // The shift walks the way the person already walks between home and the place; with no such trip it plans a
  // quarter hour, which only sets when the engine counts the arrival late.
  const leg = (from: string, to: string): Pick<Trip, "mode" | "minutes"> => {
    const known = trips.find((trip) => trip.from === from && trip.to === to) ?? trips.find((trip) => trip.from === to && trip.to === from);
    return { mode: known?.mode ?? "Walk", minutes: known?.minutes ?? 15 };
  };
  const shift: Trip[] = [
    { id: "what-if-shift", from: home, to: change.place, departure: change.start, ...leg(home, change.place), channels: [] },
    { id: "what-if-shift-end", from: change.place, to: home, departure: change.end, ...leg(change.place, home), channels: [] },
  ];
  const people = society.people.map((person) => person.id !== change.person ? person
    : { ...person, trips: [...person.trips ?? [], ...shift].sort((a, b) => a.departure.localeCompare(b.departure)) });
  const teams = society.teams.map((team) => team.id !== change.place ? team : {
    ...team,
    bundles: team.bundles?.map((bundle) => bundle.bundle !== "counter-service" ? bundle : {
      ...bundle, params: { ...bundle.params, staff: [...new Set([...(asList(bundle.params?.["staff"])), change.person])] },
    }),
  });
  return { ...society, people, teams };
}

const asList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : []);

/** A credit limit an arm sets, and the tick it starts on. */
export interface ArmCredit { limit: number; tick: number }

/** The credit limits an arm sets, in order: the shared changes, then in arm B its own; each from the moment or its
 *  minutes after it, at `minutesPerTick`. */
export function armCredits(plan: Pick<BranchPlan, "at" | "change" | "shared" | "changed">, arm: "A" | "control" | "B", minutesPerTick: number): ArmCredit[] {
  const own = (plan.changed ?? "B") === "A" ? arm !== "B" : arm === "B";
  const changes = [...plan.shared ?? [], ...(own && plan.change.kind === "credit" ? [plan.change] : [])];
  return changes.map((change) => ({ limit: change.limit, tick: plan.at + Math.round((change.after ?? 0) / minutesPerTick) }));
}

/** Arm B's engine changes at the moment: a street's closure; none for a design change. */
export const branchRoads = (change: BranchChange, at: number): RoadChange[] =>
  change.kind === "street" ? [{ tick: at, section: change.section, closed: change.closed }] : [];

/** Who staffs `place` in arm A's design: its counter's staff, its members and those who work there. */
export function placeStaff(society: Society, place: string): Set<string> {
  const team = society.teams.find((each) => each.id === place);
  const counter = team?.bundles?.find((bundle) => bundle.bundle === "counter-service");
  return new Set([...asList(counter?.params?.["staff"]), ...society.people.filter((person) => person.teamIds.includes(place) || person.work === place).map((person) => person.id)]);
}

/** Whether money can move in this design's runs at all: wages and sales need the Banking package. Even with it they
 *  are written by the mind run, which no branch arm runs, so a branch reports payments only as absent. */
export const movesMoney = (society: Society): boolean => installedPackages(society).includes(bankingPackage.id);
