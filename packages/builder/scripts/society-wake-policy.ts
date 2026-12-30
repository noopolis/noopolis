import type { AgentState } from "./society-world-types.ts";
import { spokenWords } from "@noopolis/model";
import { hash } from "./society-bodies.ts";

/** An estimated speaking interval, never a recorded end. Keep it separate from actual clock observations.
 * One deterministic pace per voice plus modest variation per phrase, centered on the development recordings. */
export function speechTiming(seed: string, speaker: string, text: string, nowSec: number) {
  const pace = 2.85 + (hash(seed + "/voice/" + speaker) % 90) / 100 + (hash(text) % 41 - 20) / 100;
  const estimatedSpeechSec = Math.max(1, Math.round(spokenWords(text) / pace));
  return { estimatedSpeechSec, untilSec: nowSec + estimatedSpeechSec };
}

/** Hearing the end of a sentence costs time. A brief acknowledgement can come on the next beat. */
export function speechAttention(reason: string, heard: { text: string; startedSec?: number; untilSec?: number } | undefined, now: number, h: number) {
  if (heard?.untilSec === undefined || !/^(?:heard|called)/.test(reason)) return undefined;
  const greeting = /^(?:good (?:morning|evening)|morning|hello|hi|hey)\b/i.test(heard.text);
  const pause = reason === "heard" ? h % 4 : h % 5 === 0 ? 1 : 0;
  return Math.max(0, (heard.startedSec ?? now) + (greeting ? 3 : 1) - now, heard.untilSec - now + pause);
}

export function reactionSeconds(reason: string, priority: number, greeting: boolean, h: number): number {
    if (reason === "chosen wait elapsed" || reason.startsWith("at ")) return 0;
    if (reason === "blocked action") return 2 + h % 5;
    const [minSec, maxSec] = greeting ? [2, 6] : /^(?:bumped into |walking with |.+ is (?:heading (?:out|downstairs)|waiting downstairs) to )/i.test(reason)
      ? [2, 5]
      : /^offered /.test(reason) ? [1, 4]
      : reason === "called?" || reason === "called"
        ? (reason === "called?" ? [2, 7] : [2, 8])
        : reason === "heard?"
          ? [4, 10]
          : reason === "browsing"
            ? [15, 28]
            : reason === "finished task"
              ? [18, 25]
              : reason === "finished checkout"
                ? [10, 20]
                : reason === "moved room"
                ? [14, 22]
                : /^a message$/i.test(reason)
              ? [12, 30]
              : /^(?:health|emergency|107|arrived|neighbor arrived|schedule|early symptoms|symptoms|woke up)/i.test(reason)
                ? [3, 9]
                : priority >= 2
                  ? [6, 15]
                  : [8, 18];
    return minSec + (h % Math.max(1, maxSec - minSec + 1));
}

/** Clear, untargeted speech breaking a quiet stretch at home can draw
 * attention even during a book. Count only what this person said or heard. */
export function breaksQuiet(me: AgentState, started: number) {
  const line = me.heard.at(-1);
  if (!line?.roomRemark || line.called || line.band !== "clear" || line.startedSec === undefined) return false;
  const since = line.startedSec - 60;
  return started <= since && !me.said.some(s => s.untilSec !== undefined && s.untilSec > since)
    && !me.heard.some(h => h !== line && h.untilSec !== undefined && h.untilSec > since);
}
