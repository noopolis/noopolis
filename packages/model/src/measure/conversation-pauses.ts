import { futureCues } from "./future-sequences.ts";
import { traceStart } from "./activity-evidence.ts";
import type { ActionEvent, BehaviorTrace, SenseEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { phraseTokens } from "./phrase-reuse.ts";

const windowSec = 30;
const physical = new Set(["use", "go", "leave", "take", "hand"]);
const key = (e: { agent: string; t: number }) => JSON.stringify([e.agent, e.t]);
const sameTurn = (w: SenseEvent, a: { agent: string; t: number; seq?: number }) =>
  a.agent === w.agent && a.t === w.t && w.seq !== undefined && a.seq !== undefined && a.seq > w.seq;
const choiceOf = (verbs: readonly ActionEvent[]) => {
  const ok = verbs.filter(v => v.ok);
  if (ok.some(v => physical.has(v.verb))) return "physical";
  if (ok.some(v => v.verb === "say")) return "communication";
  if (ok.some(v => v.verb === "wait")) return "wait";
  return ok.length ? "observation" : verbs.length ? "refused" : "unknown";
};

function precursor(a: ActionEvent) {
  if (!a.ok) return "refused " + a.verb;
  if (a.verb !== "use") return a.verb;
  const action = a.requestedAction?.trim().toLowerCase() ?? "";
  return action === "check balance" ? "balance" : action.startsWith("transfer ") ? "transfer" : "use";
}

/** Track what followed a resident's speech, or an undirected wait after
 * verified words. A short window is a diagnostic, never a deadline to act.
 * Retain the last turn, even if the recording ends without another prompt. */
export function conversationPauses(trace: BehaviorTrace, cues: ReturnType<typeof promptEvidence>) {
  const start = traceStart(trace), end = start + trace.durationSec, step = trace.simSecondsPerTick;
  const homes = new Map((trace.households ?? []).map(h => [h.home, h.members]));
  const heard = new Set(cues.rows.filter(r => r.status === "verified").map(r => r.seq));
  const positions = new Map<SenseEvent, SenseEvent>(), latest = new Map<string, SenseEvent>();
  for (const w of trace.sense) {
    const before = latest.get(w.agent);
    if (before) positions.set(before, w);
    latest.set(w.agent, w);
  }
  const counts = new Map<string, number>();
  for (const w of trace.sense) counts.set(key(w), (counts.get(key(w)) ?? 0) + 1);
  // Single-tick attribution is only safe with a unique prompt at that tick.
  const verbs = (w: SenseEvent) => counts.get(key(w)) === 1
    ? trace.action.filter(a => sameTurn(w, a) && a.outcomeSource === "explicit") : [];
  const spoken = (w: SenseEvent) => trace.speech.filter(s => sameTurn(w, s) && s.kind === "say");
  const scheduled = trace.sense.filter(w => w.t >= start && w.t < end && w.timing?.source === "pause")
    .map(w => ({ agent: w.agent, t: w.t, clock: w.clock, choice: choiceOf(verbs(w)) }));
  const rows = [], combined = [];
  for (const w of trace.sense) {
    if (!homes.get(w.place)?.includes(w.agent) || w.t < start || w.t >= end || !w.promptRecorded || w.waitClock) continue;
    const commands = verbs(w).filter(a => a.verb !== "read"), command = commands.at(-1);
    if (!command?.ok || command.place !== w.place || command.spot === "doorway" || command.spot === "outside") continue;
    const says = spoken(w), [line] = says;
    const prior = commands.slice(0, -1);
    // Only a single, final local utterance with explicit earlier attempts.
    // Movement, separate waits and ambiguous command order stay outside.
    if (prior.length && (command.verb !== "say" || !line?.seq || !command.seq || line.seq >= command.seq
      || prior.some(a => !a.seq || a.seq >= (line.seq ?? 0) || a.place !== w.place || !["hand", "take", "use"].includes(a.verb))
      || trace.action.some(a => sameTurn(w, a) && a.outcomeSource === "inferred"))) continue;
    const speaker = command.verb === "say" && says.length === 1 && line?.place === w.place && line.spot !== "doorway" && line.spot !== "outside";
    const listener = command.verb === "wait" && !command.reason && w.seq !== undefined && heard.has(w.seq) && !says.length;
    if (!speaker && !listener) continue;
    const duration = !line ? 0 : line.endSec === undefined ? line.estimatedSpeechSec : line.endSec - line.t;
    const origin = w.t + (duration ?? 0), deadline = origin + windowSec;
    const next = positions.get(w);
    const inTime = next && next.t < end && next.t <= deadline ? next : undefined;
    const until = inTime?.t ?? Math.min(end, deadline);
    const between = (r: { agent: string; t: number }) => r.agent === w.agent && r.t > w.t && r.t < until;
    const changed = trace.state.some(r => between(r) && r.kind !== "dwell" && r.kind !== "encounter")
      || trace.speech.some(between) || trace.action.some(between) || trace.tasks?.some(between);
    // The new decision may already have changed the body in its own frame.
    const span = !step ? undefined : trace.body?.spans.find(b => b.agent === w.agent && b.place === w.place &&
      b.begin * step <= w.t - start && b.end * step >= until - start && (inTime || until === end || b.end * step > until - start));
    const idle = span && !span.sleeping && !span.stationary && !span.activity && !span.taskId && !span.advancing
      && span.room !== "outside" && span.zone !== "doorway" && span.zone !== "outside";
    const status = duration === undefined || (line && duration <= 0) || changed || !idle ||
      (inTime && (inTime.t < origin || !inTime.promptRecorded || counts.get(key(inTime)) !== 1)) ? "unverified"
      : inTime ? "prompt" : end <= deadline ? "cutoff" : "quiet";
    const prompt = status === "prompt" ? inTime : undefined;
    if (prior.length && line) {
      // A quiet 30s window can be part of a much longer pause. Extend the
      // observation only through the same verified awake and unoccupied span.
      const confirmed = status !== "unverified" && !!step && !!span;
      let stop = Math.min(next?.t ?? end, end, start + (span?.end ?? 0) * (step ?? 0));
      const limit = (entries: readonly { agent: string; t: number }[]) => {
        for (const e of entries) if (e.agent === w.agent && e.t > w.t && e.t < stop) stop = e.t;
      };
      if (confirmed && status === "quiet") {
        limit(trace.state.filter(e => e.kind !== "dwell" && e.kind !== "encounter"));
        limit(trace.tasks ?? []);
        limit(trace.action);
        limit(trace.speech);
      }
      const through = !confirmed ? "unknown" : stop === end ? "end" : stop !== next?.t ? "change"
        : next.promptRecorded && counts.get(key(next)) === 1 ? "prompt" : "unknown";
      combined.push({ agent: w.agent, clock: w.clock, earlier: w.t, t: Math.max(w.t, Math.min(confirmed ? stop : until, end - 1)),
        prior: prior.map(precursor), status, observedSec: confirmed ? Math.max(0, stop - origin) : null, through,
        estimated: line.endSec === undefined, future: futureCues(line.text).future, choice: prompt ? choiceOf(verbs(prompt)) : null });
      continue;
    }
    const words = line && phraseTokens(line.text);
    const identical = !!(prompt && words && words.length >= 6 && spoken(prompt).some(s => phraseTokens(s.text).join(" ") === words.join(" ")));
    rows.push({ agent: w.agent, place: w.place, earlier: w.t, clock: w.clock, t: Math.max(w.t, Math.min(until, end - 1)),
      anchor: speaker ? "speech" : "listening", duration: duration ?? null, estimated: !!line && line.endSec === undefined,
      status, seconds: prompt ? prompt.t - origin : null, source: prompt?.timing?.source ?? "unknown",
      choice: prompt ? choiceOf(verbs(prompt)) : null, identical });
  }
  const completed = rows.filter(r => r.status === "prompt" || r.status === "quiet");
  const count = (anchor: string) => {
    const selected = completed.filter(r => r.anchor === anchor);
    return { windows: selected.length, prompted: selected.filter(r => r.status === "prompt").length,
      physical: selected.filter(r => r.choice === "physical").length, identical: selected.filter(r => r.identical).length };
  };
  const statuses = combined.map(r => r.status);
  const countStatus = (status: string) => statuses.filter(s => s === status).length;
  const mixed = { rows: combined, summary: { eligible: combined.length, quiet: countStatus("quiet"), prompted: countStatus("prompt"),
    cutoff: countStatus("cutoff"), unverified: countStatus("unverified"),
    future: combined.filter(r => r.future).length, quietFuture: combined.filter(r => r.future && r.status === "quiet").length } };
  return { rows, scheduled, mixed, summary: { homes: homes.size, windowSec, speech: count("speech"), listening: count("listening"),
    cutoff: rows.filter(r => r.status === "cutoff").length, unverified: rows.filter(r => r.status === "unverified").length,
    decisions: scheduled.length, physical: scheduled.filter(r => r.choice === "physical").length,
    communication: scheduled.filter(r => r.choice === "communication").length, waits: scheduled.filter(r => r.choice === "wait").length,
    other: scheduled.filter(r => !["physical", "communication", "wait"].includes(r.choice)).length } };
}
