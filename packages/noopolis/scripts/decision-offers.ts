import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import type { Command } from "./recorded-endpoint.ts";

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const values = (v: unknown) => object(v) && Array.isArray(v.enum) ? (v.enum as unknown[]).filter((s): s is string => typeof s === "string") : [];

// Only explicit enumerations. Never infer a destination from narrative text
// or treat a free string or a pattern as a closed set of available actions.
export function listedChoices(schema: unknown) {
  if (!object(schema) || !Array.isArray(schema.anyOf) || !schema.anyOf.length) return null;
  const actions = new Set<string>(), destinations = new Set<string>();
  for (const variant of schema.anyOf as unknown[]) {
    if (!object(variant) || !object(variant.properties)) return null;
    const { name, arguments: args } = variant.properties;
    const verbs = values(name);
    if (verbs.length !== 1 || !object(args) || !object(args.properties)) return null;
    if (verbs[0] === "use") for (const action of values(args.properties.action)) actions.add(action);
    if (verbs[0] === "go") for (const place of values(args.properties.to)) destinations.add(place);
  }
  return { actions, destinations };
}

type Choice = Command & { menu: ReturnType<typeof listedChoices> };

// Inspect the request that chose speech and the first request on a later
// tick by the same speaker. Being listed is neither evidence of a successful
// attempt nor evidence that someone intended to carry it out immediately.
export function decisionOffers(events: readonly Record<string, unknown>[], step: number, ticks: number, choices: Choice[], destination?: string) {
  const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: step, durationSec: step * ticks });
  const plans = auditBehavior(trace).review.planStarts;
  const positions = new Map<string, number | null>();
  for (const e of events) if (e.kind === "say" && typeof e.tick === "number" && typeof e.line === "string" && e.line)
    positions.set(e.line, positions.has(e.line) ? null : e.tick);
  const rows = [];
  let unmapped = 0, unlinked = 0;
  for (const p of plans) {
    if (!p.activity) { unmapped++; continue; }
    const tick = p.line ? positions.get(p.line) : null;
    const local = choices.filter(c => c.tick === tick && c.agent === p.agent && c.action.name === "say" && !c.action.arguments.on);
    const [first] = local;
    if (!first || local.length !== 1) { unlinked++; continue; }
    const next = choices.find(c => c.agent === p.agent && c.tick > first.tick);
    const listed = (choice: Choice) => choice.menu?.actions.has(p.activity ?? "") ?? null;
    rows.push({ command: first.index + 1, activity: p.activity, when: p.when, listed: listed(first),
      next: next ? { command: next.index + 1, afterSec: (next.tick - first.tick) * step, listed: listed(next),
        choseAction: next.action.name === "use" && next.action.arguments.action === p.activity,
        ...(destination && { routeListed: next.menu?.destinations.has(destination) ?? null,
          choseRoute: next.action.name === "go" && next.action.arguments.to === destination }) } : null });
  }
  const later = rows.flatMap(r => r.next ? [r.next] : []);
  return { possiblePlans: plans.length, unmapped, unlinked, linked: rows.length,
    listed: rows.filter(r => r.listed).length, next: later.length, nextListed: later.filter(r => r.listed).length,
    nextChose: later.filter(r => r.choseAction).length, rows };
}
