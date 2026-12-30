import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, TaskEvent } from "./behavior-types.ts";

// Deliberately narrow. The object of "I'll wipe it" may not be groceries.
// These are time links for checking an interpretation, never proof of a promise.
const actions: [RegExp, string][] = [
  [/^wipe (?:it|them|(?:the |these |this |my |our |your )?(?:bags?|groceries|shopping|flour|milk|bread))\b/u, "wipe groceries"],
  [/^unpack\b/u, "unpack groceries"],
  [/^wash (?:my |our )?hands\b/u, "wash hands"],
  [/^cut (?:it|(?:the |this )?(?:cardboard|box))\b/u, "cut cardboard"],
  [/^(?:make|brew|put on) (?:(?:us|you|myself) )?(?:the |some |more |a |another )?coffee\b/u, "make coffee"],
  [/^(?:make|brew) (?:the |some |more |a |another )?tea\b/u, "make tea"],
  [/^(?:make|brew|prepare) (?:the |some |more |a |another )?mate\b/u, "make mate"],
  [/^(?:boil|start boiling|put on) (?:some |the )?water\b/u, "boil water"],
  [/^(?:put|switch|turn) (?:the )?kettle on\b/u, "boil water"],
  [/^check (?:the )?fridge\b/u, "check fridge"],
  [/^write (?:the |a )?(?:shopping )?list\b/u, "write list"],
];
const lead = /\b(?:i(?:'ll| will| am going to|'m going to)|let me) (?:just )?(?:go (?:and )?)?/gu;
export function namedWork(words: string) {
  return actions.find(([pattern]) => pattern.test(words))?.[1];
}
const before = (a: { t: number; seq?: number }, b: { t: number; seq?: number }) => a.t < b.t || (a.t === b.t && (a.seq ?? 0) < (b.seq ?? 0));

/** Preserve each announcement and its next observed starts. Link a restart explicitly
 * and stop looking once the speaker completes the activity or the window closes.
 */
export function taskMentions(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const starts: TaskEvent[] = [], ends = new Map<string, TaskEvent>();
  for (const task of trace.tasks ?? []) {
    if (task.kind === "start") starts.push(task);
    else if (task.taskId) ends.set(task.taskId, task);
  }
  const rows = [];
  for (const line of trace.speech) {
    if (line.kind !== "say" && line.kind !== "phone") continue;
    const text = line.text.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ");
    const mentioned = new Set<string>();
    if (/\bvoy a (?:preparar|hacer)(?:me|te|nos)? (?:un |el |otro )?caf[eé](?!\p{L})/u.test(text)) mentioned.add("make coffee");
    for (const match of text.matchAll(lead)) {
      const tail = text.slice(match.index + match[0].length);
      const activity = namedWork(tail);
      if (activity) mentioned.add(activity);
    }
    for (const activity of mentioned) {
      const windowEnd = Math.min(line.t + 900, end);
      const attempts = [];
      for (const task of starts) {
        if (task.t > windowEnd || task.agent !== line.agent || !(task.label === activity || task.label.startsWith(activity + " "))) continue;
        const last = ends.get(task.taskId);
        const finish = last && last.agent === task.agent && last.place === task.place && last.label === task.label && before(task, last) ? last : undefined;
        const active = before(task, line);
        if (active && (finish ? !before(line, finish) : !task.durationSec || line.t >= task.t + task.durationSec)) continue;
        const terminal = finish && finish.t <= windowEnd ? finish : undefined;
        attempts.push({ active, start: task.clock, from: task.t, terminal: terminal?.clock ?? null, t: terminal?.t ?? task.t,
          status: terminal?.kind ?? "no ending in window", taskId: task.taskId, place: task.place });
        if (terminal?.kind === "completed") break;
      }
      rows.push({ agent: line.agent, clock: line.clock, t: line.t, activity, attempts, observedAfterSec: windowEnd - line.t });
    }
  }
  return rows;
}
