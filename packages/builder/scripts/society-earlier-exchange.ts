import { clockTime } from "@noopolis/model";
import { recallWords } from "./society-memory-recall.ts";
import type { AgentState, HeardLine } from "./society-world-types.ts";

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
