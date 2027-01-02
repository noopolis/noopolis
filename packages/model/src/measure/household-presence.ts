import { indoorApproaches, type Approach } from "./indoor-approaches.ts";
import { showsActivity } from "./body-intervals.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan, SenseEvent } from "./behavior-types.ts";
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
function* windows(trace: BehaviorTrace, members: string[], extra: number[] = []) {
  const frames = trace.body?.spans ?? [], step = trace.simSecondsPerTick;
  const relevant = frames.filter(f => members.includes(f.agent)).sort((a, b) => a.begin - b.begin);
  const bounds = new Set([0, trace.durationSec, ...extra]);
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

type Visit = { from: number; until: number; room: string; withActivitySec: number; approachSec: number };

function add(list: Visit[], from: number, until: number, room: string, active: boolean, approaching = false) {
  const last = list.at(-1), seconds = active ? until - from : 0, approachSec = approaching ? until - from : 0;
  if (last && last.room === room && last.until === from) {
    last.until = until;
    last.withActivitySec += seconds;
    last.approachSec += approachSec;
  } else list.push({ from, until, room, withActivitySec: seconds, approachSec });
}

/** Keep the previous position up to the observation, then apply earlier
 * events in this tick. The final frame can already contain the response. */
function atPrompt(trace: BehaviorTrace, w: SenseEvent, body: BodySpan | undefined) {
  if (!body) return;
  for (const e of trace.state) {
    if (e.t !== w.t || e.agent !== body.agent || e.kind === "dwell") continue;
    if (w.seq !== undefined && e.seq !== undefined && e.seq >= w.seq) continue;
    if (e.kind !== "spot" || (e.place && e.place !== body.place) || e.room !== body.room) return;
  }
  let { taskId, activity } = body;
  for (const task of trace.tasks ?? []) {
    if (task.agent !== body.agent || task.t !== w.t) continue;
    if (w.seq === undefined) return;
    if (task.seq >= w.seq) continue;
    if (task.kind === "start") {
      taskId = task.taskId;
      activity = task.label;
    } else if (task.taskId === taskId) {
      taskId = activity = "";
    }
  }
  return { agent: body.agent, taskId, activity };
}

/** Decision prompts after at least a minute together in one room since
 * either person last started speaking. Previous frames describe the position
 * before this decision, even when it immediately ends the visit. Two people
 * can make separate choices on the same tick. This is not a count of silences
 * or obligations to start a conversation. Other people can be speaking. */
function afterQuietMinute(trace: BehaviorTrace, first: string, second: string, visits: Visit[]) {
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  if (!step) return [];
  const isMember = (e: { agent: string }) => e.agent === first || e.agent === second;
  const spoken = trace.speech.filter(e => isMember(e) && e.kind === "say");
  const spans = trace.body?.spans.filter(isMember) ?? [];
  const times = new Map<string, number>();
  for (const w of trace.sense.filter(isMember)) {
    const key = JSON.stringify([w.agent, w.t]);
    times.set(key, (times.get(key) ?? 0) + 1);
  }
  return trace.sense.filter(isMember).flatMap(w => {
    const offset = w.t - start;
    if (offset >= trace.durationSec || times.get(JSON.stringify([w.agent, w.t])) !== 1) return [];
    const visit = visits.find(v => v.from + 60 <= offset && offset <= v.until);
    if (!visit) return [];
    const latest = spoken.findLast(e => e.t < w.t);
    const earlier = Math.max(start + visit.from, latest?.t ?? start);
    if (w.t - earlier < 60) return [];
    const before = (id: string) => spans.find(b => b.agent === id && b.begin * step < offset && b.end * step >= offset);
    const own = atPrompt(trace, w, before(w.agent)), other = atPrompt(trace, w, before(w.agent === first ? second : first));
    if (!own || !other) return [];
    const ownLine = spoken.find(e => e.t === w.t && e.agent === w.agent);
    const commands = trace.action.filter(e => e.t === w.t && e.agent === w.agent && e.ok && e.outcomeSource);
    return [{ earlier, t: w.t, clock: w.clock, agent: w.agent, room: visit.room, seconds: w.t - earlier,
      activity: own.activity, otherActivity: other.activity,
      otherTaskShown: w.promptRecorded && w.visibleTasks && other.taskId ? w.visibleTasks.includes(other.taskId) : null,
      heardLineCount: w.promptRecorded ? w.heardLines?.length ?? null : null, source: w.timing?.source ?? "unknown",
      waited: commands.some(e => e.verb === "wait"), spoke: !!ownLine, addressedPartner: ownLine?.to === other.agent,
      simultaneous: !!ownLine && spoken.some(e => e.t === w.t && e.agent !== w.agent) }];
  });
}

/** A shared room in frame zero can follow a scenario's starting placement.
 * Keep it separate from all later visits, including returns to that room.
 * Count speech per listener, never as unique utterances. */
function visitTotals() {
  return { visits: 0, seconds: 0, lines: 0, clear: 0, firstMinuteSeconds: 0, firstMinuteLines: 0, firstMinuteClear: 0 };
}

function sharedSpeech(trace: BehaviorTrace, visits: Visit[], home: string, first: string, second: string, start: number) {
  const opening = visitTotals(), later = visitTotals();
  const lines = trace.speech.filter(e => e.kind === "say" && e.place === home && (e.agent === first || e.agent === second));
  for (const v of visits) {
    const counts = v.from === 0 ? opening : later;
    counts.visits++;
    counts.seconds += v.until - v.from;
    counts.firstMinuteSeconds += Math.max(0, Math.min(60, v.until) - v.from);
    for (const line of lines) {
      // A frame settles after the events on its tick. Skip an entry or exit
      // tick, and require the line itself to identify the shared room.
      const at = line.t - start;
      if (at <= v.from || at >= v.until || line.room !== v.room) continue;
      counts.lines++;
      if (at < 60) counts.firstMinuteLines++;
      const listener = line.agent === first ? second : first;
      if (line.heardBy?.[listener] !== "clear") continue;
      counts.clear++;
      if (at < 60) counts.firstMinuteClear++;
    }
  }
  return { opening, later };
}

export function sharedSpeechTotals(pairs: readonly ReturnType<typeof sharedSpeech>[]) {
  function sum(group: "opening" | "later") {
    const totals = visitTotals();
    for (const row of pairs) for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += row[group][key];
    return totals;
  }
  return { pairs: pairs.length, opening: sum("opening"), later: sum("later") };
}

/** Physical opportunity to interact at home, counted once per pair. A shared
 * room need not imply shared attention. An empty activity can be quiet time. */
export function householdPairs(trace: BehaviorTrace, approaches: Approach[] = indoorApproaches(trace)) {
  const start = traceStart(trace), step = trace.simSecondsPerTick ?? 1;
  return (trace.households ?? []).flatMap(({ home, members }) =>
    members.flatMap((first, i) => members.slice(i + 1).map(second => {
      const seconds = { missing: 0, sleeping: 0, outsideHome: 0, differentRooms: 0, sameRoom: 0 };
      const sameRoom = { approaching: 0, bothActive: 0, oneActive: 0, neitherShown: 0 };
      const movement = approaches.filter(a => a.agent === first || a.agent === second).flatMap(a => a.windows);
      const bounds = movement.flatMap(r => [r.t - start, r.until - start]);
      const approaching = (id: string, time: number) => movement.some(w => w.agent === id && w.t <= time && time < w.until);
      const approach = { firstOnly: 0, secondOnly: 0, both: 0 };
      const visits: Visit[] = [], withoutActivity: Visit[] = [];
      for (const { from, until, at } of windows(trace, [first, second], bounds)) {
        const a = at(first), b = at(second), n = until - from;
        if (!a || !b) { seconds.missing += n; continue; }
        if (a.sleeping || b.sleeping) { seconds.sleeping += n; continue; }
        const left = location(a, home), right = location(b, home);
        if (left === "unknown" || right === "unknown") seconds.missing += n;
        else if (left !== "inside" || right !== "inside") seconds.outsideHome += n;
        else if (a.room !== b.room) seconds.differentRooms += n;
        else {
          seconds.sameRoom += n;
          const active = showsActivity(a) || showsActivity(b);
          const leftMoving = approaching(first, start + from), rightMoving = approaching(second, start + from);
          if (leftMoving || rightMoving) {
            sameRoom.approaching += n;
            approach[leftMoving && rightMoving ? "both" : leftMoving ? "firstOnly" : "secondOnly"] += n;
          } else if (showsActivity(a) && showsActivity(b)) sameRoom.bothActive += n;
          else if (active) sameRoom.oneActive += n;
          else {
            sameRoom.neitherShown += n;
            add(withoutActivity, from, until, a.room, false);
          }
          add(visits, from, until, a.room, active && !leftMoving && !rightMoving, leftMoving || rightMoving);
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
        return { earlier, t, clock: formatClock(earlier), seconds: end - earlier, room: v.room, withActivitySec: v.withActivitySec, approachSec: v.approachSec,
          startsAtOpening: v.from === 0, reachesCutoff: v.until === trace.durationSec, first: events(first), second: events(second) };
      }
      return { home, first, second, seconds, sameRoom, approach, visits: visits.length,
        ...sharedSpeech(trace, visits, home, first, second, start),
        afterQuietMinute: afterQuietMinute(trace, first, second, visits).map(w => ({ ...w,
          approaching: movement.some(m => m.t < w.t && w.t < m.until) })),
        longestTogether: longest(visits), longestNoActivity: longest(withoutActivity) };
    })));
}
