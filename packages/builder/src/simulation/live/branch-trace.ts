// One arm of a What if branch, as it steps: a digest of each tick (every event, who is where, the crowd's counts) and
// what happened at the place the branch watches. Digests prove two arms held the same history; the place's records
// are what the comparison counts. Nothing here is estimated: each figure is a count of recorded events.
import type { ArmSales } from "./branch-sales.ts";
import type { LiveStep, SimEvent } from "./live-types.ts";

/** An arrival at the watched place (or one of its rooms). */
export interface BranchArrival { tick: number; person: string; staff: boolean }
/** A goal the engine settled for someone heading to the watched place. */
export interface BranchGoal { tick: number; person: string; place: string; outcome: "met" | "late" | "missed" }

/** One tick of an arm at the watched place, in the shape the Instruments' reading store ingests (`ReadingFrame`):
 * everyone in the place or on the way to it, waiting or not, and their vitals when the world publishes them. */
export interface ArmReading {
  tick: number;
  time: string;
  agents: { id: string; place?: string; to?: string; moving: boolean; waiting?: boolean }[];
  vitals?: Record<string, { mood: number; energy: number; hunger: number }>;
  tickMinutes?: number;
}

export interface ArmTrace {
  /** One digest per tick stepped, from tick 0. */
  digests: string[];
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
  /** From `from` on, who was still on the way to the place after each tick, so a window cut short counts at its end. */
  enRoute: string[][];
  /** The exact frame at tick `from` (who is where, to the coordinate), digested: what the paused run must show too. */
  moment?: string;
  /** From `from` on, each tick at the watched place for the Instruments, one arm's own observations. */
  readings: ArmReading[];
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

// The route planner names each answer by a hash of the compiled world, which arm B's rules change even on a world it
// shares with arm A. History is compared with that name left out; the query, answer, times, routes and positions it
// names are compared in full.
const LOOKUP = /"lookup":"[^"]*"/g;

/** What a tick holds that history must repeat: its events, where each named person is and the crowd's counts. */
export function stepDigest(step: LiveStep): string {
  const { frame, events } = step;
  return digestText(JSON.stringify([frame.tick, frame.agents, frame.crowd?.at ?? null, frame.crowd?.travelling ?? null, events]).replace(LOOKUP, '"lookup":""'));
}

/** Who stands where at a frame, to the coordinate: an arm's frame at the moment and the paused run's must match. */
export function momentDigest(frame: { tick: number; agents: readonly { id: string; place?: string | undefined; at?: readonly number[] | undefined }[] }): string {
  const agents = frame.agents.map((agent) => [agent.id, agent.place ?? "", agent.at ?? []]).sort((x, y) => String(x[0]).localeCompare(String(y[0])));
  return digestText(JSON.stringify([frame.tick, agents]));
}

export function traceArm(options: TraceOptions): { add(step: LiveStep): void; trace(): ArmTrace } {
  const { place, staff, from } = options;
  const out: ArmTrace = { readings: [], digests: [], minutes: [], arrivals: [], goals: [], cityGoals: [], staffOnShift: [], lines: [], places: [], enRoute: [] };
  return {
    add(step) {
      const tick = step.frame.tick;
      out.digests.push(stepDigest(step));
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
      if (tick === from) out.moment = momentDigest(step.frame);
      out.staffOnShift.push(step.frame.agents.filter((agent) => staff.has(agent.id) && inPlace(agent.place, place)).map((agent) => agent.id).sort());
      out.lines.push(step.events.map((event) => [event.kind, event.actor ?? "", event.target ?? ""].join(" ")));
      out.places.push(Object.fromEntries(step.frame.agents.map((agent) => [agent.id, agent.place ?? "on the way"])));
      const minute = (((step.sample.variables["local_minute"] ?? 0) % 1440) + 1440) % 1440, vitals = step.frame.vitals;
      const here = step.frame.agents.filter((agent) => inPlace(agent.place, place) || inPlace(agent.to, place));
      out.readings.push({ tick, time: String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(Math.floor(minute % 60)).padStart(2, "0"),
        // Read as the live Instruments read a drawn frame's agents (use-instrument-readings.ts), so both count alike.
        agents: here.map((agent) => {
          const raw: Record<string, unknown> = { ...agent };
          return { id: agent.id, moving: raw["moving"] === true, ...(agent.place !== undefined && { place: agent.place }), ...(agent.to !== undefined && { to: agent.to }),
            ...(raw["waiting"] === true && { waiting: true }) };
        }),
        ...(vitals && { vitals: Object.fromEntries(here.flatMap((agent) => { const v = vitals[agent.id]; return v ? [[agent.id, { mood: v.mood, energy: v.energy, hunger: v.hunger }]] : []; })) }),
        ...(step.frame.tickSeconds !== undefined && { tickMinutes: step.frame.tickSeconds / 60 }) });
      out.enRoute.push(step.frame.agents.filter((agent) => agent.place === undefined && inPlace(agent.to, place)).map((agent) => agent.id).sort());
    },
    trace: () => out,
  };
}
