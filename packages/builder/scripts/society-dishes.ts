// Used plates and cups. They stay in the room where somebody finished with them, for everybody there to see, until somebody does something about them.
// The world keeps what stands where and whose it was. It never says who should clear it.
import type { HomeTask } from "./society-task-state.ts";

export interface Dish { what: "plate" | "cup"; of: string; room: string; at: number }
/** What the dishes need from the world: who is where, what stands there, and the record. */
interface Room {
  placeOf: (id: string) => { id: string; kind: string } | undefined;
  zoneOf: (id: string) => string | undefined;
  of: (id: string) => { outside: boolean };
  kitchen: { dishes: Map<string, Dish[]> };
}
interface Home extends Room {
  changes: { dishes: boolean };
  seconds: () => number;
  log: (kind: string, fields: Record<string, unknown>) => void;
}
export const WASH = "clear the table and wash up", CARRY = "take the dishes to the kitchen";

export function leaveDish(world: Home, agent: string, what: Dish["what"], room = world.zoneOf(agent)) {
  const place = world.placeOf(agent);
  if (!world.changes.dishes || place?.kind !== "home" || !room || room === "outside") return;
  const all = world.kitchen.dishes.get(place.id) ?? [];
  world.kitchen.dishes.set(place.id, [...all, { what, of: agent, room, at: world.seconds() }]);
  world.log("dish-left", { agent, place: place.id, room, item: what, standing: all.length + 1 });
}

/** What stands in the room where this person is. */
export function dishesSeen(world: Room, id: string): readonly Dish[] {
  const place = world.placeOf(id), room = world.zoneOf(id);
  return place?.kind === "home" && !world.of(id).outside && world.kitchen.dishes.get(place.id)?.filter(d => d.room === room) || [];
}

/** A finished meal leaves a plate. Finished work on the dishes moves or cleans those that stood there when it began. */
export function dishesEnd(world: Home, task: HomeTask) {
  if (!world.changes.dishes) return;
  if (task.action === "eat") leaveDish(world, task.agent, "plate", task.zone ?? world.zoneOf(task.agent));
  const wash = task.action === WASH, all = world.kitchen.dishes.get(task.place);
  if (!all || !wash && task.action !== CARRY) return;
  const room = world.zoneOf(task.agent), taken = (d: Dish) => d.room === room && d.at <= task.startedSec, moved = all.filter(taken);
  if (!moved.length) return;
  world.kitchen.dishes.set(task.place, wash ? all.filter(d => !taken(d)) : all.map(d => taken(d) ? { ...d, room: "kitchen" } : d));
  world.log(wash ? "dish-clean" : "dish-moved", { agent: task.agent, place: task.place, room, taskId: task.taskId, count: moved.length, of: moved.map(d => d.of), oldestSec: world.seconds() - Math.min(...moved.map(d => d.at)) });
}

/** One line for somebody who looks around. */
export function dishLine(seen: readonly Dish[]): string[] {
  const words = (["plate", "cup"] as const).flatMap(what => { const n = seen.filter(d => d.what === what).length; return n ? [n + " " + what + (n > 1 ? "s" : "")] : []; });
  return words.length ? ["dirty dishes (" + words.join(", ") + ")"] : [];
}
