import type { HomeTask } from "./society-task-state.ts";

// These describe time spent on the activity. Completing a session does not imply finishing a product.
const flexible = new Set(["read", "write", "use laptop", "practice", "play", "watch", "draw", "sketch", "rest", "sew mask", "hem"]);
const resumable = new Set([...flexible, "write list", "cut cardboard", "tune"]);
const minutesPattern = /\s+for\s+(\d+)\s*(?:m|min(?:ute)?s?)\.?$/;

export function workPeriod(action: string, requested: string, fallback: number) {
  const match = minutesPattern.exec(requested);
  if (!match && /\s+for\s+[+\-.\d]/.test(requested)) return { error: "Give a whole number of minutes, e.g. for 5 min." };
  if (!match) return { durationSec: fallback, selected: false };
  if (!flexible.has(action)) return { error: "The time needed for " + action + " is fixed." };
  const minutes = Number(match[1]);
  if (minutes < 1 || minutes > 120) return { error: "Choose 1 to 120 minutes for " + action + "." };
  return { durationSec: minutes * 60, selected: true };
}

/** Small local models select from an enum. Endpoint models can specify any whole number of minutes. */
export function workChoices(action: string) {
  return flexible.has(action) ? [action, action + " for 5 min", action + " for 15 min"] : [action];
}

export function workHint(actions: readonly string[]) {
  return actions.some(a => flexible.has(a)) ? " (optional: for N min)" : "";
}

type Work = Pick<HomeTask, "agent" | "prop" | "action" | "place" | "room" | "toolId">;
const key = (t: Work) => JSON.stringify([t.agent, t.place, t.room, t.prop, t.action, t.toolId]);
const horizonSec = 30 * 60;

/** An interrupted work period has a remaining balance, never completion effects.
 * It is local to its worker and station. An explicit new time request supersedes the old plan. */
export function createWorkProgress() {
  const paused = new Map<string, Work & { taskId: string; remainingSec: number; at: number }>();
  function expire(now: number) {
    for (const [id, entry] of paused) if (entry.at > now || now - entry.at > horizonSec) paused.delete(id);
  }
  function pause(task: HomeTask, now: number) {
    if (!resumable.has(task.action) || !task.prop || !task.place || !task.room) return;
    const elapsed = now - task.startedSec;
    if (elapsed > 0 && elapsed < task.durationSec) {
      paused.set(key(task), { ...task, at: now, remainingSec: task.durationSec - elapsed });
    }
  }
  function begin(work: Work, now: number, durationSec: number, selected: boolean) {
    expire(now);
    const previous = paused.get(key(work));
    paused.delete(key(work));
    if (previous && !selected) return { durationSec: previous.remainingSec, resumedFrom: previous.taskId, timing: "remaining" };
    return { durationSec, timing: selected ? "choice" : "default" };
  }
  function describe(agent: string, place: string, room: string, now: number) {
    expire(now);
    return [...paused.values()].filter(t => t.agent === agent && t.place === place && t.room === room)
      .map(t => "Paused: " + t.action + " at the " + t.prop + ". Using it again resumes the " + Math.ceil(t.remainingSec) + "s left.");
  }
  return { begin, pause, describe, reset: () => paused.clear() };
}
