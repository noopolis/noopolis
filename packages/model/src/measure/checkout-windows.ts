import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import type { checkoutEvidence } from "./checkout-evidence.ts";
import type { decisionPauses } from "./decision-pauses.ts";
import { formatClock } from "./trace-clock.ts";

type At = { t: number; seq?: number };
type Stop = "returned-to-till" | "left-site" | "next-payment" | "recording-ended" | "missing-body";
const after = (next: At, row: At) => next.t > row.t || (next.t === row.t && (next.seq ?? 0) > (row.seq ?? 0));
const outside = (s: BodySpan) => s.room === "outside" || s.zone === "outside";

/** Follow a payment, or a move back into the store from checkout. Staff
 * also move between counters and aisles. A move alone is not a queue. Time at the site, time outside the door, choices and an actual
 * departure are separate. The evidence cannot establish why anyone waited. */
export function checkoutWindows(trace: BehaviorTrace, sales: ReturnType<typeof checkoutEvidence>, pauses: ReturnType<typeof decisionPauses>) {
  const step = trace.simSecondsPerTick, start = traceStart(trace), end = start + trace.durationSec;
  const paid = sales.attempts.filter(p => p.ok && p.amount !== null && p.status !== "conflict");
  const shops = new Set([...sales.attempts, ...trace.action.filter(a => a.verb === "pick")].map(r => r.place));
  const spans = new Map<string, BodySpan[]>();
  for (const s of trace.body?.spans ?? []) {
    const list = spans.get(s.agent) ?? [];
    list.push(s);
    spans.set(s.agent, list);
  }
  // Count only proven visits by other shoppers. A cashier in the frame,
  // a previous trip, or a future purchase cannot establish a waiting line.
  function shoppersAtTill(wait: At & { agent: string; place: string }) {
    if (!step) return 0;
    let count = 0;
    const tick = (wait.t - start) / step;
    for (const [peer, list] of spans) {
      if (peer === wait.agent) continue;
      let i = list.findIndex(b => b.begin <= tick && tick < b.end);
      const b = list[i];
      if (!b || b.sleeping || b.room !== "checkout" || b.place !== wait.place || outside(b)) continue;
      let begin = b.begin;
      while (i > 0) {
        const prev = list[--i];
        if (!prev || prev.place !== wait.place || prev.end !== begin) break;
        begin = prev.begin;
      }
      const since = start + begin * step;
      const arrival = trace.state.findLast(s => s.agent === peer && (s.kind === "arrive" || s.kind === "go") && after(wait, s));
      if (trace.action.some(a => a.verb === "pick" && a.ok && a.agent === peer && a.place === wait.place
        && a.t >= since && after(wait, a) && (!arrival || after(a, arrival)))) count++;
    }
    return count;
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
    // A choice to wait does not establish its duration. Join a recorded
    // wait to the next input only across a complete inactive body interval.
    // Do not infer a scheduler delay from an incomplete end of the visit.
    const waits = actions.filter(a => a.verb === "wait");
    const afterWait = phase === "paid" ? pauses.intervals.flatMap(g => {
      if (g.agent !== agent || g.place !== place || g.room !== "checkout" || !g.waited || g.earlier < t || g.t > until) return [];
      const prompt = trace.sense.findLast(w => w.agent === agent && w.t === g.earlier);
      const next = prompts.find(w => w.t === g.t);
      const choices = waits.filter(a => a.t === g.earlier && prompt && after(a, prompt));
      const wait = choices[0];
      if (!wait || !next || !prompt || choices.length !== 1 || wait.outcomeSource !== "explicit") return [];
      const salesDuring = paid.filter(p => p.status === "verified" && p.agent !== agent && p.place === place
        && after(p, wait) && after(next, p)).length;
      return [{ earlier: g.earlier, t: g.t, clock: g.clock, seconds: g.seconds, source: g.source, delaySec: g.delaySec,
        lateSec: g.lateSec, specified: !!wait.reason?.trim(), priorClock: !!prompt.waitClock, otherShoppers: shoppersAtTill(wait), salesDuring }];
    }) : [];
    let longest = 0, last = t;
    for (const point of [...prompts, { t: until }]) {
      longest = Math.max(longest, point.t - last);
      last = point.t;
    }
    return { agent, place, t, clock: formatClock(t), phase, stop, until, observedSec: until - t, atTillSec, firstOutsideSec, outsideSec,
      prompts: prompts.length, nextPromptSec: prompts[0] ? prompts[0].t - t : null, longestWithoutPromptSec: longest,
      routeAfterSec: route ? route.t - t : null, waits: waits.length, afterWait,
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
