import { madeAt } from "./society-food-age.ts";
import { portableMeal, packedLunch } from "./society-packed.ts";
import { advancePans, panEnd } from "./society-pan.ts";
import { advanceKettles, kettleEnd } from "./society-kettle.ts";
import { requiresBothHands } from "@noopolis/model";
import { drawBack } from "./society-offers.ts";
import { unpacking } from "./society-home-rooms.ts";
import type { CognitionFeedEntry } from "./society-cognition-bridge.ts";
import type { World } from "./society-world.ts";
import { EXCLUSIVE, type HomeTask } from "./society-task-state.ts";
import { isPlate } from "./society-servings.ts";
import { dishesEnd } from "./society-dishes.ts";
import { finishJob } from "./society-work-stock.ts";

export type { HomeTask } from "./society-task-state.ts";
import type { HomeActionEvent } from "./society-task-changes.ts";
export type { HomeActionEvent } from "./society-task-changes.ts";
/** Why an act with somebody ends when that person walks away. */
export const OTHER_LEFT = "the other person left";
export type TaskStatus = "completed" | "interrupted";
export type TaskObserver = (task: HomeTask, status: TaskStatus, reason: string, elapsedSec?: number) => void;

export function stillHasTools(world: World, task: HomeTask) {
  const ctx = world.propContext(task.agent);
  const reach = (id: string | undefined, items: readonly { id: string }[]) => !id || items.some(item => item.id === id);
  return task.action === "cut cardboard" ? ctx.shears?.id === task.toolId && ctx.cardboard.some(c => c.id === task.materialId)
    : reach(task.toolId, [...ctx.drawing, ...ctx.books, ...ctx.laptops, ...world.of(task.agent).items.filter(i=>isPlate(i) || (world.changes.rules>=12 && portableMeal(i,world.changes.burn)))]) && reach(task.materialId, ctx.paper);
}

/** The food is gone once the meal is finished. Another plate in the same hand stays. */
function clearPlate(world: World, id: string, plate: string) {
  const me = world.of(id);
  me.items = me.items.flatMap(item => item.id !== plate ? [item] : item.count > 1 ? [{ ...item, count: item.count - 1 }] : []);
  world.pruneOffers();
}

const uses = (task: HomeTask, item: string) => task.toolId === item || task.materialId === item;

/** Called only after a successful reach has been validated. The live
 * task owner reports the stop to observers. Standalone worlds without
 * a controller still share the physical task state and event log. */
export function freeHands(world: World, id: string, interrupt?: (agent: string, reason: string) => void, movingItem?: string) {
  const current = world.activeTasks.get(id);
  // Nobody reads, draws with or types on an object while holding it out or putting it down.
  if (!current || (!requiresBothHands(current.prop, current.action) && !(movingItem && uses(current, movingItem)))) return;
  (interrupt ?? createTasks(world).interrupt)(id, "handling an item");
}

export function createTasks(world: World, notify?: TaskObserver, onFinished?: (task: HomeTask) => void) {
  const active = world.activeTasks;
  let last = -Infinity;
  const end = (agent: string, status: TaskStatus, reason: string, now = world.seconds()) => {
    const task = active.get(agent);
    if (!task) return;
    active.delete(agent);
    const saved=status === "interrupted" && world.workProgress.pause(task, now, reason === "typing a text");
    if (status==="interrupted") {
      if (world.changes.rules>=11) panEnd(world,task,false,reason,now);
      world.changes.stop(task,now,reason,!!saved || world.kitchen.pans.get(task.place)?.task===task);
    } else world.changes.finish(task.taskId);
    const expectsUnpack = !!notify && unpacking(task.action) && status === "completed";
    world.log("task_end", { ...task, status, reason, ...(expectsUnpack && { expectsUnpack }) });
    if (status === "completed") {
      world.homeProps.finishOpening(task.place, task.prop, task.action);
      if (world.changes.rules>=12) (world.of(agent).finished ??= new Map()).set(task.action,now);
      finishJob(world, task);
      dishesEnd(world, task);
      if (task.action==="pack lunch") world.addItem(agent,madeAt(packedLunch(task.taskId,1),now));
      if (task.action === "eat" && task.toolId) clearPlate(world, agent, task.toolId);
      onFinished?.(task);
    }
    if (world.changes.rules===10 || (world.changes.rules>=11 && status==="completed")) panEnd(world,task,status==="completed",reason,now);
    if (world.changes.rules>=9) kettleEnd(world,task,status==="completed",reason,now);
    notify?.(task, status, reason, Math.max(0, now - task.startedSec));
    if (!task.prop || !EXCLUSIVE.has(task.prop)) return;
    for (const [id, other] of world.state) {
      if (id === agent || !other.waitingFor || world.sleeping(id) || world.placeOf(id)?.id !== task.place || world.roomOf(id) !== task.room) continue;
      const words = other.waitingFor.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      if ((" " + words.join(" ") + " ").includes(" " + task.prop + " ")
        || task.action.split(" ").some(w => w.length >= 3 && words.includes(w))) {
        // Someone can start another task before the waiting person gets a turn.
        // The change just witnessed is durable. Availability comes from live state.
        world.notify(id, world.nameOf(agent) + " stopped using the " + task.prop + ".");
      }
    }
  };
  // Time spent together is over when the other leaves. Nobody takes that up again later.
  const interrupt = (agent: string, reason: string) => end(agent, world.changes.life === 2 && reason === OTHER_LEFT ? "completed" : "interrupted", reason);
  const start = (task: HomeTask) => {
    interrupt(task.agent, "switched tasks");
    // New work withdraws the outstretched hand. Recipients may still
    // collect items left on a surface, or accept a later fresh offer.
    const occupied = requiresBothHands(task.prop, task.action);
    drawBack(world, task.agent, "use", o => occupied || uses(task, o.item.id));
    active.set(task.agent, task);
    world.changes.resume(task);
  };
  const advance = (now: number): string[] => {
    if (now < last) { active.clear(); world.workProgress.reset(); world.homeProps.reset(); world.kitchen.reset(); world.changes.reset(); }
    last = now;
    if (world.changes.rules>=11) world.workProgress.expire(now);
    advanceKettles(world,now);
    advancePans(world,now);
    const done: string[] = [];
    const stop = (id: string, reason: string) => end(id, "interrupted", reason, now);
    for (const [id, task] of active) {
      if (world.sleeping(id)) stop(id, "fell asleep");
      else if (task.place && world.placeOf(id)?.id !== task.place) stop(id, "left the place");
      else if (task.room && world.roomOf(id) !== task.room) stop(id, "left the room");
      else if (task.zone && world.zoneOf(id) !== task.zone) stop(id, "left the work area");
      else if (task.toolId && !stillHasTools(world, task)) stop(id, "materials out of reach");
      else if (task.action === "cut cardboard" && !world.propContext(id).scissors) stop(id, "no longer holding scissors");
      else if (task.action === "unpack groceries" && !world.propContext(id).hasOwn) stop(id, "no longer holding groceries to unpack");
      else if ((task.action === "wipe groceries" || task.action === "unpack all groceries") && !world.propContext(id).hasGoods) stop(id, "no longer holding groceries");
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
    if (prop==="kettle" && world.kitchen.heating.has(place)) return "The kettle is still heating.";
    if (!EXCLUSIVE.has(prop)) return;
    for (const task of active.values()) if (task.agent !== agent && task.place === place && task.prop === prop) {
      return world.nameOf(task.agent) + " is using the " + prop + ".";
    }
  }
  const description = (id: string, now: number) => {
    const task = active.get(id);
    if (!task) return "";
    const remaining = Math.max(0, Math.ceil(task.startedSec + task.durationSec - now));
    const hands = requiresBothHands(task.prop, task.action) ? " Both hands are busy. Handling an item or typing will interrupt this." : "";
    return `Underway: ${task.action} (${task.prop}, about ${remaining}s left). Talking or waiting lets it continue. Leaving or starting another task stops it.${hands}`;
  };
  return { start, advance, interrupt, description, occupied, current: (id: string) => active.get(id) };
}

/** Apply completion effects once. The observer and renderer receive the same terminal signal. */
export function observeTaskEnd(
  world: World, post: (event: HomeActionEvent) => void,
  onCognition: (id: string, event: CognitionFeedEntry) => void,
  onUse: (agent: string, thing: string, action: string, taskId: string, fraction?: number) => void,
  finishPantry: (taskId: string, completed: boolean, discarded?:boolean) => void, inspectPantry: (id: string, home: string) => string,
): TaskObserver {
  return (task, status, reason, elapsed = 0) => {
    const { agent, taskId, place, room, prop, action } = task;
    // Once someone has actually eaten from a serving it cannot go back into stock.
    // The remaining food stays with that diner if they resume at the same table.
    const eating = action === "eat";
    const spent = status === "completed" ? task.durationSec : Math.min(elapsed, task.durationSec);
    const claim=task.pantryTaskId ?? taskId;
    const pan=world.kitchen.pans.get(place);
    if (pan?.task.taskId===taskId) pan.settle=(done,discarded)=>finishPantry(claim,done,discarded);
    else finishPantry(claim, status === "completed" || (eating && spent > 0) || world.kitchen.heating.get(place)?.taskId === taskId);
    if (eating && spent > 0) onUse(agent, prop, action, taskId, spent / (task.portionSec ?? task.durationSec));
    if (status === "completed") {
      if (prop === "kettle" && (world.changes.rules<9 || action === "pour cup")) finishKettle(world, agent, place, action);
      if (action === "check fridge") {
        const contents = inspectPantry(agent, place);
        if (contents) world.of(agent).notes.push(contents);
      }
      // A serving of drink takes effect at the first sip. The ending releases attention only.
      if (!eating && action !== "drink") onUse(agent, prop, action, taskId);
    }
    const note = status === "completed" ? "Finished" : "Stopped (" + reason + ")";
    world.of(agent).notes.push(`${note}: ${action} ${action === "drink" ? "from" : "at"} the ${prop}.`);
    if (status==="completed" || !world.changes.posts) post({ kind: "home-action", agent, taskId, place, room: task.zone ?? room, prop, action, durationSec: 0 });
    onCognition(agent, { kind: "task", taskStatus: status, title: prop, text: note + ": " + action });
  };
}

export function finishKettle(world: World, agent: string, place: string, action: string) {
  if (action !== "pour cup") return world.homeProps.record(place, "kettle", action, world.nameOf(agent), world.homeMinute());
  const drink = world.homeProps.drink(place);
  if (!drink) return;
  world.homeProps.pour(place);
  const label = "cup of " + drink;
  world.addItem(agent, madeAt({ id: "cup-" + world.record.length, kind: "goods", label, use: "drink", count: 1 }, world.seconds()));
  world.log("poured", { agent, place, item: label });
}
