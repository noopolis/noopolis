import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";

type Start = { place: string; agent: string; t: number; seq: number; clock: string };

/** Count each cross-home pair once. For comparisons, the fixed anchor
 * must admit the entire search range, including the follow-up interval.
 * All rows from the other home get the same shift. No independent jitter. */
function compare<T extends Start>(rows: T[], start: number, end: number, horizon: number, pattern: (a: T, b: T) => boolean) {
  const shifts = Array.from({ length: 56 }, (_, i) => i + 5).flatMap(n => [-n, n]);
  const matches = [], controls = shifts.map(offset => ({ offset, count: 0 }));
  let pairs = 0, eligible = 0, aligned = 0;
  for (const a of rows) for (const b of rows) {
    if (a.place >= b.place || a.agent === b.agent) continue;
    pairs++;
    const inside = a.t >= start + 61 && a.t + 61 + horizon < end;
    if (inside) eligible++;
    const delta = b.t - a.t;
    if (Math.abs(delta) > 61) continue;
    if (Math.abs(delta) <= 1) aligned++;
    if (!pattern(a, b)) continue;
    if (Math.abs(delta) <= 1) matches.push({ first: a, second: b, delta, inside });
    if (inside) for (const c of controls) if (Math.abs(delta + c.offset) <= 1) c.count++;
  }
  return { events: rows.length, pairs, eligible, aligned, matches, interior: matches.filter(m => m.inside).length, controls };
}

/** These are synchronized observations, not errors. A shared signal, event,
 * schedule or short list of durations can make similar actions quite likely. */
export function householdTiming(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const homes = new Map(trace.households?.map(h => [h.home, h]));
  if (homes.size < 2 || trace.simSecondsPerTick !== 1) return null;
  const resident = (e: { place: string; agent: string }) => homes.get(e.place)?.members.includes(e.agent);
  const before = (v: Start) => trace.sense.findLast(w => w.agent === v.agent && w.t === v.t && (w.seq ?? Infinity) < v.seq);
  const notices = new Set(prompts.rows.filter(e => e.status === "verified").map(e => JSON.stringify([e.agent, e.seq, e.line])));
  const aware = (e: Start, line?: string) => {
    const wake = before(e);
    return !wake?.heardLines || !line ? null : notices.has(JSON.stringify([e.agent, wake.seq, line]));
  };
  const tasks = (trace.tasks ?? []).flatMap(e => {
    if (!resident(e) || e.kind !== "start" || !e.label || !e.durationSec || e.durationSec <= 0) return [];
    return [{ agent: e.agent, place: e.place, seq: e.seq, t: e.t, clock: e.clock, id: e.taskId, label: e.label,
      duration: e.durationSec, timing: e.timing ?? null, wake: before(e)?.timing ?? null }];
  });
  const previous = new Map<string, SpeechEvent>();
  const episodes = [];
  let exchanges = 0;
  for (const b of trace.speech) {
    if (b.kind !== "say" || !b.place) continue;
    const a = previous.get(b.place);
    previous.set(b.place, b);
    if (!a?.to || a.agent === a.to || !resident(a) || !homes.get(a.place)?.members.includes(a.to) || a.seq === undefined) continue;
    if (b.agent !== a.to || b.to !== a.agent || b.seq === undefined || b.t - a.t < 1 || b.t - a.t > 5) continue;
    exchanges++;
    const task = tasks.find(s => s.seq > (b.seq ?? Infinity) && s.t >= b.t && s.t - b.t <= 5 && s.agent === a.agent && s.place === a.place);
    if (!task) continue;
    const arrival = trace.state.findLast(e => e.kind === "arrive" && !e.initial && e.agent === b.agent && e.place === a.place
      && (e.seq ?? Infinity) < (a.seq ?? 0) && a.t - e.t <= 30);
    const moved = trace.state.find(e => e.agent === b.agent && e.kind === "spot" && e.place === a.place
      && (e.seq ?? 0) > (b.seq ?? Infinity) && e.t - b.t <= 1);
    const opening = { agent: a.agent, seq: a.seq, place: a.place, t: a.t, clock: a.clock };
    const response = { agent: b.agent, seq: b.seq, place: b.place, t: b.t, clock: b.clock };
    episodes.push({ ...opening, child: homes.get(a.place)?.children.includes(a.agent), to: a.to, task,
      wake: before(opening)?.timing ?? null, replyWake: before(response)?.timing ?? null,
      opening: a.line, reply: b.line, replySec: b.t - a.t, workSec: task.t - b.t,
      question: /[?？]/u.test(a.text), firstPresented: aware(response, a.line), replyPresented: aware(task, b.line),
      receipt: b.heardBy?.[a.agent] ?? null, arrivalSec: arrival ? a.t - arrival.t : null, moved: moved?.spot ?? null });
  }
  const same = (a: typeof tasks[number], b: typeof tasks[number]) => a.label === b.label && a.duration === b.duration;
  const start = traceStart(trace), end = start + trace.durationSec;
  return { homes: homes.size, exchanges, tasks: compare(tasks, start, end, 0, same),
    episodes: compare(episodes, start, end, 10, (a, b) =>
      a.replySec === b.replySec && a.workSec === b.workSec && same(a.task, b.task)) };
}
