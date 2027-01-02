import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan, SpeechEvent } from "./behavior-types.ts";

interface Presentation {
  line: string; agent: string; to: string; content: string | null; heard: string | null;
  question: boolean; status: string; presentedAfterSec: number | null;
}

function intervals(spans: Map<string, BodySpan[]>, ask: SpeechEvent, listener: string, step: number | undefined,
  origin: number, begin: number, end: number) {
  const a = spans.get(ask.agent) ?? [], b = spans.get(listener) ?? [];
  let togetherSec = 0, apartSec = 0, asleepSec = 0, listenerTaskTogetherSec = 0, listenerElsewhereSec = 0;
  if (step && step > 0) {
    // We may see the listener in a different room without a continuous record of the asker's location.
    for (const loc of b) {
      if (!ask.place || !loc.place || (loc.place === ask.place && (!ask.room || !loc.room || ask.room === loc.room))) continue;
      listenerElsewhereSec += Math.max(0, Math.min(end, origin + loc.end * step) - Math.max(begin, origin + loc.begin * step));
    }
    let i = 0, j = 0;
    while (i < a.length && j < b.length) {
      const left = a[i], right = b[j];
      if (!left || !right) break;
      const from = Math.max(begin, origin + Math.max(left.begin, right.begin) * step);
      if (from >= end) break;
      const to = Math.min(end, origin + Math.min(left.end, right.end) * step);
      if (left.end <= right.end) i++;
      if (right.end <= left.end) j++;
      if (from >= to) continue;
      const seconds = to - from;
      if (left.sleeping || right.sleeping) asleepSec += seconds;
      else if (left.place && right.place) {
        if (left.place !== right.place || (left.room && right.room && left.room !== right.room)) apartSec += seconds;
        else if (left.room && right.room) {
          togetherSec += seconds;
          if (right.taskId) listenerTaskTogetherSec += seconds;
        }
      }
    }
  }
  const unknownSec = Math.max(0, end - begin - togetherSec - apartSec - asleepSec);
  return { togetherSec, apartSec, asleepSec, unknownSec, listenerTaskTogetherSec, listenerElsewhereSec };
}

const physical = new Set(["use", "take", "hand", "go", "leave", "pick", "return-item", "abandon-basket", "bank"]);
const addresses = (s: SpeechEvent, person: string) => s.to === person || s.called?.includes(person);

/** Inspect the next address back, which may concern something else. Count co-presence only from a
 * verified prompt. Presentation of another clear question in this direction closes the window. */
export function questionWindows(trace: BehaviorTrace, directed: readonly Presentation[]) {
  const start = traceStart(trace), end = start + trace.durationSec;
  const spans = new Map<string, BodySpan[]>();
  for (const span of trace.body?.spans ?? []) {
    const list = spans.get(span.agent) ?? [];
    list.push(span);
    spans.set(span.agent, list);
  }
  const lines = trace.speech.filter(s => s.kind === "say");
  const index = new Map<string, number>();
  for (const [i, s] of lines.entries()) if (s.line) index.set(s.line, index.has(s.line) ? -1 : i);
  const eligible = directed.filter(d => d.question && d.status === "presented" && d.content === "verified"
    && d.heard === "clear" && d.line && d.to !== d.agent && (index.get(d.line) ?? -1) >= 0);
  const questions = eligible.flatMap(d => {
    const i = index.get(d.line) ?? -1, question = lines[i];
    if (!question || d.presentedAfterSec === null) return [];
    const from = question.t + d.presentedAfterSec;
    const prompt = trace.sense.find(w => w.agent === d.to && w.t === from && w.heardLines?.includes(d.line));
    return prompt && from >= question.t && from < end ? [{ d, question, prompt, i }] : [];
  }).sort((a, b) => a.prompt.t - b.prompt.t || (a.prompt.seq ?? 0) - (b.prompt.seq ?? 0) || a.i - b.i);
  return questions.flatMap(({ d, question, prompt }, at) => {
    const from = prompt.t;
    // A later onset may precede this prompt while its words arrive later.
    // Only group questions that actually reached the same decision.
    const next = questions.slice(at + 1).find(r => r.d.agent === d.agent && r.d.to === d.to);
    if (next?.prompt === prompt) return [];
    const boundary = next?.prompt;
    let stop: SpeechEvent | undefined, otherSpeech = 0;
    for (const s of lines) {
      if (s.t >= end || (boundary && (s.t > boundary.t ||
        (s.t === boundary.t && (s.seq ?? 0) >= (boundary.seq ?? 0))))) break;
      if (s.agent !== d.to || s.t < from || (s.t === from && (s.seq ?? 0) <= (prompt.seq ?? 0))) continue;
      if (addresses(s, d.agent)) { stop = s; break; }
      otherSpeech++;
    }
    const close = stop ?? boundary, until = close?.t ?? end;
    const inside = (e: { agent: string; t: number; seq?: number }) => e.agent === d.to
      && (e.t > from || (e.t === from && (e.seq ?? 0) > (prompt.seq ?? 0)))
      && (e.t < until || (close && e.t === until && (e.seq ?? 0) < (close.seq ?? 0)));
    const text = trace.speech.find(e => e.kind === "phone" && inside(e));
    const act = trace.action.find(e => e.ok && e.outcomeSource !== "inferred" && physical.has(e.verb) && inside(e));
    return [{
      firstText: text ? { t: text.t, clock: text.clock, to: text.to ?? null } : null,
      firstAction: act ? { t: act.t, clock: act.clock, verb: act.verb } : null,
      agent: d.agent, to: d.to, line: d.line, earlier: question.t, clock: question.clock, from, until,
      status: stop ? "address-back" : boundary ? "new-question" : "end-of-recording",
      nextLine: stop ? stop.line ?? null : next?.d.line ?? null, heardBack: stop?.heardBy?.[d.agent] ?? null, otherSpeech,
      afterOnsetSec: until - question.t, afterPromptSec: until - from,
      ...intervals(spans, question, d.to, trace.simSecondsPerTick, start, from, until),
    }];
  });
}
