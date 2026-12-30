import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

function location(span: BodySpan | undefined, home: string) {
  if (!span) return "unknown";
  if (!span.place) return span.activity === "walking" ? "away" : "unknown";
  if (span.place !== home) return "away";
  if (!span.room) return "unknown";
  return span.room === "outside" || span.room === "doorway" ? "threshold" : "inside";
}

/** The body after one frame owns the half-open interval up to the next
 * frame. A hole in either track must break the observation. */
function* windows(trace: BehaviorTrace, members: string[]) {
  const frames = trace.body?.spans ?? [], step = trace.simSecondsPerTick;
  const relevant = frames.filter(f => members.includes(f.agent)).sort((a, b) => a.begin - b.begin);
  const bounds = new Set([0, trace.durationSec]);
  if (step) for (const f of relevant) {
    for (const t of [f.begin, f.end]) if (t > 0 && t * step < trace.durationSec) bounds.add(t * step);
  }
  const times = [...bounds].sort((a, b) => a - b);
  const active = new Map<string, BodySpan>();
  let index = 0;
  for (const [i, from] of times.entries()) {
    const until = times[i + 1];
    if (until === undefined) break;
    const tick = step ? from / step : 0;
    if (step) while (index < relevant.length) {
      const b = relevant[index];
      if (!b || b.begin > tick) break;
      active.set(b.agent, b);
      index++;
    }
    const at = (id: string) => {
      const b = active.get(id);
      return b && tick < b.end ? b : undefined;
    };
    yield { from, until, at };
  }
}

type Presence = "together" | "threshold" | "away" | "unknown" | "elsewhere";
interface Period { from: number; until: number; state: Presence }

/** Measure other household members' physical presence. A visitor or sibling
 * may be there. These periods say nothing about responsibility or supervision. */
export function householdPresence(trace: BehaviorTrace) {
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  const frames = trace.body?.spans ?? [];
  return (trace.households ?? []).flatMap(({ home, members, children }) => children.map(child => {
    const peers = members.filter(id => id !== child);
    const periods: Period[] = [];
    const seconds: Record<Presence, number> = { together: 0, threshold: 0, away: 0, unknown: 0, elsewhere: 0 };
    for (const { from, until, at: span } of windows(trace, members)) {
      const at = (id: string) => location(span(id), home);
      const here = at(child), others = peers.map(at);
      const state: Presence = here === "unknown" ? "unknown" : here !== "inside" ? "elsewhere"
        : others.includes("inside") ? "together" : !peers.length || others.includes("unknown") ? "unknown"
          : others.includes("threshold") ? "threshold" : "away";
      seconds[state] += until - from;
      const prev = periods.at(-1);
      if (prev?.state === state) prev.until = until;
      else periods.push({ from, until, state });
    }
    const intervals = periods.flatMap((p, i) => {
      if (!step || (p.state !== "away" && p.state !== "threshold")) return [];
      const visitors = new Set(frames.filter(b => !members.includes(b.agent) && b.begin * step < p.until
        && b.end * step > p.from && location(b, home) === "inside").map(b => b.agent));
      return [{ earlier: start + p.from, t: start + p.until, clock: formatClock(start + p.from), seconds: p.until - p.from,
        state: p.state, before: periods[i - 1]?.state ?? "start", after: periods[i + 1]?.state ?? "cutoff",
        visitorsSeenInside: [...visitors].sort() }];
    });
    return { home, child, peers, seconds, intervals };
  }));
}

type Visit = { from: number; until: number; room: string; withActivitySec: number };

function add(list: Visit[], from: number, until: number, room: string, active: boolean) {
  const last = list.at(-1), seconds = active ? until - from : 0;
  if (last && last.room === room && last.until === from) {
    last.until = until;
    last.withActivitySec += seconds;
  } else list.push({ from, until, room, withActivitySec: seconds });
}

/** Physical opportunity to interact at home, counted once per pair. A shared
 * room need not imply shared attention. An empty activity can be quiet time. */
export function householdPairs(trace: BehaviorTrace) {
  const start = traceStart(trace), step = trace.simSecondsPerTick ?? 1;
  return (trace.households ?? []).flatMap(({ home, members }) =>
    members.flatMap((first, i) => members.slice(i + 1).map(second => {
      const seconds = { missing: 0, sleeping: 0, outsideHome: 0, differentRooms: 0, sameRoom: 0 };
      const sameRoom = { bothActive: 0, oneActive: 0, neitherShown: 0 };
      const visits: Visit[] = [], withoutActivity: Visit[] = [];
      for (const { from, until, at } of windows(trace, [first, second])) {
        const a = at(first), b = at(second), n = until - from;
        if (!a || !b) { seconds.missing += n; continue; }
        if (a.sleeping || b.sleeping) { seconds.sleeping += n; continue; }
        const left = location(a, home), right = location(b, home);
        if (left === "unknown" || right === "unknown") seconds.missing += n;
        else if (left !== "inside" || right !== "inside") seconds.outsideHome += n;
        else if (a.room !== b.room) seconds.differentRooms += n;
        else {
          seconds.sameRoom += n;
          const active = !!a.activity || !!b.activity;
          if (a.activity && b.activity) sameRoom.bothActive += n;
          else if (active) sameRoom.oneActive += n;
          else {
            sameRoom.neitherShown += n;
            add(withoutActivity, from, until, a.room, false);
          }
          add(visits, from, until, a.room, active);
        }
      }
      function longest(rows: Visit[]) {
        const v = rows.reduce<Visit | undefined>((best, r) =>
          !best || r.until - r.from > best.until - best.from ? r : best, undefined);
        if (!v) return null;
        const earlier = start + v.from, end = start + v.until;
        function events(id: string) {
          // Settled frames follow events on a tick. Neither the entry
          // decision nor the exit decision proves a turn inside the visit.
          const inside = (e: { agent: string; t: number }) => e.agent === id && earlier < e.t && e.t < end;
          return { prompts: trace.sense.filter(inside).length, lines: trace.speech.filter(e => e.kind === "say" && inside(e)).length,
            waits: trace.action.filter(e => e.verb === "wait" && e.ok && inside(e)).length };
        }
        const t = earlier + Math.floor((end - earlier - 1) / step) * step;
        return { earlier, t, clock: formatClock(earlier), seconds: end - earlier, room: v.room, withActivitySec: v.withActivitySec,
          startsAtOpening: v.from === 0, reachesCutoff: v.until === trace.durationSec, first: events(first), second: events(second) };
      }
      return { home, first, second, seconds, sameRoom, visits: visits.length,
        longestTogether: longest(visits), longestNoActivity: longest(withoutActivity) };
    })));
}
