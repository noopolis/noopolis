import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, MindEvent, SenseEvent, WakeTiming } from "./behavior-types.ts";

const seconds = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function observedTiming(value: unknown): { timing?: WakeTiming } {
  if (!value || typeof value !== "object" || !("source" in value) || !("lateSec" in value) || !seconds(value.lateSec)) return {};
  const { source, lateSec } = value;
  if (source === "signal") return { timing: { source, lateSec } };
  if ((source === "initial" || source === "routine" || source === "waiting" || source === "visitor" || source === "checkout" || source === "pause" || source === "handling") && "delaySec" in value && seconds(value.delaySec))
    return { timing: { source, lateSec, delaySec: value.delaySec } };
  return {};
}

/** The controller can request reflection and then fall back to a direct
 * choice. A mode by itself cannot distinguish that case from routine action.
 * Keep unrecognised or contradictory records unknown. */
export function observedReflection(mode: string, trigger: string): Pick<MindEvent, "reflection"> {
  if (mode === "s1" && /^(?:routine|cooldown|mode:s[12])$/u.test(trigger)) return { reflection: "skipped" };
  const match = /^(?:mode:s2|surprise(?::acute)?|conflict|prospective|stress|solitude)(:fallback)?$/u.exec(trigger);
  if (match?.[1] && mode === "s1") return { reflection: "fallback" };
  if (match && !match[1] && mode === "s2") return { reflection: "completed" };
  return {};
}

/** Follow prompts inside a single continuous awake span with no displayed
 * activity. A scheduler delay, a person's chosen wait, and elapsed time
 * between prompts are three different facts. No duration is itself an error. */
export function decisionPauses(trace: BehaviorTrace) {
  const previous = new Map<string, SenseEvent>();
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  const intervals = [];
  let adjacent = 0;
  for (const next of trace.sense) {
    const earlier = previous.get(next.agent);
    previous.set(next.agent, next);
    if (!earlier || next.t <= earlier.t) continue;
    adjacent++;
    if (!step || !trace.body) continue;
    const actor = earlier.agent;
    const span = trace.body.spans.find(s => s.agent === actor && s.begin <= (earlier.t - start) / step && s.end >= (next.t - start) / step);
    if (!span?.place || span.sleeping || span.activity || span.taskId || span.advancing) continue;
    const between = (e: { t: number; agent: string }) => e.agent === actor && e.t > earlier.t && e.t < next.t;
    if (trace.speech.some(between) || trace.action.some(between) || trace.tasks?.some(between) ||
      trace.state.some(s => between(s) && s.kind !== "dwell" && s.kind !== "encounter")) continue;
    const actions = trace.action.filter(a => a.agent === actor && a.t === earlier.t && a.outcomeSource);
    const waited = actions.some(a => a.verb === "wait" && a.ok);
    const last = actions.filter(a => a.verb !== "read" && a.verb !== "wait").at(-1) ?? actions.at(-1);
    const timing = next.timing;
    intervals.push({ agent: actor, earlier: earlier.t, t: next.t, clock: earlier.clock, seconds: next.t - earlier.t,
      place: span.place, room: span.room, waited, seenWithOthers: earlier.sameRoomAwake > 0,
      last: last?.verb ?? "unknown", ok: last?.ok ?? null, drink: last?.ok && last.requestedAction?.toLowerCase() === "drink" || false,
      source: timing?.source ?? "unknown", delaySec: timing && timing.source !== "signal" ? timing.delaySec : null,
      lateSec: timing?.lateSec ?? null });
  }
  return { adjacent, intervals };
}

/** The go tool logs a wait when asked to accompany someone who has no
 * destination yet. Require the same actor, clock and adjacent result. */
export function companionWait(result: Record<string, unknown>, effect?: Record<string, unknown>) {
  if (result.verb !== "go" || result.ok !== true || effect?.kind !== "wait" || effect.agent !== result.agent ||
      effect.tick !== result.tick || typeof result.tick !== "number" || typeof effect.for !== "string") return;
  const whom = effect.for.trim();
  return whom.startsWith("@") ? whom : undefined;
}
