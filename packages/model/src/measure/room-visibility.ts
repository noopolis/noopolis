import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SenseEvent } from "./behavior-types.ts";

const exit = /(?:^|[.?!] |^New: )(Just stepped out|No longer in view): ([^.\n“”]+)\./gmu;
const wide = (room: string) => room === "outside" || room === "doorway";
const phrase = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** A comparison of two views cannot establish where someone went. Recover a
 * name only from public attribution. An ambiguous name stays unresolved. */
export function roomVisibility(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick, start = traceStart(trace);
  const names = new Map<string, Set<string>>();
  for (const line of trace.speech) {
    if (line.kind !== "say") continue;
    for (const rec of Object.values(line.receipts ?? {})) {
      if (rec.invalid || !rec.as || !line.agent) continue;
      const actors = names.get(rec.as) ?? new Set<string>();
      actors.add(line.agent);
      names.set(rec.as, actors);
    }
  }
  function at(id: string, w: SenseEvent) {
    if (!step || !id) return;
    const b = trace.body?.spans.find(s => s.agent === id && start + s.begin * step < w.t && start + s.end * step >= w.t);
    if (!b || !b.place || !b.room || b.sleeping || b.activity === "walking") return;
    // Outbound travel may still be drawn in the old room on the departure tick.
    if (trace.state.some(s => s.agent === id && (
      (s.t === w.t - step && s.kind === "go") || (s.t === w.t && s.kind !== "dwell"
        && (w.seq === undefined || s.seq === undefined || s.seq < w.seq))))) return;
    return b;
  }
  const result = [];
  for (const w of trace.sense) {
    if (!w.promptRecorded) continue;
    for (const occurrence of w.text.matchAll(exit)) {
      const own = at(w.agent, w);
      for (const name of occurrence[2]?.split(", ") ?? []) {
        const ids = names.get(name), peer = ids?.size === 1 ? [...ids][0] : undefined;
        const other = peer && peer !== w.agent ? at(peer, w) : undefined;
        const location = !own || !other ? "unknown" : own.place !== other.place ? "different place"
          : wide(own.room) || wide(other.room) ? "threshold" : own.room !== other.room ? "other room" : "same room";
        // A short list for review. A question can have many explanations.
        const first = phrase(name).split(" ")[0] ?? "";
        const question = peer && first.length >= 3 ? trace.speech.find(s =>
          s.kind === "say" && s.agent === w.agent && s.t >= w.t && s.t < w.t + 900 && s.to && s.to !== peer
          && /[?？]/u.test(s.text) && /\b(?:where|seen|find)\b/iu.test(s.text) && phrase(s.text).split(" ").includes(first)) : undefined;
        result.push({ t: w.t, clock: w.clock, agent: w.agent, peer: peer ?? null, place: w.place,
          wording: occurrence[1] === "Just stepped out" ? "exit" : "view", location,
          ...(question && { question: { t: question.t, clock: question.clock, to: question.to, text: question.text } }) });
      }
    }
  }
  return result;
}
