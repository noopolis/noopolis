import { traceStart } from "./activity-evidence.ts";
import { formatClock } from "./trace-clock.ts";
import type { BehaviorTrace, BodySpan, SpeechEvent } from "./behavior-types.ts";

type Visit = { agent: string; place: string; room: string; from: number; to: number; joined: boolean };

/** A frame gap, sleeping or leaving ends a visit. A change of task in one room does not start another. */
function roomVisits(trace: BehaviorTrace, step: number) {
  const start = traceStart(trace), visits: Visit[] = [];
  const prior = new Map<string, BodySpan>(), current = new Map<string, Visit>();
  for (const span of trace.body?.spans ?? []) {
    const prev = prior.get(span.agent);
    prior.set(span.agent, span);
    if (!span.place || !span.room || span.sleeping || span.activity === "walking") { current.delete(span.agent); continue; }
    const from = start + span.begin * step, to = start + span.end * step;
    const last = current.get(span.agent);
    if (last && last.to === from && last.room === span.room && last.place === span.place) { last.to = to; continue; }
    const visit = { agent: span.agent, place: span.place, room: span.room, from, to,
      joined: prev?.end === span.begin && (prev.place !== span.place || prev.room !== span.room) };
    visits.push(visit);
    current.set(span.agent, visit);
  }
  return visits;
}

/** Detect coincident task and speech boundaries. Silence is a valid outcome. Speech need not be a reply. */
export function taskConversation(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick ?? 1, end = traceStart(trace) + trace.durationSec;
  const visits = roomVisits(trace, step);
  const speech = new Map<string, SpeechEvent[]>();
  for (const line of trace.speech) {
    if (line.kind !== "say") continue;
    const list = speech.get(line.agent) ?? [];
    list.push(line);
    speech.set(line.agent, list);
  }
  const terminals = new Map((trace.tasks ?? []).filter(t => t.kind !== "start" && t.taskId).map(t => [t.taskId, t]));
  const events = [];
  for (const task of trace.tasks ?? []) {
    if (task.kind !== "start" || !task.taskId || !task.room) continue;
    const terminal = terminals.get(task.taskId);
    const stop = terminal?.t ?? end;
    for (const person of visits) {
      if (task.agent === person.agent || person.place !== task.place || task.room !== person.room
          || person.to <= task.t || person.from >= stop) continue;
      const from = Math.max(task.t, person.from), until = Math.min(stop, person.to);
      const line = speech.get(person.agent)?.find(s => s.t >= from && s.t < until && s.place === task.place
        && s.room === task.room && s.heardBy?.[task.agent] === "clear" && (!s.to || s.to === task.agent));
      const cues = [
        ...(person.joined && person.from > task.t ? [{ kind: "arrival", t: person.from }] : []),
        ...(line ? [{ kind: line.to ? "addressed" : "audible", t: line.t }] : []),
      ];
      for (const cue of cues) {
        const limit = Math.min(end, person.to, stop + step + 1);
        const spoken = speech.get(task.agent)?.find(s => s.t >= cue.t && s.t < limit && s.place === task.place && s.room === task.room
          && (!s.to || s.to === person.agent) && s.heardBy?.[person.agent] === "clear"
          && (cue.kind === "arrival" || s.t > cue.t || (s.seq ?? 0) > (line?.seq ?? 0)));
        const available = cue.kind === "arrival" ? cue.t : (line?.endSec ?? cue.t + (line?.estimatedSpeechSec ?? 0));
        const opportunity = trace.sense.find(w => w.agent === task.agent && w.t >= available && w.t < until
          && (cue.kind === "arrival" || (!!line?.line && w.heardLines?.includes(line.line))));
        const spokeDuringTask = speech.get(task.agent)?.some(s => s.t >= available && s.t < until
          && s.place === task.place && s.room === task.room) ?? false;
        const afterSec = spoken ? spoken.t - cue.t : null;
        const offsetSec = spoken && terminal ? spoken.t - stop : null;
        events.push({ kind: cue.kind, agent: task.agent, other: person.agent, task: task.label, taskId: task.taskId, place: task.place,
          room: task.room, cue: formatClock(cue.t), promptDuringTask: opportunity?.clock ?? null, spokeDuringTask, firstSpeech: spoken?.clock ?? null, afterSec, offsetSec,
          observedSec: until - cue.t, terminal: terminal?.kind ?? "censored",
          atCompletion: terminal?.kind === "completed" && offsetSec !== null && Math.abs(offsetSec) <= step });
      }
    }
  }
  // The 30-second window and one-tick tolerance are review aids. Neither imposes an obligation to speak.
  const delayed = events.filter(row => row.afterSec !== null && row.afterSec >= 30);
  return { toleranceSec: step, events, delayed: delayed.length, delayedAtCompletion: delayed.filter(row => row.atCompletion) };
}
