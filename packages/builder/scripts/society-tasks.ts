import type { CognitionFeedEntry } from "./society-cognition-bridge.ts";
import type { World } from "./society-world.ts";

/** The physical task and the reason to pay attention have independent lifetimes. */
export interface HomeTask {
  agent: string;
  taskId: string;
  place: string;
  room: string;
  prop: string;
  action: string;
  startedSec: number;
  durationSec: number;
}
export type HomeActionEvent = Omit<HomeTask, "startedSec"> & { kind: "home-action" };
export type TaskStatus = "completed" | "interrupted";
export type TaskObserver = (task: HomeTask, status: TaskStatus, reason: string) => void;

const EXCLUSIVE = new Set(["kettle", "stove", "shower", "sewing table", "cello case"]);

/** An observer can see occupied equipment in the same room, without seeing another person's plan. */
export function visibleWork(active: ReadonlyMap<string, HomeTask>, id: string, place: string | undefined, room: string | undefined,
  nameOf: (who: string) => string, now: number) {
  const exclusive = new Set<string>(), notes: string[] = [];
  for (const task of active.values()) {
    if (!room || !place || task.room !== room || task.place !== place || task.agent === id) continue;
    const busy = EXCLUSIVE.has(task.prop);
    if (busy) exclusive.add(task.prop);
    const remaining = Math.max(1, Math.ceil((task.startedSec + task.durationSec - now) / 10)) * 10;
    notes.push(`${nameOf(task.agent)} is using the ${task.prop} to ${task.action}.`
      + (busy ? ` It is occupied for about ${remaining}s. You can wait for the ${task.prop}.` : ""));
  }
  return { exclusive, notes };
}

export function createTasks(world: World, notify?: TaskObserver) {
  const active = world.activeTasks;
  let last = -Infinity;
  const end = (agent: string, status: TaskStatus, reason: string) => {
    const task = active.get(agent);
    if (!task) return;
    active.delete(agent);
    const expectsUnpack = !!notify && task.action === "unpack groceries" && status === "completed";
    world.log("task_end", { ...task, status, reason, ...(expectsUnpack && { expectsUnpack }) });
    notify?.(task, status, reason);
    if (!task.prop || !EXCLUSIVE.has(task.prop)) return;
    for (const [id, other] of world.state) {
      if (id === agent || !other.waitingFor || world.sleeping(id) || world.placeOf(id)?.id !== task.place || world.roomOf(id) !== task.room) continue;
      const words = new Set(other.waitingFor.toLowerCase().split(/[^a-z]+/));
      if ([task.prop, ...task.action.split(" ")].some(w => w.length >= 3 && words.has(w))) {
        world.notify(id, "The " + task.prop + " is free.");
      }
    }
  };
  const interrupt = (agent: string, reason: string) => end(agent, "interrupted", reason);
  const start = (task: HomeTask) => {
    interrupt(task.agent, "switched tasks");
    active.set(task.agent, task);
  };
  const advance = (now: number): string[] => {
    if (now < last) active.clear();
    last = now;
    const done: string[] = [];
    for (const [id, task] of active) {
      if (world.sleeping(id)) interrupt(id, "fell asleep");
      else if (task.place && world.placeOf(id)?.id !== task.place) interrupt(id, "left the place");
      else if (task.room && world.roomOf(id) !== task.room) interrupt(id, "left the room");
      else if (task.action === "cut cardboard" && !world.propContext(id).scissors) interrupt(id, "no longer holding scissors");
      else if ((task.action === "wipe groceries" || task.action === "unpack groceries") && !world.propContext(id).hasGoods) interrupt(id, "no longer holding groceries");
      else if (now >= task.startedSec + task.durationSec) {
        end(id, "completed", "finished");
        done.push(id);
      }
    }
    return done;
  };
  function occupied(agent: string, place: string, prop: string, action: string) {
    const own = active.get(agent);
    if (own?.prop === prop && own.action === action) return "You are already doing that. You can wait for it to finish.";
    if (!EXCLUSIVE.has(prop)) return;
    for (const task of active.values()) if (task.agent !== agent && task.place === place && task.prop === prop) {
      return world.nameOf(task.agent) + " is using the " + prop + ".";
    }
  }
  const description = (id: string, now: number) => {
    const task = active.get(id);
    if (!task) return "";
    const remaining = Math.max(0, Math.ceil(task.startedSec + task.durationSec - now));
    return `Underway: ${task.action} (${task.prop}, about ${remaining}s left). Talking or waiting lets it continue. Leaving or starting another task stops it.`;
  };
  return { start, advance, interrupt, description, occupied, current: (id: string) => active.get(id) };
}

/** Apply completion effects once. The observer and renderer receive the same terminal signal. */
export function observeTaskEnd(
  world: World, post: (event: HomeActionEvent) => void,
  onCognition: (id: string, event: CognitionFeedEntry) => void,
  onUse: (agent: string, thing: string, action: string, taskId: string) => void,
  finishPantry: (taskId: string, completed: boolean) => void, inspectPantry: (id: string, home: string) => string,
): TaskObserver {
  return (task, status, reason) => {
    const { agent, taskId, place, room, prop, action } = task;
    finishPantry(taskId, status === "completed");
    if (status === "completed") {
      if (prop === "kettle") finishKettle(world, agent, place, action);
      if (action === "check fridge") {
        const contents = inspectPantry(agent, place);
        if (contents) world.of(agent).notes.push(contents);
      }
      onUse(agent, prop, action, taskId);
    }
    const note = status === "completed" ? "Finished" : "Stopped (" + reason + ")";
    world.of(agent).notes.push(`${note}: ${action} at the ${prop}.`);
    post({ kind: "home-action", agent, taskId, place, room, prop, action, durationSec: 0 });
    onCognition(agent, { kind: "task", taskStatus: status, title: prop, text: note + " — " + action });
  };
}

export function finishKettle(world: World, agent: string, place: string, action: string) {
  if (action !== "pour cup") return world.homeProps.record(place, "kettle", action, world.nameOf(agent), world.homeMinute());
  const drink = world.homeProps.drink(place);
  if (!drink) return;
  world.homeProps.pour(place);
  const label = "cup of " + drink;
  world.addItem(agent, { id: "cup-" + world.record.length, kind: "goods", label, use: "drink", count: 1 });
  world.log("poured", { agent, place, item: label });
}
