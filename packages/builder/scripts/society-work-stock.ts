// Work as physical state: gaps on a shelf with goods behind it, supplies at a work desk, and customers in the room.
// A job exists only while something is missing and the supplies are there. No clock starts one and nobody is told to do it.
import type { Item, PlaceSetup } from "@noopolis/model";
import type { DecisionTargets } from "./chat-decision.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { ShelfItem, ShopFloor } from "./society-shop-types.ts";
import { resolveShopSection } from "./society-shop-browse.ts";
import { workChoices } from "./society-work-progress.ts";
import type { AgentState, Left } from "./society-world-types.ts";
import type { Acted, UseHooks } from "./society-use.ts";
import type { World } from "./society-world.ts";

export interface Job {
  thing: string; action: string;
  /** What there will be more of, how many are there now, and how many there is room for. */
  item: string; have: number; room: number;
  /** How many more the supplies allow. */
  supply: number;
  seconds: number;
}
/** What a job reads. The world layer passes its own parts while it builds a menu. */
export interface WorkView {
  placeOf(id: string): { id: string; setup: PlaceSetup } | undefined;
  of(id: string): AgentState;
  isStaff(id: string, place: { setup: PlaceSetup }): boolean;
  shopFloor(place: { id: string; setup: PlaceSetup } | undefined): ShopFloor | undefined;
  minute(): number;
  readonly left: readonly Left[];
}

/** To the back and with a crate to the shelf, then each pack by hand. */
const FETCH_SEC = 40, PACK_SEC = 4;
const pile = (left: readonly Left[], place: string, spot: string | undefined, label: string) =>
  left.find(e => e.place === place && e.spot === spot && e.item.label.toLowerCase() === label.toLowerCase());
const arrived = (item: ShelfItem, minute: number) => item.availableFromMinute === undefined || minute >= item.availableFromMinute;
const gap = (item: ShelfItem) => Math.max(0, item.room - item.stock);

/** Jobs at the exact spot where a staff member stands. Another aisle is out of view. */
export function jobs(world: WorkView, id: string, visibleOnly = false): Job[] {
  const place = world.placeOf(id), me = world.of(id);
  if (!place || !me.spot || me.outside || !world.isStaff(id, place)) return [];
  const floor = world.shopFloor(place), aisle = floor && resolveShopSection(floor, me.spot);
  const shelves = (aisle && aisle.id !== "checkout" ? aisle.items : []).filter(item => gap(item) && (visibleOnly || item.back) && arrived(item, world.minute())).map((item): Job =>
    ({ thing: "shelf", action: "restock " + item.label, item: item.label, have: item.stock, room: item.room, supply: visibleOnly ? 0 : item.back,
      seconds: FETCH_SEC + PACK_SEC * (visibleOnly ? gap(item) : Math.min(gap(item), item.back)) }));
  const work = place.setup.work;
  if (!work || me.spot !== work.at) return shelves;
  const count = (label: string) => pile(world.left, place.id, work.at, label)?.item.count ?? 0;
  return [...shelves, ...work.jobs.flatMap((job): Job[] => {
    const have = count(job.gives.label), times = Math.min(...job.uses.map(need => Math.floor(count(need.label) / need.count)));
    return times > 0 && have + job.gives.count <= job.room
      ? [{ thing: work.at, action: job.action, item: job.gives.label, have, room: job.room, supply: times * job.gives.count, seconds: job.seconds }] : [];
  })];
}

/** Starts a job with the hands. Nothing moves before it is done. */
export function startJob(world: World, id: string, thing: string, said: string, acted: Acted, hooks?: UseHooks): string | undefined {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const job = jobs(world, id).find(j => same(j.thing, thing) && same(j.action, said)), place = world.placeOf(id);
  if (!job && thing === "shelf" && jobs(world,id,true).some(j=>same(j.action,said))) return "There are no more packs in reserve for this shelf.";
  if (!job || !place) return undefined;
  const other = [...world.activeTasks.values()].find(t => t.place === place.id && t.prop === job.thing && t.action === job.action);
  if (other) return other.agent === id ? "You are already doing that." : world.nameOf(other.agent) + " is already doing that.";
  const task = { agent: id, taskId: "task-" + (world.record.length + 1), place: place.id, room: "", prop: job.thing, action: job.action, durationSec: job.seconds };
  world.log("used", { agent: id, thing: job.thing, action: job.action, place: place.id, spot: world.of(id).spot, ...(hooks?.onHomeAction ? { durationSec: job.seconds, taskId: task.taskId } : { instant: true }) });
  acted(id, job.action + " at the " + job.thing);
  if (hooks?.onHomeAction) { hooks.onHomeAction(task); return "You start to " + job.action + " (" + job.seconds + "s)."; }
  finishJob(world, task);
  return "You " + job.action + ".";
}

/** The goods move when the work is done, as far as the supplies still reach. */
export function finishJob(world: World, task: Pick<HomeTask, "agent" | "taskId" | "place" | "prop" | "action">) {
  const job = jobs(world, task.agent).find(j => j.thing === task.prop && j.action === task.action);
  const place = world.placeOf(task.agent);
  if (!job || !place || place.id !== task.place) return;
  const done = (added: number, used: { item: string; count: number }[]) => world.log("work-done", { agent: task.agent, taskId: task.taskId, place: place.id,
    thing: job.thing, action: job.action, item: job.item, added, have: job.have + added, used });
  const shelf = world.shopFloor(place)?.sections.flatMap(s => s.items).find(item => task.prop === "shelf" && task.action === "restock " + item.label);
  if (shelf) {
    const added = Math.min(gap(shelf), shelf.back);
    shelf.stock += added;
    shelf.back -= added;
    done(added, [{ item: shelf.label, count: added }]);
    return;
  }
  const work = place.setup.work, recipe = work?.jobs.find(j => j.action === task.action);
  if (!work || !recipe) return;
  const change = (label: string, by: number) => {
    const found = pile(world.left, place.id, work.at, label), count = (found?.item.count ?? 0) + by;
    const item: Item = { ...(found?.item ?? { id: world.newId(label), kind: "goods", label }), count };
    const next = world.left.flatMap(e => e !== found ? [e] : count > 0 ? [{ ...e, item }] : []);
    world.left = found ? next : [...next, { place: place.id, spot: work.at, pile: true, item }];
  };
  for (const need of recipe.uses) change(need.label, -need.count);
  change(recipe.gives.label, recipe.gives.count);
  done(recipe.gives.count, recipe.uses.map(u => ({ item: u.label, count: u.count })));
}

/** Adds open work to what somebody can use. */
export function jobTargets(open: readonly Pick<Job, "thing" | "action">[], targets: DecisionTargets): DecisionTargets {
  const options = targets.dependent?.["use.action"]?.options;
  if (!open.length || !options) return targets;
  for (const { thing, action } of open) options[thing] = [...options[thing] ?? [], ...workChoices(action)];
  targets.fields["use.thing"] = Object.keys(options);
  return targets;
}

export interface Customer { who: string; at: string; basket: number }
/** People in view of somebody who works here. The basket is what they carry, not what they want. */
export function customers(world: World, id: string): Customer[] {
  const place = world.placeOf(id);
  if (!place || !world.isStaff(id, place)) return [];
  const floor = world.shopFloor(place);
  return [...world.state.keys()].filter(who => who !== id && world.inSight(id, who) && !world.isStaff(who, place)).map(who =>
    ({ who, at: world.of(who).spot ?? "entrance", basket: floor?.baskets.get(who)?.reduce((n, e) => n + e.qty, 0) ?? 0 }));
}

/** Goods behind the shop, as the staff know them. Whether a shelf is low can only be seen at that shelf. */
export function stockroom(world: World, id: string): { section: string; item: string; count: number }[] {
  const place = world.placeOf(id);
  if (!place || !world.isStaff(id, place)) return [];
  return world.shopFloor(place)?.sections.flatMap(s => s.items.filter(i => i.back && arrived(i, world.minute())).map(i => ({ section: s.name, item: i.label, count: i.back }))) ?? [];
}
