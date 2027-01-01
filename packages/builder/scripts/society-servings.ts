// Food and drink as portions, seats, and things in use: what one person can see in the room where they stand.
// Each answer is a fact about the room. None of them says what anybody wants or should do.
import { packageLabel, type Item } from "@noopolis/model";
import type { World } from "./society-world.ts";

/** Cooked food has no package. It waits on the stove or the table under this mark. */
export const MEAL_LOT = "meal";
const FOOD: Readonly<Record<string, string>> = { flour: "flatbread", eggs: "fried eggs", vegetables: "cooked vegetables", lentils: "cooked lentils", pasta: "cooked pasta" };
/** What one portion is called in a hand. A snack keeps the name of the food. */
export const mealLabel = (ingredient: string, action: string): string =>
  "plate of " + (action === "get snack" ? ingredient : FOOD[ingredient] ?? ingredient);
export const isPlate = (item: Pick<Item, "label" | "use">): boolean => item.use === "eat" && item.label.startsWith("plate of ");

export interface Serving { kind: "meal" | "drink"; item: string; portions: number }
/** Portions in this kitchen that nobody has claimed yet. `item` of a meal is the exact label to take. */
export function servings(world: World, id: string): Serving[] {
  const place = world.placeOf(id);
  if (place?.kind !== "home" || world.zoneOf(id) !== "kitchen") return [];
  const meals = world.shelf?.(id)?.available(place.id).filter(p => p.taskId === MEAL_LOT) ?? [];
  const item = world.homeProps.kettleNote(place.id, world.homeMinute()) && world.homeProps.drink(place.id);
  return [...meals.map(({ item }) => ({ kind: "meal" as const, item: item.label, portions: item.count })),
    ...(item ? [{ kind: "drink" as const, item, portions: world.homeProps.cups(place.id) }] : [])];
}

/** What is laid out or held out to take. Portions still in the pot are not: the line about the kitchen stock counts them. */
export function laidOut(world: World, id: string): string[] {
  const pot = new Set(servings(world, id).map(s => s.item));
  for (const { item } of [...world.offers.filter(o => o.to === id), ...world.left.filter(e => e.place === world.placeOf(id)?.id)]) pot.delete(packageLabel(item));
  return world.targets(id).fields["take.item"]?.filter(item => item !== "none" && !pot.has(item)) ?? [];
}

/** Whether the food or drink for an action is there, as somebody in the kitchen sees it. Undefined out of its sight, or when
 * the action needs no stock. */
export function canPrepare(world: World, id: string, action: string): boolean | undefined {
  const place = world.placeOf(id), portions = /^cook (\d+) portions$/.exec(action);
  if (place?.kind !== "home" || world.zoneOf(id) !== "kitchen") return undefined;
  return world.shelf?.(id)?.enough(place.id, portions ? "cook" : action, Number(portions?.[1] ?? 1));
}

const SEATS = { sofa: { zone: "living room", seats: 3 }, table: { zone: "kitchen", seats: 4 }, bed: { zone: "bedroom", seats: 2 } } as const;
export type Seat = keyof typeof SEATS;
const isSeat = (thing: string): thing is Seat => Object.hasOwn(SEATS, thing);
export interface SeatFact { thing: Seat; seats: number; free: number; takenBy: string[] }

/** The seat a person's present activity needs, if any. Standing work leaves the chairs free. */
function seatOf(world: World, id: string): Seat | undefined {
  const zone = world.zoneOf(id), task = world.activeTasks.get(id);
  const local = (Object.keys(SEATS) as Seat[]).find(thing => SEATS[thing].zone === zone);
  if (!local) return undefined;
  if (world.sleeping(id)) return "bed";
  if (task?.prop === "sofa" || task?.prop === "bed") return task.prop;
  return task?.action === "eat" || task?.prop === "book" || world.of(id).sitting ? local : undefined;
}

/** Seats in the part of the home where this person stands. */
export function seats(world: World, id: string): SeatFact[] {
  const place = world.placeOf(id), zone = world.zoneOf(id);
  if (place?.kind !== "home") return [];
  return (Object.keys(SEATS) as Seat[]).filter(thing => SEATS[thing].zone === zone).map(thing => {
    const takenBy = [...world.state.keys()].filter(other => world.placeOf(other) === place && world.zoneOf(other) === zone && seatOf(world, other) === thing);
    return { thing, seats: SEATS[thing].seats, free: Math.max(0, SEATS[thing].seats - takenBy.length), takenBy };
  });
}

/** Why this person cannot sit down for an action, or nothing. */
export function seatRefusal(world: World, id: string, thing: string, action: string): string | undefined {
  if (!isSeat(thing) || (thing === "table" && action !== "eat") || action === "get up") return undefined;
  const seat = seats(world, id).find(s => s.thing === thing);
  if (!seat || seat.free || seat.takenBy.includes(id)) return undefined;
  return "Every seat at the " + thing + " is taken by " + new Intl.ListFormat("en").format(seat.takenBy.map(world.nameOf)) + ".";
}

export interface InUse { thing: string; by: string; taskId: string; untilSec: number }
/** Who uses a thing that serves one person at a time, when this person can see it. */
export function inUse(world: World, id: string, thing: string): InUse | undefined {
  if (!world.workInSight(id).exclusive.has(thing)) return undefined;
  for (const task of world.activeTasks.values()) if (task.prop === thing && task.agent !== id && world.inSight(id, task.agent))
    return { thing, by: task.agent, taskId: task.taskId, untilSec: task.startedSec + task.durationSec };
  return undefined;
}
