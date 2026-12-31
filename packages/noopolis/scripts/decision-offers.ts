import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import type { Command } from "./recorded-endpoint.ts";

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const values = (v: unknown): string[] => {
  const all: unknown[] = object(v) && Array.isArray(v.enum) ? v.enum : [];
  return all.every((s): s is string => typeof s === "string") ? all : [];
};

// Only explicit enumerations. Never infer a destination from narrative text
// or treat a free string or a pattern as a closed set of available actions.
export function listedChoices(schema: unknown) {
  if (!object(schema) || !Array.isArray(schema.anyOf) || !schema.anyOf.length) return null;
  const actions = new Set<string>(), destinations = new Set<string>(), take = new Set<string>();
  let openTake = false, openPhone = false, openContacts = false, openUse = false;
  const contacts = new Set<string>();
  const byThing = new Map<string, Set<string>>();
  for (const variant of schema.anyOf as unknown[]) {
    if (!object(variant) || !object(variant.properties)) return null;
    const { name, arguments: args } = variant.properties;
    const verbs = values(name);
    if (verbs.length !== 1 || !object(args) || !object(args.properties)) return null;
    if (verbs[0] === "use") {
      const things = values(args.properties.thing);
      if (!values(args.properties.action).length) openUse = true;
      if (things.includes("phone") && (things.length !== 1 || !values(args.properties.action).length)) openPhone = true;
      for (const action of values(args.properties.action)) {
        actions.add(action);
        if (things.length !== 1 || !things[0]) continue;
        const choices = byThing.get(things[0]) ?? new Set<string>();
        choices.add(action);
        byThing.set(things[0], choices);
      }
    }
    if (verbs[0] === "say" && values(args.properties.on).includes("phone")) {
      const people = values(args.properties.to);
      if (!people.length || people.some(p => !/^@\S+$/u.test(p))) openContacts = true;
      for (const id of people) contacts.add(id);
    }
    if (verbs[0] === "take") {
      const items = values(args.properties.item);
      if (!items.length) openTake = true;
      for (const item of items) take.add(item);
    }
    if (verbs[0] === "go") for (const place of values(args.properties.to)) destinations.add(place);
  }
  return { actions, destinations, take, byThing, openTake, contacts, openContacts, openPhone, openUse };
}

export type Choice = Command & { menu: ReturnType<typeof listedChoices> };

/** Compare people in two explicit lists in the same decision, without
 * exporting names, messages or amounts. A listed recipient need not have
 * an account, accept a payment or even be in the same place. */
export function transferCoverage(choices: readonly Pick<Choice, "menu">[]) {
  let comparable = 0, limited = 0, unverified = 0, contacts = 0, absent = 0, additional = 0;
  for (const { menu } of choices) {
    if (!menu || menu.openPhone) { unverified++; continue; }
    const options = [...menu.byThing.get("phone") ?? []].filter(label => /^transfer\b/iu.test(label));
    if (!options.length) continue;
    const recipients = new Set(options.map(label => /^transfer [1-9]\d* to (@\S+)$/u.exec(label)?.[1] ?? ""));
    if (menu.openContacts || !menu.contacts.size || recipients.has("")) { unverified++; continue; }
    comparable++;
    const missing = [...menu.contacts].filter(id => !recipients.has(id)).length;
    if (missing) limited++;
    contacts += menu.contacts.size;
    absent += missing;
    additional += [...recipients].filter(id => !menu.contacts.has(id)).length;
  }
  return { commands: choices.length, comparable, limited, unverified, contacts, absent, additional };
}

// Room and object context is a subset of the input. Do not copy remote
// contacts, price lists, cash amounts, tool descriptions or free strings.
const visible = (s: string) => s.trim() === s && s !== "none" && s.length > 0 && s.length <= 100
  && !/[@$\p{Cc}\p{Zl}\p{Zp}]|\b(?:cash|balance|credit|debit|transfer|card|withdraw|deposit|phone|pay)\b/iu.test(s);

export function visibleChoices(menu: Choice["menu"]) {
  if (!menu) return null;
  const use = Array.from(menu.byThing, ([thing, values]) => ({ thing, actions: [...values].filter(visible) }))
    .filter(c => visible(c.thing) && c.actions.length);
  return { go: [...menu.destinations].filter(visible), take: [...menu.take].filter(visible), use };
}

export function menuNote(menu: Choice["menu"]) {
  const subset = visibleChoices(menu);
  if (!subset) return "";
  const lines = [
    subset.go.length ? "go " + JSON.stringify(subset.go) : "",
    subset.take.length ? "take " + JSON.stringify(subset.take) : "",
    ...subset.use.map(({ thing, actions }) => "use " + JSON.stringify(thing) + " " + JSON.stringify(actions)),
  ].filter(Boolean);
  return lines.length ? "Some choices listed at this input (success unknown)\n" + lines.join("\n") : "";
}

// Inspect the request that chose speech and the first request on a later
// tick by the same speaker. Being listed is neither evidence of a successful
// attempt nor evidence that someone intended to carry it out immediately.
export function decisionOffers(events: readonly Record<string, unknown>[], step: number, ticks: number, choices: Choice[], destination?: string) {
  const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: step, durationSec: step * ticks });
  const plans = auditBehavior(trace).review.planStarts;
  const positions = new Map<string, Record<string, unknown> | null>();
  for (const e of events) if (e.kind === "say" && typeof e.tick === "number" && typeof e.line === "string" && e.line)
    positions.set(e.line, positions.has(e.line) ? null : e);
  const rows = [], windows = [];
  let unmapped = 0, unlinked = 0;
  for (const p of plans) {
    if (!p.activity) { unmapped++; continue; }
    const line = p.line ? positions.get(p.line) : null;
    const tick = line?.tick, text = line?.text;
    const same = events.filter(e => e.kind === "say" && e.agent === p.agent && e.tick === tick && e.text === text);
    const local = choices.filter(c => c.tick === tick && c.agent === p.agent && c.action.name === "say"
      && !c.action.arguments.on && c.action.arguments.text === text);
    const [first] = local;
    if (!first || local.length !== 1 || same.length !== 1 || line?.agent !== p.agent || typeof text !== "string") { unlinked++; continue; }
    const activity = p.activity;
    const listed = (c: Choice) => c.menu?.actions.has(activity) ? true : !c.menu || c.menu.openUse ? null : false;
    const chose = (c: Choice) => c.action.name === "use" && c.action.arguments.action === activity;
    const delay = (c: Choice) => (c.tick - first.tick) * step;
    const later = choices.filter(c => c.agent === p.agent && c.tick > first.tick && c.tick < ticks);
    const [next] = later;
    // Stop at the first matching start. In its tick retain only the command for
    // that action, so menus refreshed after it cannot imply an earlier choice.
    const candidates = later.filter(c => delay(c) <= 300 && (!p.related || delay(c) < p.related.afterSec
      || (delay(c) === p.related.afterSec && chose(c))));
    const countTicks = (rows: Choice[]) => new Set(rows.map(c => c.tick)).size;
    const offered = candidates.filter(listed), chosen = candidates.find(chose);
    windows.push({ command: first.index + 1, activity, when: p.when, fullWindow: p.fullWindow,
      observedAfterSec: p.observedAfterSec, laterTicks: countTicks(candidates), listedTicks: countTicks(offered),
      missingMenus: candidates.filter(c => listed(c) === null).length,
      firstListedSec: offered[0] ? delay(offered[0]) : null, firstChosenSec: chosen ? delay(chosen) : null,
      firstStartSec: p.related?.afterSec ?? null, starts: p.starts, completions: p.completions,
      interruptions: p.interruptions, unresolved: p.unresolved });
    rows.push({ command: first.index + 1, activity: p.activity, when: p.when, listed: listed(first),
      next: next ? { command: next.index + 1, afterSec: (next.tick - first.tick) * step, listed: listed(next),
        choseAction: chose(next),
        ...(destination && { routeListed: next.menu?.destinations.has(destination) ?? null,
          choseRoute: next.action.name === "go" && next.action.arguments.to === destination }) } : null });
  }
  const later = rows.flatMap(r => r.next ? [r.next] : []);
  return { possiblePlans: plans.length, unmapped, unlinked, linked: rows.length,
    listed: rows.filter(r => r.listed).length, next: later.length, nextListed: later.filter(r => r.listed).length,
    nextChose: later.filter(r => r.choseAction).length, rows, windows };
}
