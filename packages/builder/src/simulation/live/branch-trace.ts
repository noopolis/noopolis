// One arm of a What if branch, as it steps: a digest of each tick (every event, who is where, the crowd's counts) and
// what happened at the place the branch watches. Digests prove two arms held the same history; the place's records
// are what the comparison counts. Nothing here is estimated: each figure is a count of recorded events.
import type { ArmSales } from "./branch-sales.ts";
import type { LiveStep, SimEvent } from "./live-types.ts";

/** An arrival at the watched place (or one of its rooms). */
export interface BranchArrival { tick: number; person: string; staff: boolean }
/** A goal the engine settled for someone heading to the watched place. */
export interface BranchGoal { tick: number; person: string; place: string; outcome: "met" | "late" | "missed" }

export interface ArmTrace {
  /** One digest per tick stepped, from tick 0. */
  digests: string[];
  /** Per tick, a digest of what happened and where everyone is, positions left out. */
  events: string[];
  /** The ticks' clock minutes, as the engine's `local_minute` reads them. */
  minutes: number[];
  arrivals: BranchArrival[];
  /** Goals settled for trips to the watched place. */
  goals: BranchGoal[];
  /** Goals settled anywhere in the city, from `from` on. */
  cityGoals: BranchGoal[];
  /** Staff present at the watched place after each tick, from `from` on. */
  staffOnShift: string[][];
  /** From `from` on, each tick's events as `kind actor target` lines and where each named person is. */
  lines: string[][];
  places: Record<string, string>[];
  /** Who was still on the way to the place at the last tick: trips not finished in the window. */
  enRoute: string[];
  /** What the arm settled in money, when the page asked for it; absent means not measured. */
  sales?: ArmSales;
}

export interface TraceOptions {
  place: string;
  staff: ReadonlySet<string>;
  /** The first tick whose staff presence is kept (the branch moment). */
  from: number;
}

const FNV_OFFSET = 0xcbf29ce484222325n, FNV_PRIME = 0x100000001b3n, MASK = 0xffffffffffffffffn;

/** FNV-1a, 64 bit, over a string's UTF-16 code units: equal history gives equal digests in Node and in browsers. */
export function digestText(text: string): string {
  let hash = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) hash = ((hash ^ BigInt(text.charCodeAt(i))) * FNV_PRIME) & MASK;
  return hash.toString(16).padStart(16, "0");
}

const placeOf = (event: SimEvent): string => {
  const place = (event.payload as { place?: unknown }).place;
  return typeof event.target === "string" ? event.target : typeof place === "string" ? place : "";
};
const inPlace = (where: string | undefined, place: string): boolean => !!where && (where === place || where.startsWith(place + "/"));

// Two kinds of generated names change with the design without changing what anyone does: the compiler names each
// trip's rule by its place in the design (c1, c2, ...), so a trip added to arm B renames the ones after it, and the
// route planner names each answer by a hash of the compiled world and each place's door by its index among the
// world's spots. History is compared with these left out; the queries, answers, times, routes and positions they
// name are compared in full.
const RULE_NAME = /(?<=["':])c\d+(?=")/g, LOOKUP = /"lookup":"[^"]*"/g, SPOTS = /"spots":\{[^}]*\}/g;

/** What a tick holds that history must repeat: its events, where each named person is and the crowd's counts. */
export function stepDigest(step: LiveStep): string {
  const { frame, events } = step;
  return digestText(JSON.stringify([frame.tick, frame.agents, frame.crowd?.at ?? null, frame.crowd?.travelling ?? null, events]).replace(RULE_NAME, "rule").replace(LOOKUP, '"lookup":""').replace(SPOTS, '"spots":{}'));
}

/** What a tick holds apart from exact positions: each person's place and journey, and each event's kind and parties. */
export function eventDigest(step: LiveStep): string {
  const where = step.frame.agents.map((agent) => [agent.id, agent.place ?? "", agent.from ?? "", agent.to ?? ""]);
  const named = (id: string | undefined): string => (id && /^c\d+$/.test(id) ? "rule" : id ?? "");
  const happened = step.events.map((event) => [event.kind, named(event.actor), named(event.target)]);
  return digestText(JSON.stringify([step.frame.tick, where, happened]));
}

export function traceArm(options: TraceOptions): { add(step: LiveStep): void; trace(): ArmTrace } {
  const { place, staff, from } = options;
  const out: ArmTrace = { digests: [], events: [], minutes: [], arrivals: [], goals: [], cityGoals: [], staffOnShift: [], lines: [], places: [], enRoute: [] };
  return {
    add(step) {
      const tick = step.frame.tick;
      out.digests.push(stepDigest(step));
      out.events.push(eventDigest(step));
      out.minutes.push(step.sample.variables["local_minute"] ?? NaN);
      for (const event of step.events) {
        const actor = event.actor;
        if (!actor) continue;
        if (event.kind === "presence.arrived" && inPlace(placeOf(event), place)) {
          if (tick > 0) out.arrivals.push({ tick, person: actor, staff: staff.has(actor) });
        }
        const outcome = event.kind === "goal.met" ? "met" : event.kind === "goal.late" ? "late" : event.kind === "goal.missed" ? "missed" : undefined;
        if (!outcome) continue;
        const goal = { tick, person: actor, place: placeOf(event), outcome } as const;
        if (inPlace(goal.place, place)) out.goals.push(goal);
        if (tick >= from) out.cityGoals.push(goal);
      }
      if (tick < from) return;
      out.staffOnShift.push(step.frame.agents.filter((agent) => staff.has(agent.id) && inPlace(agent.place, place)).map((agent) => agent.id).sort());
      out.lines.push(step.events.map((event) => [event.kind, event.actor ?? "", event.target ?? ""].join(" ").replace(/\bc\d+\b/g, "rule")));
      out.places.push(Object.fromEntries(step.frame.agents.map((agent) => [agent.id, agent.place ?? "on the way"])));
      out.enRoute = step.frame.agents.filter((agent) => agent.place === undefined && inPlace(agent.to, place)).map((agent) => agent.id).sort();
    },
    trace: () => out,
  };
}
