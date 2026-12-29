// An open-ended live session. Simfile bounds one world to a fixed number of ticks, so a session with no length plays
// in passes: each pass is a fresh world of `passTicks` ticks (whole days where the clock allows, so the time of day
// carries on), seeded apart so no two days repeat, and the session shifts each pass's ticks and clock onto its own
// count. Every pass holds about what a one-day session holds, so a long run keeps its memory bounded.
import { mergeRoadChanges, type RoadChange } from "@noopolis/model";
import { parse } from "yaml";
import type { AppliedActs, FrameVehicle, Journey, LiveSession, LiveStep, NetworkPost, SessionInput, SessionSettings, SimEvent } from "./live-types.ts";
import { shiftThrough } from "./live-through-traffic.ts";
import { passTransmissions, transmissionReach } from "./live-transmission-schedule.ts";

/** The most ticks one Simfile browser world runs. */
export const MAX_WORLD_TICKS = 100_000;

/** The pass length of an open-ended session whose first pass needs `first` ticks: whole days up to Simfile's bound. */
export function sessionPassTicks(first: number, minutesPerTick: number): number {
  const day = 1440 / minutesPerTick;
  if (!Number.isInteger(day) || day > MAX_WORLD_TICKS) return Math.min(MAX_WORLD_TICKS, Math.max(first, Math.ceil(day)));
  return Math.min(Math.ceil(first / day), Math.floor(MAX_WORLD_TICKS / day)) * day;
}

/** The session's length in ticks, or undefined when it runs until paused or reset. */
export const sessionLength = (settings: Pick<SessionSettings, "ticks" | "passTicks">): number | undefined =>
  settings.passTicks ? undefined : settings.ticks;

/**
 * The input that records a session's run for download: a fixed-length session records its full length (`settings.ticks`,
 * matching `Export` and `simfile run --local`), while an open-ended session keeps its pass length and records every tick
 * it has played, one Simfile world per pass.
 */
export function recordedInput(input: SessionInput, playedTicks: number): SessionInput {
  if (!input.settings.passTicks) return input;
  return { ...input, settings: { ...input.settings, ticks: Math.max(1, Math.floor(playedTicks)) } };
}

// The state each edited section was last left in, from the start of a new pass.
function carriedRoadChanges(edits: readonly RoadChange[]): RoadChange[] {
  const last = new Map<string, RoadChange>();
  for (const change of edits) last.set(change.section, { ...change, tick: 0 });
  return [...last.values()];
}

// A pass's step on the session's own count: its tick, clock and the ticks travellers and vehicles departed or stopped at.
export function shiftStep(step: LiveStep, base: number, tickSeconds: number): LiveStep {
  if (!base) return step;
  const seconds = base * tickSeconds;
  const journey = <T extends Journey>(item: T): T => item.departedAt === undefined ? item : { ...item, departedAt: item.departedAt + base };
  const vehicle = (car: FrameVehicle): FrameVehicle => {
    const moved = { ...journey(car), ...(car.recentExchanges && { recentExchanges: car.recentExchanges.map(vehicle) }) };
    return car.dwellSince === undefined ? moved : { ...moved, dwellSince: car.dwellSince + base, ...(car.dwellUntil !== undefined && { dwellUntil: car.dwellUntil + base }) };
  };
  const { frame, sample } = step;
  return {
    ...step,
    ...(step.events.some(e => e.kind === "road.accident") && { events: step.events.map(e => e.kind === "road.accident"
      ? { ...e, payload: { ...e.payload, tick: (e.payload.tick ?? frame.tick) + base } } : e) }),
    sample: { ...sample, tick: sample.tick + base, sim_time: sample.sim_time + seconds, ...(sample.flows && { flows: shiftThrough(sample.flows, base) }) },
    frame: {
      ...frame, tick: frame.tick + base, agents: frame.agents.map(journey),
      ...(frame.flows && { flows: shiftThrough(frame.flows, base) }),
      ...(frame.simTime !== undefined && { simTime: frame.simTime + seconds }),
      ...(frame.vehicles && { vehicles: frame.vehicles.map(vehicle) }),
    },
  };
}

// A pass after the first draws its own seed from the session's, so each day plays out differently but the same way twice.
function passSeed(input: SessionInput, pass: number): string {
  const clock = (parse(input.world) as { clock?: { seed?: unknown } } | null)?.clock;
  const seed = input.seed ?? (typeof clock?.seed === "string" && clock.seed ? clock.seed : "noopolis");
  return seed + "#" + pass;
}

/** The original day, including its crowd from tick zero, for a reset or any later pass. */
export function wholeDay(input: SessionInput): SessionInput {
  const { laterDays, ...first } = input;
  if (!laterDays) return input;
  const settings = { ...input.settings, ...laterDays.settings };
  delete settings.crowdFrom;
  if (!laterDays.settings?.underWay) delete settings.underWay;
  return { ...first, ...laterDays, settings };
}

export function inputForPass(input: SessionInput, pass: number, ticks: number, before: readonly string[] = []): SessionInput {
  if (input.laterDays) {
    if (pass > 0) input = wholeDay(input);
    else { input = { ...input }; delete input.laterDays; }
  }
  const offset = pass * (input.settings.passTicks ?? ticks) * (input.minutesPerTick ?? 1 / 60);
  const day = input.settings.populationDay;
  const transmissions = input.settings.transmissions && passTransmissions(input.settings.transmissions, pass * (input.settings.passTicks ?? ticks), ticks);
  return { ...input, ...(pass > 0 && { seed: passSeed(input, pass) }), ...(before.length && { transmissionsBefore: [...before] }), settings: { ...input.settings, ticks,
    ...(day && input.settings.passTicks && { populationDay: { ...day, offset } }), ...(transmissions && { transmissions }),
  } };
}

/** The tick the pass holding `tick` starts on: 0 for a session of one world. */
export const passStart = (tick: number, settings: Pick<SessionSettings, "passTicks">): number =>
  settings.passTicks ? Math.floor(Math.max(0, tick) / settings.passTicks) * settings.passTicks : 0;

/** The tick a session asked for `tick` opens on: the start of its pass, or of an earlier one whose bulletin still airs
 *  or waits to be seen there, since that pass's world must play it first. */
export function passOpening(input: SessionInput, tick: number): number {
  const { passTicks, transmissions = [] } = input.settings;
  let start = passStart(tick, input.settings);
  for (let earlier = start; passTicks; start = earlier) {
    for (const t of transmissions) if (t.tick < start && transmissionReach(t) >= start) earlier = Math.min(earlier, passStart(t.tick, input.settings));
    if (earlier === start) break;
  }
  return start;
}

/** Plays `input` open-ended from the pass `passOpening` gives for tick `from`, opening each pass's world with `open`. A pass
 * carries only the roads and the bulletin ids written before it, so a session that starts at a later pass plays it as
 * one played through. */
export function openPasses(input: SessionInput, passTicks: number, open: (pass: SessionInput) => LiveSession, from = 0): LiveSession {
  const tickSeconds = (input.minutesPerTick ?? 1 / 60) * 60;
  // The bulletins earlier passes delivered, on the session's count: each world starts its own ledger empty.
  let delivered: SimEvent[] = [], passLedger: SimEvent[] = [], posted: NetworkPost[] = [], passPosts: NetworkPost[] = [];
  const passInput = (pass: number): SessionInput => inputForPass(input, pass, passTicks, delivered.flatMap((e) => e.event_id ?? []));
  let pass = Math.floor(passOpening(input, from) / passTicks), live = open(passInput(pass)), edits: RoadChange[] = [];
  const base = (): number => pass * passTicks;
  // The body acts earlier passes applied, on the session's count.
  const applied: AppliedActs[] = [];
  const shiftActs = (acts: readonly AppliedActs[]): AppliedActs[] => acts.map((entry) => ({ ...entry, tick: entry.tick + base() }));
  // The pass that plays the next tick: once one has played all its ticks, the next starts with the roads as they were left.
  const current = (): LiveSession => {
    if (!live.done) return live;
    applied.push(...shiftActs(live.appliedActs()));
    delivered = [...delivered, ...passLedger]; passLedger = []; posted = [...posted, ...passPosts]; passPosts = [];
    live = open(passInput(++pass));
    if (edits.length) live.scheduleNavigation(carriedRoadChanges(edits));
    return live;
  };
  // A pass's last step ends its world, never the session.
  const shift = (step: LiveStep): LiveStep => {
    const moved = shiftStep(step, base(), tickSeconds), ledger = step.frame.transmissions, posts = step.frame.transmissionMessages;
    if (ledger) passLedger = ledger.map((e) => ({ ...e, payload: { ...e.payload, tick: (e.payload.tick ?? 0) + base() } }));
    if (posts) passPosts = posts.map((p) => ({ ...p, tick: p.tick + base() }));
    const all = [...delivered, ...passLedger], heard = [...posted, ...passPosts];
    return { ...moved, frame: { ...moved.frame, ...((ledger || all.length) && { transmissions: all, transmissionMessages: heard }) }, done: false };
  };
  const seekCoarse: NonNullable<LiveSession["seekCoarse"]> = (target, loop, onSample, sampleEvery, handoff, onEvents) => {
    const pass = current(), from = base();
    // A seek stops at the end of this pass; the caller's next chunk carries on in the next.
    const local = Math.min(passTicks, Math.max(pass.tick, Math.floor(target) - from));
    return shift(pass.seekCoarse!(local, loop, onSample && ((step) => onSample(shift(step))), sampleEvery, handoff, onEvents));
  };
  return {
    step: (loop) => shift(current().step(loop)),
    ...(live.seekCoarse && { seekCoarse }),
    supportsCoarseSeek: live.supportsCoarseSeek,
    get wasmCoreActive() { return live.wasmCoreActive; },
    get warnings() { return live.warnings; },
    get organization() { return live.organization; },
    get tick() { return base() + live.tick; },
    get done() { return false; },
    scheduleNavigation(changes) {
      const pass = current(), from = base();
      edits = mergeRoadChanges(edits, changes);
      return pass.scheduleNavigation(changes.map((change) => ({ ...change, tick: Math.max(0, change.tick - from) })));
    },
    act: (acts) => current().act(acts),
    transmit(list) {
      input = { ...input, settings: { ...input.settings, transmissions: [...list] } };
      return current().transmit?.(passTransmissions(list, base(), passTicks)) ?? [];
    },
    appliedActs: () => [...applied, ...shiftActs(live.appliedActs())],
    runRecord: () => live.runRecord(),
  };
}
