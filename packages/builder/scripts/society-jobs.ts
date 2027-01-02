// Work as physical state: gaps on a shelf with goods behind it, supplies at a work desk, and customers in the room.
// A job exists only while something is missing and the supplies are there. No clock starts one and nobody is told to do it.
import type { PlaceSetup } from "@noopolis/model";
import type { DecisionTargets } from "./chat-decision.ts";
import type { ShelfItem, ShopFloor } from "./society-shop-types.ts";
import { resolveShopSection } from "./society-shop-browse.ts";
import { workChoices } from "./society-work-progress.ts";
import type { AgentState, Left } from "./society-world-types.ts";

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
export const pile = (left: readonly Left[], place: string, spot: string | undefined, label: string) =>
  left.find(e => e.place === place && e.spot === spot && e.item.label.toLowerCase() === label.toLowerCase());
export const arrived = (item: ShelfItem, minute: number) => item.availableFromMinute === undefined || minute >= item.availableFromMinute;
export const gap = (item: ShelfItem) => Math.max(0, item.room - item.stock);

/** Jobs at the exact spot where a staff member stands. Another aisle is out of view. */
export function jobs(world: WorkView, id: string, visibleOnly = false): Job[] {
  const place = world.placeOf(id), me = world.of(id);
  if (!place || !me.spot || me.outside || !world.isStaff(id, place)) return [];
  const floor = world.shopFloor(place), aisle = floor && resolveShopSection(floor, me.spot);
  const shelves = (aisle && (aisle.id !== "checkout" || floor?.reserves) ? aisle.items : []).filter(item => gap(item) && (visibleOnly || item.back) && arrived(item, world.minute())).map((item): Job =>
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

/** Adds open work to what somebody can use. */
export function jobTargets(open: readonly Pick<Job, "thing" | "action">[], targets: DecisionTargets): DecisionTargets {
  const options = targets.dependent?.["use.action"]?.options;
  if (!open.length || !options) return targets;
  for (const { thing, action } of open) options[thing] = [...options[thing] ?? [], ...workChoices(action)];
  targets.fields["use.thing"] = Object.keys(options);
  return targets;
}
