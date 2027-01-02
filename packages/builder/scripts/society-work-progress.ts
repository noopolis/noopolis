import { OPEN_ENDED_WORK } from "@noopolis/model";
import { hash, type AgentMindSpec } from "./society-bodies.ts";
import type { HomeTask } from "./society-task-state.ts";

// These describe time spent on the activity. Completing a session does not imply finishing a product.
const flexible = new Set(["applaud", "eat", "rest", ...OPEN_ENDED_WORK]);
const resumable = new Set([...flexible, "write list", "cut cardboard", "tune"]);
resumable.delete("applaud"); // A fresh act, never a request to finish earlier applause.
// Leaving the bathroom ends the routine. A second choice starts a fresh action.
const personal = new Map([["brush teeth", 5], ["take shower", 30]]);
const minutesPattern = /\s+for\s+(\d+)\s*(?:m|min(?:ute)?s?)\.?$/;

export function workPeriod(action: string, requested: string, fallback: number) {
  const match = minutesPattern.exec(requested);
  if (!match && /\s+for\s+[+\-.\d]/.test(requested)) return { error: "Give a whole number of minutes, e.g. for 5 min." };
  if (!match) return { durationSec: fallback, selected: false };
  if (!flexible.has(action) && !personal.has(action)) return { error: "The time needed for " + action + " is fixed." };
  const minutes = Number(match[1]);
  const max = action === "eat" ? 60 : action === "applaud" ? 10 : personal.get(action) ?? 120;
  if (minutes < 1 || minutes > max) return { error: "Choose 1 to " + max + " minutes for " + action + "." };
  return { durationSec: minutes * 60, selected: true };
}

/** A bigger pot takes longer to cut and stir, far less than cooking each portion alone. */
export const EXTRA_PORTION_SEC = 30;
const MAX_PORTIONS = 4;
export const cookPortions = (action: string, requested: string): number =>
  action === "cook" ? Math.min(MAX_PORTIONS, Math.max(1, Number(/^cook (\d+) portions$/.exec(requested)?.[1] ?? 1))) : 1;

/** Small local models select from an enum. Endpoint models can specify any whole number of minutes. */
export function workChoices(action: string) {
  if (action === "brush teeth") return [action, action + " for 1 min", action + " for 2 min", action + " for 3 min"];
  if (action === "take shower") return [action, action + " for 5 min", action + " for 10 min", action + " for 15 min"];
  if (action === "cook") return [action, ...Array.from({ length: MAX_PORTIONS - 1 }, (_, n) => "cook " + (n + 2) + " portions")];
  if (action === "applaud") return [action, action + " for 2 min", action + " for 3 min"];
  return flexible.has(action) ? [action, action + " for 5 min", action + " for 15 min"] : [action];
}

export function workHint(actions: readonly string[]) {
  for (const [action, max] of personal) if (actions.includes(action)) return ` (optional: ${action} for 1–${max} min)`;
  const open = actions.filter(a => flexible.has(a));
  if (open.includes("eat")) return " (optional: eat for N min)";
  return open.length ? " (optional: for N min)" : "";
}

/** Default pace is an assumption, stable for each diner. A nearby departure
 * can shorten the plan. Only the mind decides whether to start, stop or leave. */
export function mealSeconds(seed: string, id: string, minute: number, spec?: Pick<AgentMindSpec, "day" | "home">) {
  const pace = 8 * 60 + 30 * (hash(seed + "/dining/" + id) % 15);
  const next = Math.min(...(spec?.day ?? []).filter(leg => leg.at > minute && leg.to !== spec?.home).map(leg => leg.at - minute));
  // A departure in a few seconds should not cause an instant meal. The schedule can interrupt it.
  return Math.min(pace, Math.max(180, Math.round(next * 60)));
}

type Work = Pick<HomeTask, "agent" | "prop" | "action" | "place" | "room" | "toolId" | "materialId">;
const key = (t: Work) => JSON.stringify([t.agent, t.place, t.room, t.prop, t.action, t.toolId, t.materialId]);
const horizonSec = 30 * 60;

/** An interrupted work period has a remaining balance, never completion effects.
 * It is local to its worker and station. An explicit new time request supersedes the old plan. */
export function createWorkProgress(meal?: (agent: string) => number, seed?: string, drop?:(segment:string,why:string,at:number)=>void) {
  const paused = new Map<string, HomeTask & { remainingSec: number; at: number }>();
  function expire(now: number) {
    for (const [id, entry] of paused) if (entry.at > now || now - entry.at > horizonSec) {
      if (entry.at<=now) drop?.(entry.taskId,"work left too long",now);
      paused.delete(id);
    }
  }
  function pause(task: HomeTask, now: number, keepUnstarted = false) {
    if (!task.open && !resumable.has(task.action) || !task.prop || !task.place || (!task.room && !(task.action==="eat" && task.prop==="packed lunch" && task.toolId))) return;
    const elapsed = now - task.startedSec;
    // An immediate second interruption cannot erase work already done before resuming.
    if ((elapsed > 0 || ((keepUnstarted || task.resumedFrom) && elapsed === 0)) && elapsed < task.durationSec) {
      paused.set(key(task), { ...task, at: now, remainingSec: task.durationSec - elapsed });
      return true;
    }
  }
  function served(work: Work, now: number, selected: boolean) {
    expire(now);
    return work.action === "eat" && !selected && paused.has(key(work));
  }
  function begin(work: Work, now: number, durationSec: number, selected: boolean): {
    durationSec: number; timing: "remaining" | "choice" | "default"; portionSec?: number; resumedFrom?: string;
  } {
    expire(now);
    const previous = paused.get(key(work));
    paused.delete(key(work));
    if (previous && selected) drop?.(previous.taskId,"chose a new duration",now);
    const resumed = previous && !selected ? previous : undefined;
    const eating = work.action === "eat";
    // The same person has a usual pace. Explicit choices always take precedence.
    // These are engineering defaults, independent of research-only label data.
    let usual = eating && !selected ? meal?.(work.agent) : undefined;
    if (!selected && seed !== undefined && personal.has(work.action)) {
      const pace = hash(seed + "/" + work.action + "/" + work.agent);
      usual = work.action === "brush teeth" ? 90 + 15 * (pace % 7) : 240 + 60 * (pace % 9);
    }
    const seconds = resumed?.remainingSec ?? usual ?? durationSec;
    const portion = eating ? { portionSec: resumed?.portionSec ?? seconds } : {};
    if (resumed) return { ...portion, durationSec: seconds, resumedFrom: resumed.taskId, timing: "remaining" };
    return { ...portion, durationSec: seconds, timing: selected ? "choice" : "default" };
  }
  function describe(agent: string, place: string, room: string, now: number) {
    expire(now);
    return [...paused.values()].filter(t => t.agent === agent && t.place === place && t.room === room)
      .map(t => "Paused: " + t.action + " at the " + t.prop + ". "
        + (t.materialId ? "With the same " + (t.action === "cut cardboard" ? "piece and scissors" : "paper") + " you can resume the " : "Using it again resumes the ")
        + Math.ceil(t.remainingSec) + "s left.");
  }
  function remaining(work: Work, now: number) {
    expire(now);
    return paused.get(key(work))?.remainingSec;
  }
  function unfinished(agent:string,place:string,now:number) {
    expire(now);
    return [...paused.values()].filter(t=>t.agent===agent && t.place===place).sort((a,b)=>b.at-a.at);
  }
  function saved(agent:string,now:number) {
    return [...paused.values()].filter(t=>t.agent===agent && now-t.at<=horizonSec && t.at<=now);
  }
  return { saved, begin, pause, expire, served, describe, remaining, unfinished, reset: () => paused.clear() };
}
