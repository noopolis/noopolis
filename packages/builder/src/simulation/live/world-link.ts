// Linked worlds: one saved world sends its weather to another, one way. The engine runs each world alone (and its
// payload is pinned), so the page works the link out before the receiving session starts: it runs the sender's
// weather on its own clock and seed, reads it at each update, and writes each reading into the receiver's world as a
// rule that fires once. A rule's `rule.fired` event is the receipt (`link_<link>_t<sender tick>`), so the run, its
// record and its replay all hold every delivery. Nothing else crosses: no people, memories, messages or clock.
import { parse } from "yaml";
import type { LiveSession, SessionInput } from "./live-types.ts";

export type LinkEvery = 15 | 60 | 360;
export interface WorldLink { id: string; source: string; target: string; carries: "weather"; every: LinkEvery; state: "active" | "paused" }
export interface WorldLinks { links: WorldLink[]; accepts: Record<string, string[]> }
export interface WeatherEngine { createSession(input: SessionInput): LiveSession }
/** One delivery: when the sender read it (its session's tick and minute) and what it sent. */
export interface LinkDelivery { rule: string; sourceTick: number; minute: number; values: Record<string, number> }

type Doc = Record<string, unknown>;
type SimGenerator = { variable?: string; when?: unknown; [key: string]: unknown };
/** Deliveries one link carries at most: hourly updates cover four days, 15 minutes one day. */
export const LINK_DELIVERIES = 96;
const MAX_DAYS = 4;
const SENT = /^(weather_|temperature)/;
const WEATHER = /^(weather_|temperature|local_minute|daylight_|link_)/;

/** Why `link` cannot join `links`, or nothing when it can. One sender per receiver, no loops, no chains. */
export function linkProblem(links: readonly WorldLink[], link: Pick<WorldLink, "id" | "source" | "target" | "carries">): string | undefined {
  const others = links.filter((other) => other.id !== link.id);
  if (link.carries !== "weather") return "Only weather can cross a link in this build.";
  if (link.source === link.target) return "A world cannot link to itself.";
  if (others.some((other) => other.source === link.source && other.target === link.target)) return "These worlds are already linked.";
  if (others.some((other) => other.source === link.target && other.target === link.source)) return "That would send weather back the way it came.";
  if (others.some((other) => other.target === link.target)) return "That world already receives weather from another world.";
  if (others.some((other) => other.target === link.source)) return "This world receives weather, so it cannot pass weather on.";
  if (others.some((other) => other.source === link.target)) return "That world sends weather, so it cannot receive it.";
  return undefined;
}

/** The link `target` receives and allows, when it is active and valid; else nothing. */
export function incomingLink(state: WorldLinks, target: string): WorldLink | undefined {
  const link = state.links.find((candidate) => candidate.target === target);
  if (!link || link.state !== "active" || !state.accepts[target]?.includes(link.source)) return undefined;
  return linkProblem(state.links, link) ? undefined : link;
}

const doc = (world: string): Doc => {
  const parsed: unknown = world.trimStart().startsWith("{") ? JSON.parse(world) : parse(world);
  if (!parsed || typeof parsed !== "object") throw Error("The world is not a Simfile.");
  return parsed as Doc;
};
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};
const generators = (world: Doc): Record<string, SimGenerator> => record(world["generators"]) as Record<string, SimGenerator>;
const clockOf = (world: Doc): { seed?: unknown } => record(world["clock"]);

/** A world of `world`'s weather alone, on its own clock: the same weather its full session plays, at a fraction of the cost. */
export function weatherWorld(world: string): Doc {
  const full = doc(world);
  const variables = Object.fromEntries(Object.entries(record(full["variables"])).filter(([id]) => WEATHER.test(id)));
  const kept = Object.fromEntries(Object.entries(generators(full)).filter(([, generator]) => WEATHER.test(generator.variable ?? "")));
  const rules = Object.fromEntries(Object.entries(record(full["rules"])).filter(([id]) => id.startsWith("link_")));
  return { simfile_version: full["simfile_version"], name: "weather", clock: full["clock"], variables, generators: kept, ...(Object.keys(rules).length && { rules }) };
}

const seedOf = (input: SessionInput, world: Doc): string => {
  const seed = clockOf(world).seed;
  return input.seed ?? (typeof seed === "string" && seed ? seed : "noopolis");
};
// Each pass of an open-ended session is seeded apart, as live-passes.ts does.
const passSeed = (base: string, pass: number): string => pass === 0 ? base : base + "#" + pass;
const minutesPerTick = (input: SessionInput): number => input.minutesPerTick ?? 1 / 60;
const passMinutes = (input: SessionInput): number => (input.settings.passTicks ?? input.settings.ticks) * minutesPerTick(input);
const weatherInput = (input: SessionInput, world: Doc, seed: string, ticks: number): SessionInput => ({
  settings: { version: 1, world: "Simfile", ticks, startMinute: input.settings.startMinute, warnings: [], worldOnly: true },
  world: JSON.stringify(world), manifests: {}, seed, organizationRoot: "", publicVariables: [], places: {},
});

/** The days the receiver's link covers at an update every `every` minutes. */
export const linkDays = (every: LinkEvery): number => Math.min(MAX_DAYS, Math.ceil(LINK_DELIVERIES * every / 1440));

// Runs steps that yield between slices of work to the end, at once.
function drain<T>(steps: Generator<void, T, void>): T {
  for (;;) { const next = steps.next(); if (next.done) return next.value; }
}
const SLICE_TICKS = 400;

/** What the sender sends at each update of its first days, read from its own weather on its own clock and seed. */
export const linkDeliveries = (engine: WeatherEngine, link: WorldLink, source: SessionInput): LinkDelivery[] =>
  drain(deliverySteps(engine, link, source));

/** The same, yielding every few hundred ticks, so a page can run it in slices. */
export function* deliverySteps(engine: WeatherEngine, link: WorldLink, source: SessionInput): Generator<void, LinkDelivery[], void> {
  const world = weatherWorld(source.world), seed = seedOf(source, doc(source.world)), perTick = minutesPerTick(source);
  const pass = passMinutes(source), open = !!source.settings.passTicks, total = linkDays(link.every) * 1440;
  // The first update at the start, then on the sender's clock: on the hour for an hourly link.
  const start = source.settings.startMinute ?? 0, first = ((link.every - start % link.every) % link.every) || link.every;
  const slots: number[] = [0];
  for (let minute = first; slots.length < LINK_DELIVERIES && minute < total && (open || minute < pass); minute += link.every) slots.push(minute);
  // Only what the sender's generators write crosses; the receiver derives the rest by its own formulas.
  const written = new Set(Object.values(record(world["generators"]) as Record<string, SimGenerator>).map((generator) => generator.variable ?? ""));
  const deliveries: LinkDelivery[] = [];
  for (let index = 0; index < slots.length;) {
    const which = Math.floor((slots[index] ?? 0) / pass), passTicks = Math.round(pass / perTick);
    const session = engine.createSession(weatherInput(source, world, passSeed(seed, which), passTicks));
    let tick = 0;
    for (; index < slots.length && Math.floor((slots[index] ?? 0) / pass) === which; index++) {
      const minute = slots[index] ?? 0, local = Math.round((minute - which * pass) / perTick);
      let variables: Record<string, number> = {};
      while (tick <= local && !session.done) {
        variables = session.step().sample.variables;
        if (++tick % SLICE_TICKS === 0) yield;
      }
      const sourceTick = Math.round(minute / perTick);
      const values = Object.fromEntries(Object.entries(variables).filter(([id, value]) => SENT.test(id) && written.has(id) && Number.isFinite(value)));
      deliveries.push({ rule: `link_${link.id}_t${sourceTick}`, sourceTick, minute, values });
    }
  }
  return deliveries;
}

// The probe: one seeded draw on a world's first tick. Draws are keyed by the run seed and the generator, so the
// receiver's world draws the same value in every pass with the same seed, and a pass can tell which day it plays.
const PROBE = {
  link_elapsed: { scope: "global", initial: 0, range: "0..1000000", derive: { eq: "t / 60" } },
  link_probe: { scope: "global", initial: 0, range: "0..1" },
  link_on: { scope: "global", initial: 0, range: "0..1" },
};
const PROBE_GENERATORS = {
  link_probe: { kind: "stochastic", variable: "link_probe", uniform: [0, 1], when: { variable: "link_probe", below: 1e-12 } },
};

/** The probe each pass of the receiver's first `days` draws. */
export function passProbes(engine: WeatherEngine, target: SessionInput, days: number): number[] {
  const world = doc(target.world), seed = seedOf(target, world), passes = Math.ceil(days * 1440 / passMinutes(target));
  const probe = { simfile_version: world["simfile_version"], name: "probe", clock: world["clock"], variables: PROBE, generators: PROBE_GENERATORS };
  return Array.from({ length: target.settings.passTicks ? passes : 1 }, (_, pass) => {
    const session = engine.createSession(weatherInput(target, probe, passSeed(seed, pass), 3));
    session.step();
    return session.step().sample.variables["link_probe"] ?? 0;
  });
}

const EPSILON = 1e-9;
const bounds = (range: unknown): number[] => typeof range === "string" ? range.split("..").map(Number) : [];
const widened = (own: unknown, theirs: unknown): unknown => {
  const [a = NaN, b = NaN] = bounds(own), [c = a, d = b] = bounds(theirs);
  return Number.isFinite(a + b + c + d) ? Math.min(a, c) + ".." + Math.max(b, d) : own;
};
const band = (probe: number): unknown[] => [{ variable: "link_probe", above: probe - EPSILON }, { variable: "link_probe", below: probe + EPSILON }];

/** `target`'s world receiving `deliveries`: its own weather holds while a delivery holds it, and comes back on days the
 *  link does not cover. Every delivery is one rule that fires once, on the receiver's tick at the sender's minute. */
export function linkedWorld(target: SessionInput, source: SessionInput, deliveries: readonly LinkDelivery[], probes: readonly number[]): string {
  const world = doc(target.world), sent = new Set(deliveries.flatMap((delivery) => Object.keys(delivery.values)));
  const sourceVariables = record(doc(source.world)["variables"]);
  const variables = { ...record(world["variables"]), ...PROBE };
  // The receiver keeps its own declarations, so its own weather comes back unchanged; a sent value's range widens to
  // hold the sender's, so no delivery is clamped.
  for (const id of sent) {
    const own: unknown = Object.getOwnPropertyDescriptor(variables, id)?.value, theirs = record(sourceVariables[id]);
    Object.assign(variables, { [id]: own ? { ...record(own), range: widened(record(own)["range"], theirs["range"]) } : theirs });
  }
  const gated = Object.fromEntries(Object.entries(generators(world)).map(([id, generator]) => {
    if (!sent.has(generator.variable ?? "")) return [id, generator];
    const off = { variable: "link_on", below: 0.5 };
    return [id, { ...generator, when: generator.when ? { all: [generator.when, off] } : off }];
  }));
  const pass = passMinutes(target), rules: Record<string, unknown> = { ...record(world["rules"]) };
  probes.forEach((probe, index) => {
    rules[`link_on_${index}`] = { fire: "once", when: { all: band(probe) }, do: [{ action: "variable:set", variable: "link_on", value: 1 }] };
  });
  for (const delivery of deliveries) {
    const which = Math.floor(delivery.minute / pass), probe = probes[which];
    if (probe === undefined) continue;
    const at = { variable: "link_elapsed", above: delivery.minute - which * pass - 0.001 };
    rules[delivery.rule] = { fire: "once", when: { all: [...band(probe), at] },
      do: Object.entries(delivery.values).map(([variable, value]) => ({ action: "variable:set", variable, value })) };
  }
  return JSON.stringify({ ...world, variables, generators: { ...gated, ...PROBE_GENERATORS }, rules });
}

/** The receiver's session input with `link` applied, or the input as it was when the link cannot apply. */
export const linkedInput = (engine: WeatherEngine, link: WorldLink, target: SessionInput, source: SessionInput): SessionInput =>
  drain(linkedInputSteps(engine, link, target, source));

/** The same, in slices. */
export function* linkedInputSteps(engine: WeatherEngine, link: WorldLink, target: SessionInput, source: SessionInput): Generator<void, SessionInput, void> {
  const deliveries = yield* deliverySteps(engine, link, source);
  if (!deliveries.length) return target;
  const probes = passProbes(engine, target, linkDays(link.every));
  yield;
  return { ...target, world: linkedWorld(target, source, deliveries, probes) };
}
