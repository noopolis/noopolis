import { mealReadiness } from "./situation-claims.ts";
import type { BehaviorTrace, MindEvent, TaskEvent } from "./behavior-types.ts";

type Point = { t: number; seq?: number };
const order = (a: Point, b: Point) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0);
const prepared = (m: MindEvent) => m.winner === "pantry-prepared";
const produces = (s: TaskEvent) => /^(?:cook|heat food|get snack)\b/u.test(s.label);
const meal = (s: TaskEvent) => /^eat\b/u.test(s.label);

/** A reservation identifies what an activity can consume. On older traces we can
 * sometimes reconstruct the choice from a later debit, but never from intent.
 * Retrospective availability estimates on those traces are review cues only. */
export function portionEvidence(trace: BehaviorTrace, taskErrors: readonly { taskId: string }[] = []) {
  const tasks = trace.tasks ?? [];
  const starts = tasks.filter(t => t.taskId && t.kind === "start");
  const ends = new Map(tasks.filter(t => t.taskId && t.kind !== "start").map(t => [t.taskId, t]));
  const rows = trace.mind.filter(e => e.kind === "pantry" && e.portion);
  const byTask = new Map<string, MindEvent[]>();
  for (const row of rows) {
    const id = row.portion?.taskId;
    if (id) byTask.set(id, [...byTask.get(id) ?? [], row]);
  }
  const errors: { t: number; place: string; agent: string; clock: string; summary: string }[] = [];
  const issue = (row: { t: number; place: string; agent: string; clock: string }, summary: string) =>
    errors.push({ t: row.t, place: row.place, agent: row.agent, clock: row.clock, summary });
  const claims = [];
  const debited = new Map<string, MindEvent>();
  for (const start of starts) {
    const entries = byTask.get(start.taskId) ?? [];
    byTask.delete(start.taskId);
    if (!start.ingredient && !entries.length) continue;
    const debits = entries.filter(e => !prepared(e)), credits = entries.filter(prepared);
    const debit = debits[0], stop = ends.get(start.taskId);
    if (debit) debited.set(start.taskId, debit);
    const item = start.ingredient ?? debit?.portion?.item;
    const explicit = !!start.ingredient;
    const used = !!stop && (stop.kind === "completed" || (meal(start) && stop.t > start.t));
    const make = !!stop && produces(start) && stop.kind === "completed";
    if (start.resumedFrom && meal(start)) issue(start, "a resumed meal reserved or consumed another portion");
    if (entries.some(e => !stop || e.t !== stop.t || order(stop, e) >= 0 || e.place !== start.place)) {
      issue(start, "pantry effect was outside the task's end or home");
    }
    if (debits.length !== Number(used) || credits.length !== Number(make)) issue(start, "portion count does not match task outcome");
    if (entries.some(e => !item || e.portion?.item !== item) || (item === "prepared" && !meal(start))) {
      issue(start, "pantry ingredient does not match serving or preparation");
    }
    if (debit && credits[0] && order(debit, credits[0]) >= 0) issue(start, "food appeared before the ingredients were used");
    claims.push({ agent: start.agent, place: start.place, t: start.t, clock: start.clock, seq: start.seq, taskId: start.taskId,
      item, explicit, until: stop?.t ?? null, consumed: debits.length, prepared: credits.length });
  }
  for (const group of byTask.values()) if (group[0]) issue(group[0], "pantry effect without its recorded task");

  // Compare prompts only to the latest known stock of prepared food in this home.
  // Ignore quotes about food and food in another home. A prompt in the same tick
  // can precede or follow a task. The sequence, not array traversal order, decides.
  const counts = new Map<string, MindEvent[]>();
  for (const row of rows) {
    if (!prepared(row) && row.portion?.item !== "prepared") continue;
    const list = counts.get(row.place) ?? [];
    const before = list.at(-1)?.portion?.remaining, after = row.portion?.remaining;
    if (after != null && (!Number.isSafeInteger(after) || after < 0 || (before != null && after !== before + (row.portion?.count ?? 1) * (prepared(row) ? 1 : -1)))) {
      issue(row, "prepared food balance does not follow the previous count");
    }
    list.push(row);
    counts.set(row.place, list);
  }
  // A serving already held cannot be reserved by another person. Evaluate
  // availability at each start, before a later cook can conceal an overdraw.
  const meals = claims.filter(c => c.item === "prepared");
  const stockAt = (at: Point & { place: string }) => {
    const last = counts.get(at.place)?.findLast(m => order(m, at) < 0);
    const balance = last?.portion?.remaining;
    const held = meals.filter(c => {
      const through = debited.get(c.taskId) ?? ends.get(c.taskId);
      return c.place === at.place && order(c, at) < 0 && (!through || order(at, through) < 0);
    });
    return { balance: balance ?? null, held, available: balance == null ? null : Math.max(0, balance - held.length),
      upper: balance == null ? null : Math.max(0, balance - held.filter(c => c.explicit).length) };
  };
  const reservations = meals.filter(c => c.explicit).map(c => {
    const { balance, held, upper } = stockAt(c);
    if (upper === 0) issue(c, "reserved prepared food with no unclaimed portion left");
    return { taskId: c.taskId, agent: c.agent, place: c.place, clock: c.clock, t: c.t,
      balance, upper, held: held.filter(h => h.explicit).map(h => h.taskId) };
  });
  const displays = [];
  for (const prompt of trace.sense) {
    const match = /^Kitchen pantry: [^\n]*?\b(\d+) prepared portion(?:\(s\)|s)? ready to eat at the table\b/mu.exec(prompt.text);
    if (!match || prompt.seq === undefined) continue;
    const { balance, held, available, upper } = stockAt(prompt);
    const listed = Number(match[1]);
    const excess = available !== null && listed > available;
    const confirmed = upper !== null && listed > upper;
    if (confirmed) issue(prompt, "kitchen displayed more ready portions than were available");
    displays.push({ t: prompt.t, clock: prompt.clock, agent: prompt.agent, place: prompt.place, listed, available, excess, confirmed,
      balance: balance ?? null, held: held.map(c => ({ agent: c.agent, clock: c.clock, t: c.t, explicit: c.explicit })) });
  }
  return { claims, displays, reservations, errors, readiness: mealReadiness(trace, taskErrors, stockAt) };
}
