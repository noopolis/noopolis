// One arm of a What if branch, as it steps: a digest of each tick (every event, who is where, the crowd's counts) and
// what happened at the place the branch watches. Digests prove two arms held the same history; the place's records
// are what the comparison counts. Nothing here is estimated: each figure is a count of recorded events.
import type { ArmSales } from "./branch-sales.ts";
import { isTransmissionEvent } from "./live-transmissions.ts";
import type { FrameAgent, LiveStep, LiveWeather, SimEvent } from "./live-types.ts";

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
  /** What a body's needs are read from, as the page reads them off a live frame (agent-needs.ts): the clock, the weather
   *  and the frame's own agents at or bound for the place. */
  needs: { localMinute: number; daylight?: { minute: number }; weather?: LiveWeather; agents: FrameAgent[] };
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
  /** The bulletin events the arm's session wrote (live-transmissions.ts), every tick: origins, deliveries and receipts by
   *  presence. Arms run no minds, so no message passes a bulletin on and no share is ever among them. */
  transmissions: SimEvent[];
  /** What the arm settled in money, when the page asked for it; absent means not measured. */
  sales?: ArmSales;
  /** Where the place's door stands, (x, y, z) in metres. From the compiled layout when it has one: the walk node the place
   *  is bound to, known from tick 0. Otherwise learned from the run: each entrant's last outdoor pose before they stepped in (x, y, z),
   *  and the tick it was first known. Absent: neither, so passing cannot be measured. */
  door?: { tick: number; points: number[][]; source: "layout" | "entrants" };
  /** From `from` on, each tick someone on foot outdoors stood at a door point (`atDoor`: PASS_RADIUS along the ground,
   *  LEVEL_GAP in height) while neither heading to
   *  the place nor leaving it, staff and anyone in a vehicle left out. Whether they entered is read from `arrivals`, so
   *  nobody counts twice. */
  nearDoor: { tick: number; person: string }[];
}

/** How close to a door point along the ground, in metres, counts as walking past it. */
export const PASS_RADIUS = 8;
/** How far above or below a door, in metres, still counts as its level: under a storey, so a walker on the floor above
 *  or below (a lift landing over a street door, a terrace over a shopfront) never passes it. */
export const LEVEL_GAP = 2;
const DOOR_MERGE = 1;
const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
/** The (x, y, z) of a point or pose when all three are finite numbers, else undefined: a height lost on the way (NaN,
 *  or null once it has been through JSON) is unknown, never ground level. */
export const position = (point: readonly unknown[] | undefined): [number, number, number] | undefined => {
  const [x, y, z] = point ?? [];
  return typeof x === "number" && typeof y === "number" && typeof z === "number" && [x, y, z].every(Number.isFinite) ? [x, y, z] : undefined;
};
/** Whether a pose (x, y, z, heading) is at a door point (x, y, z): within PASS_RADIUS on the ground and LEVEL_GAP in
 *  height. A pose or point without a finite position is never at the door. */
export const atDoor = (point: readonly unknown[], pose: readonly unknown[]): boolean => {
  const door = position(point), at = position(pose);
  return !!door && !!at && Math.hypot(door[0] - at[0], door[2] - at[2]) <= PASS_RADIUS && Math.abs(door[1] - at[1]) <= LEVEL_GAP;
};
const onFoot = (agent: { mode?: string | undefined; vehicleId?: string | undefined }): boolean => (agent.mode === undefined || agent.mode === "walk") && agent.vehicleId === undefined;

/** The door of `place` in a compiled session: the walk node it is bound to, as (x, y, z) in metres; undefined when it has
 *  none or the layout gives that node no height, since a door at an unknown level cannot be told from the floor above. */
export function layoutDoor(input: { places?: Record<string, unknown>; walkNodes?: number[]; walkHeights?: number[] }, place: string): [number, number, number] | undefined {
  const meta = input.places?.[place], at = meta && typeof meta === "object" && "at" in meta ? meta.at : undefined;
  if (typeof at !== "number") return undefined;
  return position([input.walkNodes?.[2 * at], input.walkHeights?.[at], input.walkNodes?.[2 * at + 1]]);
}

export interface TraceOptions {
  place: string;
  staff: ReadonlySet<string>;
  /** The first tick whose staff presence is kept (the branch moment). */
  from: number;
  /** Simulated minutes one tick stands for, as the live frame note carries it. */
  tickMinutes?: number;
  /** The place's door in the compiled layout (`layoutDoor`), (x, y, z); absent, it is learned from entrants. */
  door?: readonly [number, number, number];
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
  const { place, staff, from, tickMinutes, door } = options;
  const out: ArmTrace = { readings: [], digests: [], minutes: [], arrivals: [], goals: [], cityGoals: [], staffOnShift: [], lines: [], places: [], enRoute: [], transmissions: [], nearDoor: [],
    ...(door && { door: { tick: 0, points: [[...door]], source: "layout" as const } }) };
  // Who stood outdoors at a known position on the last tick stepped, and that tick: an arrival shows where its door
  // stands only from the entrant's own sample on the tick just before it. Someone absent from that frame, a tick
  // skipped, a pose missing or not finite, or a person indoors leaves no sample, so no older position is ever reused.
  let outdoors = new Map<string, [number, number, number]>(), sampled = -1;
  return {
    add(step) {
      const tick = step.frame.tick;
      out.digests.push(stepDigest(step));
      out.minutes.push(step.sample.variables["local_minute"] ?? NaN);
      out.transmissions.push(...step.events.filter(isTransmissionEvent));
      for (const event of step.events) {
        const actor = event.actor;
        if (!actor) continue;
        if (event.kind === "presence.arrived" && inPlace(placeOf(event), place)) {
          if (tick > 0) out.arrivals.push({ tick, person: actor, staff: staff.has(actor) });
          const pose = sampled === tick - 1 ? outdoors.get(actor) : undefined;
          if (pose && out.door?.source !== "layout") {
            out.door ??= { tick, points: [], source: "entrants" };
            if (!out.door.points.some((point) => distance(point, pose) < DOOR_MERGE)) out.door.points.push(pose);
          }
        }
        const outcome = event.kind === "goal.met" ? "met" : event.kind === "goal.late" ? "late" : event.kind === "goal.missed" ? "missed" : undefined;
        if (!outcome) continue;
        const goal = { tick, person: actor, place: placeOf(event), outcome } as const;
        if (inPlace(goal.place, place)) out.goals.push(goal);
        if (tick >= from) out.cityGoals.push(goal);
      }
      const points = out.door?.points, seen = new Map<string, [number, number, number]>();
      for (const agent of step.frame.agents) {
        if (agent.place !== undefined || !agent.at) continue;
        if (tick >= from && points && onFoot(agent) && !staff.has(agent.id) && !inPlace(agent.to, place) && !inPlace(agent.from, place)
          && [agent.at, ...agent.trail ?? []].some((pose) => points.some((point) => atDoor(point, pose)))) out.nearDoor.push({ tick, person: agent.id });
        const known = position(agent.at);
        if (known) seen.set(agent.id, known);
      }
      outdoors = seen;
      sampled = tick;
      if (tick < from) return;
      if (tick === from) out.moment = momentDigest(step.frame);
      out.staffOnShift.push(step.frame.agents.filter((agent) => staff.has(agent.id) && inPlace(agent.place, place)).map((agent) => agent.id).sort());
      out.lines.push(step.events.map((event) => [event.kind, event.actor ?? "", event.target ?? ""].join(" ")));
      out.places.push(Object.fromEntries(step.frame.agents.map((agent) => [agent.id, agent.place ?? "on the way"])));
      const minute = (((step.sample.variables["local_minute"] ?? 0) % 1440) + 1440) % 1440, vitals = step.frame.vitals;
      const here = step.frame.agents.filter((agent) => inPlace(agent.place, place) || inPlace(agent.to, place));
      out.readings.push({ tick, time: String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(Math.floor(minute % 60)).padStart(2, "0"),
        // Read as the live frame note maps a frame's agents for the Instruments (mind-bridge.ts), so both count alike:
        // moving while bound somewhere and in no place, waiting while held at a door.
        agents: here.map((agent) => ({ id: agent.id, moving: agent.place === undefined && agent.to !== undefined,
          ...(agent.place !== undefined && { place: agent.place }), ...(agent.to !== undefined && { to: agent.to }), ...(agent.awaitingEntry && { waiting: true }) })),
        ...(vitals && { vitals: Object.fromEntries(here.flatMap((agent) => { const v = vitals[agent.id]; return v ? [[agent.id, { mood: v.mood, energy: v.energy, hunger: v.hunger }]] : []; })) }),
        ...(tickMinutes !== undefined && { tickMinutes }),
        needs: { localMinute: step.sample.variables["local_minute"] ?? 0, ...(step.frame.daylight && { daylight: { minute: step.frame.daylight.minute } }),
          ...(step.frame.weather && { weather: step.frame.weather }), agents: here } });
      out.enRoute.push(step.frame.agents.filter((agent) => agent.place === undefined && inPlace(agent.to, place)).map((agent) => agent.id).sort());
    },
    trace: () => out,
  };
}
