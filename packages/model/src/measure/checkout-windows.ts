import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import type { checkoutEvidence } from "./checkout-evidence.ts";
import { formatClock } from "./trace-clock.ts";

type At = { t: number; seq?: number };
type Stop = "returned-to-till" | "left-site" | "next-payment" | "recording-ended" | "missing-body";
const after = (next: At, row: At) => next.t > row.t || (next.t === row.t && (next.seq ?? 0) > (row.seq ?? 0));
const outside = (s: BodySpan) => s.room === "outside" || s.zone === "outside";

/** Follow a payment, or a move back into the store from checkout. Staff
 * also move between counters and aisles. A move alone is not a queue. Time at the site, time outside the door, choices and an actual
 * departure are separate. The evidence cannot establish why anyone waited. */
export function checkoutWindows(trace: BehaviorTrace, sales: ReturnType<typeof checkoutEvidence>) {
  const step = trace.simSecondsPerTick, start = traceStart(trace), end = start + trace.durationSec;
  const paid = sales.attempts.filter(p => p.ok && p.amount !== null && p.status !== "conflict");
  const shops = new Set([...sales.attempts, ...trace.action.filter(a => a.verb === "pick")].map(r => r.place));
  const spans = new Map<string, BodySpan[]>();
  for (const s of trace.body?.spans ?? []) {
    const list = spans.get(s.agent) ?? [];
    list.push(s);
    spans.set(s.agent, list);
  }
  const from = (row: At & { agent: string; place: string }, phase: "paid" | "stepped-back") => {
    const { t, agent, place } = row;
    let until = t, outsideSec = 0, atTillSec = 0, firstOutsideSec: number | null = null;
    let stop: Stop = "missing-body";
    const another = paid.find(p => p.agent === agent && p.place === place && after(p, row));
    const limit = Math.min(end, another?.t ?? Infinity);
    if (step) for (const b of spans.get(agent) ?? []) {
      const begin = start + b.begin * step, through = Math.min(limit, start + b.end * step);
      if (through <= until) continue;
      if (begin > until) break;
      if (b.place !== place) {
        if (b.place || b.activity === "walking") stop = "left-site";
        break;
      }
      if (!b.room && !outside(b)) break;
      if (phase === "stepped-back" && b.room === "checkout") { stop = "returned-to-till"; break; }
      if (outside(b)) { firstOutsideSec ??= until - t; outsideSec += through - until; }
      if (b.room === "checkout") atTillSec += through - until;
      until = through;
      if (until >= limit) { stop = until === end ? "recording-ended" : "next-payment"; break; }
    }
    const route = trace.state.find(e => e.agent === agent && e.kind === "go" && e.from === place && after(e, row)
      && (e.t < until || e.t === until && stop === "left-site"));
    // A wake can lead to the return itself and share its timestamp. Count the
    // preceding prompt but never a subsequent choice made at the till.
    const boundary = stop === "next-payment" ? another : stop === "left-site" ? route :
      stop === "returned-to-till" ? trace.state.find(e => e.agent === agent && e.kind === "spot" && e.t === until
        && e.place === place && (e.spot || e.room) === "checkout") : undefined;
    const during = (e: At & { agent: string }) => e.agent === agent && after(e, row) && (e.t < until ||
      e.t === until && boundary?.seq !== undefined && e.seq !== undefined && boundary.seq > e.seq);
    const prompts = trace.sense.filter(during);
    const actions = trace.action.filter(a => during(a) && a.ok);
    let longest = 0, last = t;
    for (const point of [...prompts, { t: until }]) {
      longest = Math.max(longest, point.t - last);
      last = point.t;
    }
    return { agent, place, t, clock: formatClock(t), phase, stop, until, observedSec: until - t, atTillSec, firstOutsideSec, outsideSec,
      prompts: prompts.length, nextPromptSec: prompts[0] ? prompts[0].t - t : null, longestWithoutPromptSec: longest,
      routeAfterSec: route ? route.t - t : null, waits: actions.filter(a => a.verb === "wait").length,
      goodsActions: actions.filter(a => ["pick", "return-item"].includes(a.verb)).length,
      lines: trace.speech.filter(s => s.kind === "say" && during(s)).length };
  };
  for (const list of spans.values()) list.sort((a, b) => a.begin - b.begin);
  const rows = paid.map(p => from(p, "paid"));
  if (step) for (const list of spans.values()) for (const [i, b] of list.entries()) {
    const prev = list[i - 1];
    if (!prev || prev.room !== "checkout" || b.room === "checkout" || !b.room || outside(b) || prev.place !== b.place
      || !shops.has(b.place) || prev.end !== b.begin || b.sleeping || prev.sleeping) continue;
    const t = start + b.begin * step;
    const move = trace.state.find(e => e.agent === b.agent && e.kind === "spot" && e.t === t && e.place === b.place
      && (e.spot || e.room) === b.room);
    if (!move) continue;
    const arrival = trace.state.findLast(e => e.agent === b.agent && (e.kind === "arrive" || e.kind === "go") && after(move, e));
    const shopped = [...paid, ...trace.action.filter(e => e.verb === "pick" && e.ok)].some(e =>
      e.agent === b.agent && e.place === b.place && after(move, e) && (!arrival || after(e, arrival)));
    if (shopped) rows.push(from(move, "stepped-back"));
  }
  return rows.sort((a, b) => a.t - b.t);
}
