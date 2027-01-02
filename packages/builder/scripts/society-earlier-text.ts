import { recallWords } from "./society-memory-recall.ts";
import type { WorldEntry } from "./society-world.ts";
import type { SaidLine } from "./society-world-types.ts";

const courtesy = new Set("thank thanks anything sorry please great hello sweetie sure happy honey nice".split(" "));

/** Look back from one's own last remark, once, at the immediately following
 * turn. A later message can change the meaning of an old one without using
 * any of its words. Only consider the latest seen from each sender. */
export function earlierText(record: readonly WorldEntry[], id: string, last: SaidLine | undefined, now: number) {
  const end = last?.untilSec;
  if (!last || end === undefined || !Number.isFinite(end) || !Number.isFinite(now) || end > now || now - end > 300) return;
  const cue = recallWords(last.text);
  if (cue.size < 2) return;
  const seen = new Set<string>();
  let start: number | undefined, wake: WorldEntry | undefined;
  for (let i = record.length - 1; i >= 0; i--) {
    const e = record[i];
    if (!e || e.kind === "session") return;
    if (start !== undefined && (last.minute - e.minute + 1440) % 1440 > 180) return;
    if (e.agent !== id) continue;
    if (e.kind === "wake") {
      if (start === undefined) return;
      wake = e;
    }
    if (e.kind === "say" && start === undefined) {
      if (e.line !== last.line || typeof e.estimatedSpeechSec !== "number" || !Number.isFinite(e.estimatedSpeechSec) || e.estimatedSpeechSec <= 0) return;
      start = end - e.estimatedSpeechSec;
      continue;
    }
    if (e.kind !== "phone-presented" || typeof e.from !== "string" || seen.has(e.from)) continue;
    seen.add(e.from);
    if (start === undefined || typeof e.presentedSec !== "number" || !Number.isFinite(e.presentedSec) || start - e.presentedSec < 300
      || now - e.presentedSec > 10800 || !e.messageId || typeof e.text !== "string" || e.text.length > 120) continue;
    if (e.via !== "read" && !(e.via === "prompt" && typeof e.sender === "string" && wake?.tick === e.tick
      && typeof wake.text === "string" && wake.text.includes("Text message from " + e.sender + ": “" + e.text + "”"))) continue;
    const names = recallWords(e.from + " " + String(e.sender ?? "").split(/\s+/u)[0]);
    const terms = recallWords(e.text);
    const shared = [...cue].filter(w => w.length >= 4 && !names.has(w) && !courtesy.has(w) && terms.has(w));
    if (shared.length >= 2 || (shared.length && [...names].some(w => cue.has(w)))) return e;
  }
}
