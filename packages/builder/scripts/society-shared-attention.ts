import type { WorldView } from "./society-bodies.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { World } from "./society-world.ts";

const dining = (task: HomeTask) => task.action === "eat" && task.prop === "table";
const mealWait = /\b(?:meal|food|breakfast|lunch|dinner|supper|toast|eating|desayun\w*|almuerz\w*|cena|comida)\b/i;

/** A change at a shared surface can attract attention even without a direct address.
 * No automatic dialogue, task, new instruction or obligation to eat. */
export function tableAttention(world: World, view: WorldView) {
  const recent = new Map<string, number>();
  const eligible = (agent: string, now: number) => {
    const here = view.where(agent);
    if (world.bodyOf(agent) !== "llm" || here.moving || world.sleeping(agent) || world.activeTasks.has(agent)
        || world.placeOf(agent)?.kind !== "home" || (recent.get(agent) ?? -Infinity) > now) return false;
    if (here.activity && !/^(?:idle|standing|waiting|wait|eat|kitchen|none)$/i.test(here.activity)) return false;
    const goal = world.of(agent).waitingFor;
    return !goal || (mealWait.test(goal) && !/\b\d{1,2}:\d{2}\b/.test(goal));
  };
  const stillVisible = (agent: string, now: number) => eligible(agent, now)
    && [...world.activeTasks.values()].some(t => dining(t) && world.nextTo(t.agent, agent));
  const start = (task: HomeTask, notify: (agent: string) => void) => {
    if (!dining(task) || world.placeOf(task.agent)?.kind !== "home") return;
    // A second person joining an ongoing meal is not another call to everyone at the table.
    if ([...world.activeTasks.values()].some(t => t.agent !== task.agent && dining(t) && world.nextTo(task.agent, t.agent))) return;
    for (const agent of world.state.keys()) {
      if (agent !== task.agent && world.nextTo(agent, task.agent) && eligible(agent, task.startedSec)) notify(agent);
    }
  };
  const finished = (task: HomeTask, restSec: number) => {
    if (dining(task)) recent.set(task.agent, task.startedSec + task.durationSec + restSec);
  };
  return { start, finished, stillVisible, reset: () => recent.clear() };
}
