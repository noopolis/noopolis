import { readyToEat } from "./society-food-age.ts";
import { CASH, CREDIT_CARD, DEBIT_CARD, findItem, moveMoney, nextPaymentNumber, openAccount, paymentId, tillOf, type Item } from "@noopolis/model";
import { handsNeeded, SHOPPING_BAG } from "./society-carrying.ts";
import { makeRoomInHand } from "./society-offers.ts";
import type { ShopWorldLike, ShopPlaceLike, ShopFloor, ShopActed } from "./society-shop-types.ts";

export const shopName = (text: string): string => text.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/^the\s+/, "").replace(/\s+/g, " ");

function markedFor(world: ShopWorldLike, note?: string) {
  const name = /^for\s+(.+)$/i.exec(note ?? "")?.[1]?.trim();
  if (!name || !world.state) return;
  const names = [...world.state.keys()].filter(id => world.nameOf(id).toLowerCase().normalize("NFC") === name.toLowerCase().normalize("NFC"));
  const agent = names[0];
  return agent && names.length === 1 ? { agent, name } : undefined;
}

/** A separate record at collection lets an observer compare a later bill with the original hold. */
export function reservationMark(world: ShopWorldLike, floor: ShopFloor, shopper: string) {
  const note = floor.baskets.get(shopper)?.at(-1)?.hold?.note ?? "";
  return { reserved: true, reservationNote: note, forAgent: markedFor(world, note)?.agent ?? "" };
}

export function openingDeliveries(state: ReadonlyMap<string, { items: Item[] }>) {
  return [...state].flatMap(([owner, s]) => s.items.flatMap(i => i.delivery && i.kind === "goods"
    ? [{ owner, item: i.label, forAgent: i.delivery.agent, count: i.count }] : []));
}

/** Offer methods the shopper physically holds. Trying one can still fail
 * at the till. Do not reveal account existence, balance or credit limits. */
export function basketMethods(items: readonly Item[]) {
  return [
    ...(findItem(items, DEBIT_CARD) ? ["pay basket by debit card"] : []),
    ...(findItem(items, CREDIT_CARD) ? ["pay basket by credit card"] : []),
    ...(findItem(items, CASH) ? ["pay basket in cash"] : []),
  ];
}

/** Total unpaid cost in a shopper's basket. */
export const basketTotal = (floor: ShopFloor, agentId: string): number =>
  (floor.baskets.get(agentId) ?? []).reduce((sum, entry) => sum + entry.item.price * entry.qty, 0);

/** Plain-language summary of unpaid items in the shopper's basket for `Holding:`. */
export function basketHoldingText(floor: ShopFloor, agentId: string): string | undefined {
  const basket = floor.baskets.get(agentId);
  if (!basket?.length) return undefined;
  const items = basket.map((e) => (e.reserved ? "reserved " : "") + (e.qty > 1 ? e.qty + "x " : "") + e.item.label + (e.hold?.note ? " (" + e.hold.note + ")" : "") + " $" + (e.item.price * e.qty)).join(", ");
  return "shopping basket [unpaid: " + items + "; total $" + basketTotal(floor, agentId) + "] (hand to shelf to return at the original section or checkout)";
}

/** Settles all unpaid items in the shopper's basket at the checkout till via debit, credit, or cash. */
export function payBasketAtTill(
  world: ShopWorldLike, agentId: string, place: ShopPlaceLike, floor: ShopFloor, method: "debit" | "credit" | "cash", acted: ShopActed,
): string {
  const basket = floor.baskets.get(agentId);
  if (!basket?.length) return "Your basket is empty. Pick items from the aisles first.";
  const me = world.of(agentId);
  if (shopName(me.spot ?? "") !== "checkout") return "Go to the checkout to pay for your basket.";
  const total = basketTotal(floor, agentId);
  const account = world.accounts.get(agentId);
  if (method !== "cash" && !account) return "You have no bank account here.";
  if (method === "debit" && !findItem(me.items, DEBIT_CARD)) return "You need a debit card to pay by debit card.";
  if (method === "credit" && !findItem(me.items, CREDIT_CARD)) return "You need a credit card to pay by credit card.";
  const party = tillOf(place.id);
  const other = world.accounts.get(party) ?? openAccount();
  const done = moveMoney({ from: method, to: "place", sum: total }, { items: me.items, account }, other, world.newId("cash"));
  if (!done.ok) return done.why;
  const given = method === "cash" ? CASH : method === "debit" ? DEBIT_CARD : CREDIT_CARD;
  makeRoomInHand(world, agentId, "payment", findItem(me.items, given));
  me.items = done.items;
  world.pruneOffers?.();
  if (done.account) world.accounts.set(agentId, done.account);
  if (done.other) world.accounts.set(party, done.other);
  const bought: string[] = [];
  const marked = basket.map(entry => ({ entry, delivery: markedFor(world, entry.hold?.note) }));
  for (const { entry, delivery } of marked) {
    for (let i = 0; i < entry.qty; i += 1) {
      const owned: Item = world.madeItem({ label: entry.item.label, kind: "goods" }, world.newId(entry.item.label));
      if(!delivery && world.withoutKitchen?.(agentId) && readyToEat(owned)) owned.use="eat";
      world.addItem(agentId, delivery ? { ...owned, delivery } : owned);
    }
    bought.push(entry.reserved
      ? "reserved " + entry.item.label + (entry.hold?.note ? " (" + entry.hold.note + ")" : "")
      : (entry.qty > 1 ? entry.qty + "x " : "") + entry.item.label);
  }
  floor.baskets.delete(agentId);
  const packed = handsNeeded(me.items, me.own) > 2;
  if (packed) world.addItem(agentId, world.madeItem(SHOPPING_BAG, world.newId(SHOPPING_BAG.label)));
  const cashLeft = findItem(me.items, CASH)?.count ?? 0;
  const how = method === "cash" ? "in cash" : "by " + method + " card";
  const notice = world.nameOf(agentId) + " paid $" + total + " " + how + " for " + bought.join(", ");
  const staffHere = place.setup.staff.filter(id => id !== agentId && world.inSight?.(id, agentId)
    && !world.sleeping?.(id) && shopName(world.of(id).spot ?? "") === "checkout");
  const payment = paymentId(nextPaymentNumber(world.record));
  for (const id of staffHere) {
    const clerk = world.of(id);
    clerk.tillNotices = [...clerk.tillNotices ?? [], { payment, notice }].slice(-12);
  }
  world.log("bank", {
    ...(staffHere.length && { counter: { staff: staffHere, customer: world.nameOf(agentId), notice } }),
    agent: agentId, from: method, to: "place", sum: total, party, thing: "checkout till", action: "pay basket " + how,
    payment, place: place.id, item: bought.join(", "),
    ...(packed && { packedIn: SHOPPING_BAG.label }), basketVersion: 2, goods: marked.map(({ entry: e, delivery }) => ({ ...(delivery && { forAgent: delivery.agent }), label: e.item.label, count: e.qty, unitPrice: e.item.price,
      reserved: !!e.reserved, ...(e.hold?.note && { note: e.hold.note }) })),
    sellerBalance: world.accounts.get(party)?.balance ?? total,
    buyerBalance: method === "cash" ? cashLeft : done.account?.balance ?? 0,
  });
  acted(agentId, "pays " + total + " " + how + " for " + bought.join(", ") + " at " + place.name + " (till " + (world.accounts.get(party)?.balance ?? total) + ")");
  for (const staff of place.setup.staff) if (staff !== agentId) world.notify(staff, notice);
  return "Paid $" + total + " " + how + ". You now hold: " + bought.join(", ") + "." + (packed ? " It is packed in a " + SHOPPING_BAG.label + "." : "");
}
