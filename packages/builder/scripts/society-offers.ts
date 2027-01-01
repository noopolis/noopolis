import type { Item } from "@noopolis/model";
import type { AgentState, Offer } from "./society-world-types.ts";

/** A tool means one physical copy. Counted goods and money remain available
 * while the same pile covers the amount. Never substitute a different parcel. */
export function offerSource(items: readonly Item[], promised: Item) {
  return items.find(item => item.kind === promised.kind && item.label === promised.label &&
    item.count >= promised.count && item.delivery?.agent === promised.delivery?.agent &&
    (promised.kind !== "tool" || item.id === promised.id));
}

/** Filter on display and on inventory changes. Once a whole pile is gone,
 * acquiring another one later cannot silently create a fresh offer. */
export const supportedOffers = (offers: Offer[], state: ReadonlyMap<string, AgentState>) =>
  offers.filter(o => offerSource(state.get(o.from)?.items ?? [], o.item));

interface Hands {
  offers?: Offer[];
  of(id: string): AgentState;
  log(kind: string, fields: Record<string, unknown>): void;
}

type Reason = "offer" | "pickup" | "use" | "payment" | "put down" | "phone";

/** The arm goes back with the object still in it. The world records it and the holder knows it. */
export function drawBack(world: Hands, id: string, reason: Reason, which: (offer: Offer) => boolean) {
  const offers = world.offers ?? [], withdrawn = offers.filter(o => o.from === id && which(o));
  if (!withdrawn.length) return "";
  world.offers = offers.filter(o => !withdrawn.includes(o));
  for (const o of withdrawn) world.log("withdraw-offer", {
    agent: id, item: o.item.label, to: o.to, place: o.place, transferId: o.transferId, reason,
  });
  const me = world.of(id);
  const note = "You draw back the " + [...new Set(withdrawn.map(o => o.item.label))].join(" and the ") + ".";
  me.notes = [...me.notes, note].slice(-12);
  return " " + note;
}

/** Each distinct object held out occupies one hand. Several nearby people
 * may see the same object. A new, validated reach can draw the oldest one
 * back, without transferring it, dropping it or picking a recipient. */
export function makeRoomInHand(world: Hands, id: string, reason: Reason, item?: Item) {
  if (!world.offers?.some(o => o.from === id)) return "";
  const me = world.of(id), extended = new Map<Item, Offer[]>();
  for (const o of world.offers) {
    if (o.from !== id) continue;
    const source = offerSource(me.items, o.item);
    if (source) extended.set(source, [...extended.get(source) ?? [], o]);
  }
  const same = item && extended.has(item);
  if (same && (reason === "offer" || reason === "put down")) return "";
  const oldest = extended.keys().next().value;
  const needed = same ? item : extended.size >= 2 ? oldest : undefined;
  if (!needed) return "";
  const held = new Set(extended.get(needed));
  return drawBack(world, id, reason, o => held.has(o));
}

export function holdPhone(world: Hands, id: string) {
  const phone = world.of(id).items.find(item => item.count > 0 && /\b(?:cell|smart|i)?phone\b/i.test(item.label));
  if (phone) makeRoomInHand(world, id, "phone", phone);
}
