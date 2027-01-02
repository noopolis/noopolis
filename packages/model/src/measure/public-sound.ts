import { traceStart, type activityEvidence } from "./activity-evidence.ts";
import type { BehaviorTrace } from "./behavior-types.ts";

export const APPLAUSE_CUE = "You hear clapping from the street outside.";

/** A public event, an opportunity to notice it, a rendered prompt, and a
 * decision to participate are different observations. None are obligations. */
export function publicSound(trace: BehaviorTrace, activity: ReturnType<typeof activityEvidence>) {
  const rows = trace.publicSounds ?? [], end = traceStart(trace) + trace.durationSec;
  const mentions = trace.speech.filter(s => s.kind === "say" && /\b(?:applau\w*|clap\w*|aplauso\w*|aplaudi\w*)\b/iu.test(s.text))
    .map(s => ({ t: s.t, clock: s.clock, agent: s.agent, text: s.text }));
  const actions = (trace.tasks ?? []).flatMap(task => {
    if (task.kind !== "start" || task.label !== "applaud window") return [];
    const record = activity.records.find(r => r.taskId === task.taskId && r.agent === task.agent);
    const valid = task.taskId && !activity.errors.some(e => e.taskId === task.taskId) ? record : undefined;
    return [{ t: task.t, seq: task.seq, clock: task.clock, agent: task.agent, place: task.place,
      status: valid?.status ?? "unverified", depictedSec: valid?.depictedSec ?? null }];
  });
  const events = rows.flatMap(start => {
    if (start.phase !== "started") return [];
    const stop = rows.find(r => r.phase === "ended" && r.key === start.key && r.seq > start.seq);
    const until = stop?.t ?? end;
    const notices = rows.filter(r => r.key === start.key && r.seq > start.seq && r.t < until && r.phase === "within-range").map(r => {
      const { agent, place, t, clock } = r;
      const prompt = trace.sense.find(w => w.agent === agent && w.t >= t && w.t < until && (w.seq ?? 0) > r.seq &&
        w.promptRecorded && w.heardApplause === start.key && w.text.includes(APPLAUSE_CUE));
      const act = actions.find(a => a.agent === agent && a.t >= t && a.t < until && a.seq > r.seq && a.status !== "unverified");
      return { agent, place, t, clock, observedSec: until - t, prompt: prompt?.clock ?? null, promptedAfterSec: prompt ? prompt.t - t : null,
        action: act?.clock ?? null, afterPrompt: act && prompt ? act.seq > (prompt.seq ?? 0) : null };
    });
    return [{ t: start.t, clock: start.clock, key: start.key, observedSec: until - start.t, ended: !!stop, notices }];
  });
  return { mentions, actions, events };
}
