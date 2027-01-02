import type { BehaviorTrace, SpeechEvent, TaskEvent } from "./behavior-types.ts";
import { traceStart } from "./activity-evidence.ts";

type Claim = { drink: string; wording: "ready" | "nearly" | "made" };
const drink = (word: string) => word === "cafe" ? "coffee" : word === "te" ? "tea" : word;

// Match assertions about the present. A question, condition, offer,
// reference to the future or an unanchored "it's ready" is not one.
export function drinkClaim(words: string): Claim | undefined {
  const text = words.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/’/gu, "'").replace(/\s+/gu, " ").trim();
  const ready = /(?:^|[.!,:;?\u2014]\s*)(?:the |your )?(coffee|kettle|tea|mate)(?:'s| is)? (almost |nearly )?(?:ready|done)(?=[!.,\u2014;]|$| (?:if|when|for|in the|on the)\b)/u;
  const m = ready.exec(text);
  if (m?.[1] && /\b(?:ready|done) (?:in the|on the|for|when|if)[^.!?,;\u2014]*\?/u.test(text.slice(m.index))) return;
  if (m?.[1]) return { drink: m[1], wording: m[2] ? "nearly" : "ready" };
  const made = /(?:^|[.!,:;?\u2014]\s*)(?:so )?i (?:just )?(?:made|brewed) (?:the |some |a )?(coffee|tea|mate)(?=[!.,\u2014;]|$)/u.exec(text);
  if (made?.[1]) return { drink: made[1], wording: "made" };
  const es = /(?:^|[.!,:;?\u2014]\s*)(?:el |tu )?(cafe|te|mate) (?:ya )?(?:esta )?(casi )?listo(?=[!.,\u2014;]|$)/u.exec(text);
  if (es?.[1]) return { drink: drink(es[1]), wording: es[2] ? "nearly" : "ready" };
  const terms = [...words.normalize("NFC").toLowerCase().matchAll(/(?<!\p{L})(caf[eé]|té|mate)(?!\p{L})/gu)]
    .map(v => v[0].replace(/é/gu, "e"));
  if (terms.length === 1 && terms[0] && /\bya casi esta listo(?:[!.]|$)/u.test(text))
    return { drink: drink(terms[0]), wording: "nearly" };
  return;
}

const prior = (task: TaskEvent, s: SpeechEvent) => task.t < s.t || (task.t === s.t && s.seq !== undefined && task.seq < s.seq);
const brewing = (task: TaskEvent) => task.prop === "kettle" && /^(?:make (?:mate|tea|coffee)|boil water)$/u.test(task.action ?? "");

/** Evidence of preparation in the same place, not proof that any cups
 * remain, that a drink was served or that the speaker is telling the truth.
 * Do not use a later completion as support at the start of the line. */
export function drinkReadiness(trace: BehaviorTrace, errors: readonly { taskId: string }[]) {
  const start = traceStart(trace);
  const invalid = new Set(errors.map(e => e.taskId));
  const tasks = trace.tasks ?? [];
  const rows = [];
  for (const s of trace.speech) {
    if (s.kind !== "say" || !s.place || s.place.startsWith("passing:")) continue;
    const claim = drinkClaim(s.text);
    if (!claim) continue;
    const starts = tasks.filter(e => e.kind === "start" && e.place === s.place && brewing(e) && prior(e, s)
      && (claim.wording !== "made" || e.agent === s.agent)
      && (claim.drink === "kettle" || e.action === "make " + claim.drink));
    const matches = starts.flatMap(task => {
      const finish = task.taskId ? tasks.find(e => e.taskId === task.taskId && e.kind !== "start" && prior(e, s)) : undefined;
      if (s.t - (finish ?? task).t > 900) return [];
      const status = !task.taskId || invalid.has(task.taskId) ? "unverified" : finish ? finish.kind :
        task.durationSec !== undefined && s.t < task.t + task.durationSec ? "underway" : "unverified";
      return [{ task, finish, status }];
    });
    const matching = matches.findLast(r => r.status === "completed") ?? matches.at(-1);
    rows.push({ ...claim, agent: s.agent, line: s.line ?? null, place: s.place, clock: s.clock, t: s.t,
      earlier: matching?.task.t ?? s.t, observedBeforeSec: Math.min(900, s.t - start),
      by: matching?.task.agent ?? null, started: matching?.task.clock ?? null, ended: matching?.finish?.clock ?? null,
      preparation: matching?.status ?? "not seen" });
  }
  return rows;
}
