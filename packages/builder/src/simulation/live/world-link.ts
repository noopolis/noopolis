// Linked worlds: one saved world sends its weather to another, one way. The engine runs each world alone (and its
// payload is pinned), so the page works the link out before the receiving session starts: it runs the sender's
// weather on its own clock and seed, reads it at each update, and writes each reading into the receiver's world as a
// rule that fires once. A rule's `rule.fired` event is the receipt (`link_<link>_t<sender tick>`), so the run, its
// record and its replay all hold every delivery. The sender tick is the tick of the sender's own weather model at that
// minute of its clock, run on its seed; it is not the sender's live session, which may stand paused anywhere. The
// receiver keeps the spans its run took a link in (`runs`); where one ended, a rule that fires once hands the weather
// back to the receiver's own generators (`link_<link>_local_<cause>_r<receiver tick>`). Nothing else crosses: no people,
// memories, messages or clock.
import { parse } from "yaml";
import type { LiveSession, SessionInput } from "./live-types.ts";

export type LinkEvery = 15 | 60 | 360;
export interface WorldLink { id: string; source: string; target: string; carries: "weather"; every: LinkEvery; state: "active" | "paused" }
/** Why a span ended: the sender paused its link, the receiver stopped receiving, or the link was disconnected. */
export type LinkEnd = "paused" | "stopped" | "disconnected";
/** A span of a receiver's run on one link: from its elapsed minute when the link started (absent: from the run's start)
 *  to the minute it went back to its own weather, and why. Only updates inside it cross. */
export interface LinkSpan { link: string; source: string; every: LinkEvery; from?: number; until?: number; cause?: LinkEnd }
/** A receipt a receiver played last: its rule, the sender's weather-model tick it read, the elapsed minute it fired on
 *  and the receiver's clock minute it was applied at. */
export interface LinkReceipt { rule: string; sourceTick: number; minute: number; appliedAt: number }
/** The links, the senders each receiver itself allowed, each link's last receipt as its receiver played it, and the
 *  spans each receiver's run took a link in. */
export interface WorldLinks { links: WorldLink[]; allows: Record<string, string[]>; received: Record<string, LinkReceipt>; runs: Record<string, LinkSpan[]> }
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

/** Whether `link`'s receiver itself allowed its sender. */
export const linkAllowed = (state: WorldLinks, link: WorldLink): boolean => !!state.allows[link.target]?.includes(link.source);

/** The link `target` receives and allows, when it is active and valid; else nothing. */
export function incomingLink(state: WorldLinks, target: string): WorldLink | undefined {
  const link = state.links.find((candidate) => candidate.target === target);
  if (!link || link.state !== "active" || !linkAllowed(state, link)) return undefined;
  return linkProblem(state.links, link) ? undefined : link;
}

const EVERY: readonly LinkEvery[] = [15, 60, 360];
const isLink = (value: unknown): value is WorldLink => {
  const link = value as Partial<WorldLink> | null;
  return !!link && typeof link.id === "string" && /^[a-z0-9]+$/.test(link.id) && typeof link.source === "string" && typeof link.target === "string"
    && link.carries === "weather" && EVERY.includes(link.every as LinkEvery) && (link.state === "active" || link.state === "paused");
};
const ENDS: readonly LinkEnd[] = ["paused", "stopped", "disconnected"];
const isSpan = (value: unknown): value is LinkSpan => {
  const span = value as Partial<LinkSpan> | null;
  return !!span && typeof span.link === "string" && /^[a-z0-9]+$/.test(span.link) && typeof span.source === "string" && EVERY.includes(span.every as LinkEvery)
    && (span.from === undefined || Number.isFinite(span.from)) && (span.cause === undefined ? span.until === undefined : ENDS.includes(span.cause))
    && (span.until === undefined || Number.isFinite(span.until));
};
const isReceipt = (value: unknown): value is LinkReceipt => {
  const receipt = value as Partial<LinkReceipt> | null;
  return !!receipt && typeof receipt.rule === "string" && Number.isFinite(receipt.sourceTick) && Number.isFinite(receipt.minute) && Number.isFinite(receipt.appliedAt);
};
const strings = (list: unknown): string[] => Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];

/** The saved links. Only `allows` grants: the `accepts` a build before receiver consent wrote, from the sender's own
 *  activation, grants nothing, so those receivers confirm again. Anything unreadable reads as no links. */
export function parseLinks(text: string | null): WorldLinks {
  try {
    const parsed = record(JSON.parse(text ?? "null"));
    const allows = Object.fromEntries(Object.entries(record(parsed["allows"])).map(([target, list]) => [target, strings(list)] as const).filter(([, list]) => list.length));
    const received = Object.fromEntries(Object.entries(record(parsed["received"])).filter(([, receipt]) => isReceipt(receipt)));
    const runs = Object.fromEntries(Object.entries(record(parsed["runs"])).map(([target, list]) => [target, Array.isArray(list) ? list.filter(isSpan) : []] as const)
      .filter(([, list]) => list.length));
    return { links: (Array.isArray(parsed["links"]) ? parsed["links"] : []).filter(isLink), allows, received, runs } as WorldLinks;
  } catch { return { links: [], allows: {}, received: {}, runs: {} }; }
}

const endOf = (state: WorldLinks, span: LinkSpan): LinkEnd => {
  const link = state.links.find((each) => each.id === span.link);
  return !link ? span.cause ?? "disconnected" : link.state === "paused" ? "paused" : !linkAllowed(state, link) ? "stopped" : "disconnected";
};
/** The spans `target`'s run takes in now, given the elapsed `minute` its clock shows when a span starts or ends. A
 *  session that has not `played` starts its run again, so its spans start again; one that has keeps what it played. */
export function linkPlan(state: WorldLinks, target: string, played: boolean): { changes: boolean; spans(minute: number): LinkSpan[] } {
  const link = incomingLink(state, target), spans = state.runs[target] ?? [], open = spans.find((span) => span.until === undefined);
  const fresh = link ? [{ link: link.id, source: link.source, every: link.every }] : [];
  if ((open?.link ?? "") === (link?.id ?? "")) return { changes: false, spans: () => spans };
  if (!played) return { changes: true, spans: () => fresh };
  return { changes: true, spans: (minute) => [
    ...spans.map((span) => span === open ? { ...span, until: minute, cause: endOf(state, span) } : span),
    ...fresh.map((span) => ({ ...span, from: minute })),
  ] };
}
const grant = (allows: WorldLinks["allows"], target: string, source: string, on: boolean): WorldLinks["allows"] => {
  const list = (allows[target] ?? []).filter((each) => each !== source), next = { ...allows, [target]: on ? [...list, source] : list };
  if (!next[target]?.length) delete next[target];
  return next;
};
/** `state` with `link` asked for: a request its receiver has not allowed; or why it cannot join. */
export function withLink(state: WorldLinks, link: WorldLink): WorldLinks | string {
  return linkProblem(state.links, link) ?? { ...state, links: [...state.links, link] };
}
const change = (state: WorldLinks, id: string, edit: (link: WorldLink) => WorldLinks): WorldLinks => {
  const link = state.links.find((each) => each.id === id);
  return link ? edit(link) : state;
};
const others = (state: WorldLinks, id: string): WorldLink[] => state.links.filter((each) => each.id !== id);
/** The receiver allows its link's sender: the only way weather starts to cross. */
export const allowLink = (state: WorldLinks, id: string): WorldLinks => change(state, id, (link) =>
  ({ ...state, allows: grant(state.allows, link.target, link.source, true) }));
/** The receiver takes its permission back: nothing crosses until it allows the link again. */
export const revokeLink = (state: WorldLinks, id: string): WorldLinks => change(state, id, (link) =>
  ({ ...state, allows: grant(state.allows, link.target, link.source, false) }));
/** The link and its permission gone, as a receiver declining it or either side disconnecting leaves them. A run that has
 *  not taken in yet that the link was paused or stopped before keeps that as the reason its span ends. */
export const declineLink = (state: WorldLinks, id: string): WorldLinks => change(state, id, (link) => {
  const received = { ...state.received };
  delete received[id];
  const spans = state.runs[link.target]?.map((span) => span.link === id && span.until === undefined ? { ...span, cause: endOf(state, span) } : span);
  return { ...state, links: others(state, id), allows: grant(state.allows, link.target, link.source, false), received,
    runs: spans ? { ...state.runs, [link.target]: spans } : state.runs };
});
/** The sender pauses or resumes its link; a resumed link starts again at the receiver's next update. */
export const withLinkState = (state: WorldLinks, id: string, next: WorldLink["state"]): WorldLinks => change(state, id, () =>
  ({ ...state, links: state.links.map((each) => each.id === id ? { ...each, state: next } : each) }));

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
  const pass = passMinutes(source), open = !!source.settings.passTicks, total = linkDays(link.every) * 1440;
  // The first update at the start, then on the sender's clock: on the hour for an hourly link.
  const start = source.settings.startMinute ?? 0, first = ((link.every - start % link.every) % link.every) || link.every;
  const slots: number[] = [0];
  for (let minute = first; slots.length < LINK_DELIVERIES && minute < total && (open || minute < pass); minute += link.every) slots.push(minute);
  const readings = yield* weatherAt(engine, source, slots);
  return readings.map(({ minute, tick, values }) => ({ rule: `link_${link.id}_t${tick}`, sourceTick: tick, minute, values }));
}

/** `input`'s own weather at each of the elapsed `minutes` (in order), played on its clock and seed: only what its
 *  generators write, as a link sends it; the rest each world derives by its own formulas. */
function* weatherAt(engine: WeatherEngine, input: SessionInput, minutes: readonly number[]): Generator<void, { minute: number; tick: number; values: Record<string, number> }[], void> {
  const world = weatherWorld(input.world), seed = seedOf(input, doc(input.world)), perTick = minutesPerTick(input), pass = passMinutes(input);
  const written = new Set(Object.values(record(world["generators"]) as Record<string, SimGenerator>).map((generator) => generator.variable ?? ""));
  const readings: { minute: number; tick: number; values: Record<string, number> }[] = [];
  for (let index = 0; index < minutes.length;) {
    const which = Math.floor((minutes[index] ?? 0) / pass), passTicks = Math.round(pass / perTick);
    const session = engine.createSession(weatherInput(input, world, passSeed(seed, which), passTicks));
    let tick = 0;
    for (; index < minutes.length && Math.floor((minutes[index] ?? 0) / pass) === which; index++) {
      const minute = minutes[index] ?? 0, local = Math.round((minute - which * pass) / perTick);
      let variables: Record<string, number> = {};
      while (tick <= local && !session.done) {
        variables = session.step().sample.variables;
        if (++tick % SLICE_TICKS === 0) yield;
      }
      const values = Object.fromEntries(Object.entries(variables).filter(([id, value]) => SENT.test(id) && written.has(id) && Number.isFinite(value)));
      readings.push({ minute, tick: Math.round(minute / perTick), values });
    }
  }
  return readings;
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

/** One span of a receiver's run with the sender it reads and that sender's deliveries. */
export interface LinkPart { span: LinkSpan; source: SessionInput; deliveries: readonly LinkDelivery[] }
const inside = (span: LinkSpan) => (delivery: LinkDelivery): boolean =>
  (span.from === undefined || delivery.minute > span.from) && (span.until === undefined || delivery.minute <= span.until + 1e-6);

/** `target`'s world receiving each span's deliveries: inside a span a delivery holds its weather; before a span's first
 *  update and after it ends, the receiver's own generators run, and its own weather comes back on days no link covers.
 *  Every delivery is one rule that fires once, on the receiver's tick at the sender's minute, and every span that
 *  delivered and ended is one rule that fires once on the receiver's tick after it ended. */
export function linkedWorld(target: SessionInput, parts: readonly LinkPart[], probes: readonly number[], own: ReadonlyMap<number, Record<string, number>> = new Map()): string {
  const world = doc(target.world), pass = passMinutes(target), perTick = minutesPerTick(target);
  const kept = parts.map((part) => ({ ...part, deliveries: part.deliveries.filter(inside(part.span)) })).filter((part) => part.deliveries.length);
  const sent = new Set(kept.flatMap((part) => part.deliveries.flatMap((delivery) => Object.keys(delivery.values))));
  const variables = { ...record(world["variables"]), ...PROBE };
  // The receiver keeps its own declarations, so its own weather comes back unchanged; a sent value's range widens to
  // hold the sender's, so no delivery is clamped.
  for (const id of sent) {
    const own: unknown = Object.getOwnPropertyDescriptor(variables, id)?.value;
    const theirs = record(kept.map((part) => record(doc(part.source.world)["variables"])[id]).find(Boolean));
    Object.assign(variables, { [id]: own ? { ...record(own), range: widened(record(own)["range"], theirs["range"]) } : theirs });
  }
  const gated = Object.fromEntries(Object.entries(generators(world)).map(([id, generator]) => {
    if (!sent.has(generator.variable ?? "")) return [id, generator];
    const off = { variable: "link_on", below: 0.5 };
    return [id, { ...generator, when: generator.when ? { all: [generator.when, off] } : off }];
  }));
  const rules: Record<string, unknown> = { ...record(world["rules"]) };
  const after = (minute: number, which: number, by: number): unknown => ({ variable: "link_elapsed", above: minute - which * pass + by });
  const set = (variable: string, value: number): unknown => ({ action: "variable:set", variable, value });
  kept.forEach(({ span, deliveries }, index) => {
    // The span holds the weather from its first update; each pass is a fresh world, so it holds it again at each
    // pass's start, through the pass it ended in.
    const first = must(deliveries[0]), firstPass = Math.floor(first.minute / pass);
    const lastPass = span.until === undefined ? probes.length - 1 : Math.floor(span.until / pass);
    for (let which = firstPass; which <= lastPass && which < probes.length; which++) {
      const at = which === firstPass ? [after(first.minute, which, -0.001)] : [];
      rules[`link_on_${index}_${which}`] = { fire: "once", when: { all: [...band(must(probes[which])), ...at] }, do: [set("link_on", 1)] };
    }
    for (const delivery of deliveries) {
      const which = Math.floor(delivery.minute / pass), probe = probes[which];
      if (probe === undefined) continue;
      rules[delivery.rule] = { fire: "once", when: { all: [...band(probe), after(delivery.minute, which, -0.001)] },
        do: Object.entries(delivery.values).map(([variable, value]) => set(variable, value)) };
    }
    const probe = span.until === undefined ? undefined : probes[lastPass];
    if (span.until === undefined || probe === undefined) return;
    // Back to the receiver's own weather on the tick after the span ended: the rule sets every value its own weather
    // generators hold then, so the event holds the state it hands back; values its world derives catch up a tick later.
    const back = Object.entries(own.get(span.until) ?? {}).map(([id, value]) => set(id, value));
    rules[`link_${span.link}_local_${span.cause ?? "disconnected"}_r${Math.round(span.until / perTick)}`] = { fire: "once",
      when: { all: [...band(probe), after(span.until, lastPass, perTick / 2)] }, do: [...back, set("link_on", 0)] };
  });
  return JSON.stringify({ ...world, variables, generators: { ...gated, ...PROBE_GENERATORS }, rules });
}

function must<T>(value: T | undefined): T {
  if (value === undefined) throw Error("Expected a value");
  return value;
}

/** The receiver's session input with `link` applied from the start, or the input as it was when the link cannot apply. */
export const linkedInput = (engine: WeatherEngine, link: WorldLink, target: SessionInput, source: SessionInput): SessionInput =>
  spannedInput(engine, target, [{ link: link.id, source: link.source, every: link.every }], { [link.source]: source });

/** The receiver's session input with each span its run took a link in, read from `sources` by world id. */
export const spannedInput = (engine: WeatherEngine, target: SessionInput, spans: readonly LinkSpan[], sources: Record<string, SessionInput>): SessionInput =>
  drain(spannedInputSteps(engine, target, () => spans, sources, () => 0));

/** The same in slices, with the spans as `plan` makes them at the elapsed `minute`, read once the deliveries are in so
 *  a page can take its receiver's tick as late as it can. */
export function* spannedInputSteps(engine: WeatherEngine, target: SessionInput, plan: (minute: number) => readonly LinkSpan[],
  sources: Record<string, SessionInput>, minute: () => number): Generator<void, SessionInput, void> {
  const read = new Map<string, LinkDelivery[]>();
  for (const span of plan(0)) {
    const source = sources[span.source];
    if (!source || read.has(span.link)) continue;
    read.set(span.link, yield* deliverySteps(engine, { id: span.link, source: span.source, target: "", carries: "weather", every: span.every, state: "active" }, source));
  }
  const spans = plan(minute()), probes = passProbes(engine, target, Math.max(1, ...spans.map((span) => linkDays(span.every))));
  // The receiver's own weather on the tick after each span ended, to hand back.
  const ends = [...new Set(spans.flatMap((span) => span.until === undefined ? [] : [span.until]))].sort((a, b) => a - b), perTick = minutesPerTick(target);
  const own = new Map((yield* weatherAt(engine, target, ends.map((end) => end + perTick))).map((reading, index) => [ends[index] ?? 0, reading.values]));
  yield;
  const parts = spans.flatMap((span) => {
    const source = sources[span.source], deliveries = read.get(span.link);
    return source && deliveries ? [{ span, source, deliveries }] : [];
  });
  if (!parts.some(({ span, deliveries }) => deliveries.some(inside(span)))) return target;
  return { ...target, world: linkedWorld(target, parts, probes, own) };
}
