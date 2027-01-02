import { clockTime } from "@noopolis/model";
import { recallWords } from "./society-memory-recall.ts";
import type { AgentState, HeardLine } from "./society-world-types.ts";
import type { World } from "./society-world.ts";

/** New speech or a selected older quote can revive an older exchange.
 * Use only the person's own question and words they actually read. Neither
 * adjacency nor a remembered answer establishes the other person's intent. */
export function earlierExchange(me: Pick<AgentState, "heard" | "said">, quotes: readonly HeardLine[], now: number, presenting: readonly HeardLine[] = []) {
  for (const cue of [...quotes, ...presenting].reverse()) {
    const name = cue.speaker;
    if (!name || cue.band !== "clear" || !cue.called || (!cue.read && !presenting.includes(cue)) || cue.startedSec === undefined
      || cue.untilSec === undefined || cue.untilSec > now || cue.untilSec < cue.startedSec) continue;
    const words = recallWords(cue.read ? cue.text.slice(0, 145) : cue.text);
    if (words.size < 2) continue;
    const at = cue.startedSec;
    for (let i = me.said.length - 1; i >= 0; i--) {
      const q = me.said[i], end = q?.untilSec;
      if (!q || end === undefined || q.addressed !== name || at - end < 300 || now - end > 10800
        || !/[?？]/u.test(q.text) || q.text.length > 160) continue;
      if ([...recallWords(q.text)].filter(word => words.has(word)).length < 2) continue;
      const next = me.heard.find(h => h.speaker === name && h.place === q.place && h.called
        && h.startedSec !== undefined && h.startedSec >= end && h.startedSec - end <= 30);
      if (!next?.read || next.band !== "clear" || next.untilSec === undefined || next.untilSec > at - 300
        || next.text.length > 160 || quotes.includes(next)) continue;
      return clockTime(q.minute) + " you asked " + name + " “" + q.text + "” and then heard “" + next.text + "”";
    }
  }
  return "";
}

/** Preserve the context of a direct remark already selected for recall.
 * The speaker knows what they asked. They do not know what the other
 * person received or what motivated the next utterance. */
export function ownQuestion(world: World, id: string, reply: HeardLine) {
  const at = reply.startedSec, end = reply.untilSec, name = reply.speaker;
  if (!name || !reply.read || !reply.called || reply.band !== "clear" || !reply.place || !reply.line
    || !reply.text || reply.text.length > 145 || at === undefined || end === undefined
    || !Number.isFinite(at) || !Number.isFinite(end) || !Number.isFinite(world.seconds()) || end < at || end > world.seconds()) return;
  const me = world.of(id);
  const question = me.said.findLast(s => s.place === reply.place && s.addressed === name && (s.untilSec ?? Infinity) <= at);
  if (!question || question.untilSec === undefined || at - question.untilSec > 30 || question.text.length > 160
    || !/[?？]/u.test(question.text)) return;
  // Stop at the first directed response, including a fragment. Never use
  // the second one to fill an earlier gap or join across a session boundary.
  const log = world.record;
  let sender: string | undefined;
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (!e || e.kind === "session") return;
    if (e.kind !== "say") continue;
    if (e.line === reply.line) {
      if (!e.agent || e.to !== id || e.place !== reply.place || e.text !== reply.text || world.nameOf(e.agent) !== name) return;
      sender = e.agent;
      continue;
    }
    if (!sender) continue;
    if (e.agent === id && e.to === sender) return e.line === question.line && e.text === question.text && e.place === question.place
      ? { text: question.text, note: clockTime(question.minute) + " you asked " + name + " “" + question.text + "”" } : undefined;
    if (e.agent === sender && e.to === id) return;
  }
  return;
}
