// Decoupled supermarket & grocery floor state: epistemic fog-of-war (shoppers only see the section they walk to),
// multiple brands/prices/stock/limits per aisle, moved-shelf discovery, baskets, and till settlement.
import {
  CASH, CREDIT_CARD, DEBIT_CARD, findItem, moveMoney, nextPaymentNumber, openAccount, paymentId, tillOf, type Account, type Item, type ItemSpec, type PlaceSetup,
} from "@noopolis/model";
import type { PlaceKind } from "./society-bodies.ts";
import type { AgentState } from "./society-world-types.ts";

export interface ShopPlaceLike { id: string; name: string; kind: PlaceKind; label: string; setup: PlaceSetup }
export interface ShopWorldLike {
  of(id: string): AgentState;
  nameOf(id: string): string;
  accounts: Map<string, Account>;
  record: readonly ({ kind: string } & Record<string, unknown>)[];
  newId(label: string): string;
  madeItem(spec: ItemSpec, id: string): Item;
  addItem(id: string, item: Item): void;
  log(kind: string, fields: Record<string, unknown>): void;
  notify(id: string, text: string): void;
}
export type ShopActed = (agent: string, text: string) => void;

export interface ShelfItem {
  id: string;
  category: string;
  brand: string;
  label: string;
  price: number;
  stock: number;
  limit?: number;
  movedFrom?: string;
  availableFromMinute?: number;
  note?: string;
}

export interface ShopSection {
  id: string;
  name: string;
  aliases: readonly string[];
  items: ShelfItem[];
}

export interface BasketItem { sectionId: string; item: ShelfItem; qty: number }

export interface ShopFloor {
  placeId: string;
  sections: ShopSection[];
  baskets: Map<string, BasketItem[]>;
}

const norm = (text: string): string => text.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/^the\s+/, "").replace(/\s+/g, " ");

/** True for grocery/supermarket shops that support aisle-by-aisle browsing (leaves cafés/counters unchanged). */
export function isBrowseableShop(place: ShopPlaceLike | undefined): boolean {
  if (!place || place.kind !== "shop") return false;
  if (place.label === "grocery" || /supermarket|grocery|market|almacen|almacén/i.test(place.name)) {
    return !place.setup.bundles.includes("counter-service");
  }
  return false;
}

/** Builds physical aisles and stocked shelf items for a grocery shop, preserving any custom menu items. */
export function createShopFloor(place: ShopPlaceLike): ShopFloor {
  const sections: ShopSection[] = [
    {
      id: "produce", name: "produce", aliases: ["produce", "fruit", "vegetables", "verduras", "fresh produce"],
      items: [
        { id: "veg-mix", category: "vegetables", brand: "Fresh", label: "fresh vegetables", price: 140, stock: 12 },
        { id: "potatoes", category: "potatoes", brand: "Fresh", label: "bag of potatoes", price: 75, stock: 10 },
        { id: "apples", category: "apples", brand: "Río Negro", label: "red apples", price: 110, stock: 8 },
      ],
    },
    {
      id: "dairy", name: "dairy cold case", aliases: ["dairy cold case", "dairy", "cold case", "fridge", "milk aisle"],
      items: [
        { id: "milk-serenisima", category: "milk", brand: "La Serenísima", label: "La Serenísima whole milk", price: 62, stock: 8, limit: 2 },
        { id: "milk-dia", category: "milk", brand: "Día", label: "Día house milk", price: 54, stock: 6, limit: 2 },
        { id: "butter-ilolay", category: "butter", brand: "Ilolay", label: "Ilolay butter", price: 115, stock: 5 },
        { id: "yogurt-ser", category: "yogurt", brand: "Ser", label: "natural yogurt", price: 68, stock: 6 },
      ],
    },
    {
      id: "aisle-1", name: "aisle 1", aliases: ["aisle 1", "dry goods", "pasta", "yerba", "aisle one"],
      items: [
        { id: "noodles-marolio", category: "pasta", brand: "Marolio", label: "Marolio noodles", price: 58, stock: 10 },
        { id: "pasta-lucchetti", category: "pasta", brand: "Lucchetti", label: "Lucchetti spaghetti", price: 84, stock: 8 },
        { id: "yerba-taragui", category: "yerba", brand: "Taragüi", label: "Taragüi yerba 500g", price: 165, stock: 7 },
        { id: "yerba-playadito", category: "yerba", brand: "Playadito", label: "Playadito yerba 500g", price: 190, stock: 4 },
        { id: "lentils-dia", category: "lentils", brand: "Día", label: "dried lentils", price: 95, stock: 9 },
      ],
    },
    {
      id: "aisle-2", name: "aisle 2", aliases: ["aisle 2", "pantry", "baking", "oil", "aisle two", "cleaning"],
      items: [
        { id: "flour-pureza", category: "flour", brand: "Pureza", label: "Pureza 0000 flour", price: 48, stock: 5, limit: 1, movedFrom: "aisle 1" },
        { id: "oil-dia", category: "oil", brand: "Día", label: "Día sunflower oil", price: 112, stock: 6 },
        { id: "tomato-campagnola", category: "tomato", brand: "La Campagnola", label: "tomato puree", price: 52, stock: 10 },
        { id: "crackers-dia", category: "cookies", brand: "Día", label: "sweet crackers", price: 65, stock: 8 },
        { id: "alcohol-gel", category: "alcohol gel", brand: "Generic", label: "alcohol gel", price: 180, stock: 0, note: "empty shelf" },
      ],
    },
    {
      id: "bakery", name: "bakery", aliases: ["bakery", "bread", "bread rack", "pan"],
      items: [
        { id: "bread-fresh", category: "bread", brand: "Bakery", label: "fresh bread", price: 85, stock: 8, availableFromMinute: 8 * 60 + 30, note: "delivered at 08:30" },
        { id: "toast-dia", category: "crackers", brand: "Día", label: "water crackers", price: 45, stock: 10 },
      ],
    },
    {
      id: "checkout", name: "checkout", aliases: ["checkout", "till", "register", "checkout till", "queue"],
      items: [
        { id: "mints", category: "candy", brand: "DRF", label: "mint candies", price: 30, stock: 12 },
      ],
    },
  ];
  return { placeId: place.id, sections, baskets: new Map() };
}

/** Resolves a shopper's natural destination ("aisle 1", "dairy", "checkout") to a section on this shop floor. */
export function resolveShopSection(floor: ShopFloor, input: string): ShopSection | undefined {
  const want = norm(input);
  if (!want) return undefined;
  return floor.sections.find((sec) => norm(sec.name) === want || sec.aliases.some((alias) => norm(alias) === want))
    ?? floor.sections.find((sec) => norm(sec.name).startsWith(want) && want.length > 2);
}

/** Visible overhead section signs inside the shop (excluding the section the shopper already stands at). */
export function shopSectionNames(floor: ShopFloor, currentSpot: string | undefined): string[] {
  const cur = currentSpot ? norm(currentSpot) : "";
  return floor.sections.map((sec) => sec.name).filter((name) => norm(name) !== cur);
}

const isStockedNow = (item: ShelfItem, minute: number): boolean =>
  item.stock > 0 && (item.availableFromMinute === undefined || minute >= item.availableFromMinute);

/** First-person visual inspection of ONLY the shelves right in front of the shopper, plus structured sense & memory. */
export function inspectShopSection(placeName: string, section: ShopSection, minute: number): {
  text: string; memory: string; stocked: string[]; empty: string[]; moved: { label: string; category: string; from: string }[];
} {
  const stocked: string[] = [];
  const empty: string[] = [];
  const stockedNames: string[] = [];
  const emptyNames: string[] = [];
  const moved: { label: string; category: string; from: string }[] = [];
  for (const item of section.items) {
    if (isStockedNow(item, minute)) {
      const tags = [
        "$" + item.price,
        ...(item.limit ? ["limit " + item.limit] : []),
        ...(item.movedFrom ? ["shelf tag: moved from " + item.movedFrom] : []),
      ];
      stocked.push(item.label + " (" + tags.join(", ") + ")");
      stockedNames.push(item.label);
      if (item.movedFrom) moved.push({ label: item.label, category: item.category, from: item.movedFrom });
    } else {
      empty.push(item.label + " (out of stock" + (item.note ? " — " + item.note : "") + ")");
      emptyNames.push(item.label);
    }
  }
  const shelfText = stocked.length ? "Shelves here: " + stocked.join(", ") + "." : "The shelves here are bare.";
  const emptyText = empty.length ? " Empty: " + empty.join(", ") + "." : "";
  const compact = stocked.slice(0, 4).join(", ") + (empty.length ? "; out of stock: " + empty.map((e) => e.split(" (")[0]).join(", ") : "");
  return {
    text: shelfText + emptyText,
    memory: "At " + placeName + ", " + section.name + " has: " + compact + ".",
    stocked: stockedNames,
    empty: emptyNames,
    moved,
  };
}

/** Picks an item off the shelf of the section the shopper currently stands in and places it in their unpaid basket. */
export function pickShelfItem(floor: ShopFloor, agentId: string, section: ShopSection, query: string, minute: number): { ok: boolean; text: string; picked?: ShelfItem } {
  const want = norm(query);
  if (!want) return { ok: false, text: "Name which item from this shelf you want to take." };
  const exact = section.items.filter((item) => norm(item.label) === want);
  const partial = exact.length ? exact : section.items.filter((item) =>
    norm(item.label).includes(want) || norm(item.brand).includes(want) || norm(item.category) === want || want.includes(norm(item.category)));
  if (!partial.length) {
    return { ok: false, text: "There is no " + query + " on the shelves here in " + section.name + "." };
  }
  const available = partial.filter((item) => isStockedNow(item, minute));
  if (!available.length) {
    const first = partial[0]!;
    return { ok: false, text: first.label + " is out of stock right now" + (first.note ? " (" + first.note + ")" : "") + "." };
  }
  if (available.length > 1) {
    return { ok: false, text: "Multiple options here: " + available.map((item) => item.label + " ($" + item.price + ")").join(" or ") + " — say which one to take." };
  }
  const item = available[0]!;
  const basket = floor.baskets.get(agentId) ?? [];
  const sameCategory = basket.filter((entry) => entry.item.category === item.category).reduce((sum, entry) => sum + entry.qty, 0);
  if (item.limit && sameCategory >= item.limit) {
    return { ok: false, text: "Store rationing limit: at most " + item.limit + " " + item.category + " per household." };
  }
  item.stock -= 1;
  const existing = basket.find((entry) => entry.item.id === item.id);
  if (existing) existing.qty += 1;
  else basket.push({ sectionId: section.id, item, qty: 1 });
  floor.baskets.set(agentId, basket);
  const total = basketTotal(floor, agentId);
  return { ok: true, picked: item, text: "You put " + item.label + " ($" + item.price + ") in your basket (basket total: $" + total + ")." };
}

/** Puts an unpaid item from the shopper's basket back on its shelf. */
export function returnBasketItem(floor: ShopFloor, agentId: string, query: string): { ok: boolean; text: string; label?: string } {
  const basket = floor.baskets.get(agentId);
  if (!basket?.length) return { ok: false, text: "Your basket is empty." };
  const want = norm(query);
  const index = basket.findIndex((entry) => norm(entry.item.label).includes(want) || norm(entry.item.category) === want);
  if (index < 0) return { ok: false, text: "No " + query + " in your basket." };
  const entry = basket[index]!;
  entry.item.stock += 1;
  entry.qty -= 1;
  if (entry.qty <= 0) basket.splice(index, 1);
  if (!basket.length) floor.baskets.delete(agentId);
  return { ok: true, label: entry.item.label, text: "You put " + entry.item.label + " back on the shelf." };
}

/** Total unpaid cost in a shopper's basket. */
export const basketTotal = (floor: ShopFloor, agentId: string): number =>
  (floor.baskets.get(agentId) ?? []).reduce((sum, entry) => sum + entry.item.price * entry.qty, 0);

/** Plain-language summary of unpaid items in the shopper's basket for `Holding:`. */
export function basketHoldingText(floor: ShopFloor, agentId: string): string | undefined {
  const basket = floor.baskets.get(agentId);
  if (!basket?.length) return undefined;
  const items = basket.map((e) => (e.qty > 1 ? e.qty + "x " : "") + e.item.label + " $" + (e.item.price * e.qty)).join(", ");
  return "shopping basket [unpaid: " + items + " — total $" + basketTotal(floor, agentId) + "]";
}

/** Settles all unpaid items in the shopper's basket at the checkout till via debit, credit, or cash. */
export function payBasketAtTill(
  world: ShopWorldLike, agentId: string, place: ShopPlaceLike, floor: ShopFloor, method: "debit" | "credit" | "cash", acted: ShopActed,
): string {
  const basket = floor.baskets.get(agentId);
  if (!basket?.length) return "Your basket is empty. Pick items from the aisles first.";
  const me = world.of(agentId);
  if (norm(me.spot ?? "") !== "checkout") return "Go to the checkout to pay for your basket.";
  const total = basketTotal(floor, agentId);
  const account = world.accounts.get(agentId);
  if (!account) return "You have no bank account here.";
  if (method === "debit" && !findItem(me.items, DEBIT_CARD)) return "You need a debit card to pay by debit card.";
  if (method === "credit" && !findItem(me.items, CREDIT_CARD)) return "You need a credit card to pay by credit card.";
  const party = tillOf(place.id);
  const other = world.accounts.get(party) ?? openAccount();
  const done = moveMoney({ from: method, to: "place", sum: total }, { items: me.items, account }, other, world.newId("cash"));
  if (!done.ok) return done.why;
  me.items = done.items;
  if (done.account) world.accounts.set(agentId, done.account);
  if (done.other) world.accounts.set(party, done.other);
  const bought: string[] = [];
  for (const entry of basket) {
    for (let i = 0; i < entry.qty; i += 1) {
      const owned: Item = world.madeItem({ label: entry.item.label, kind: "goods" }, world.newId(entry.item.label));
      world.addItem(agentId, owned);
    }
    bought.push((entry.qty > 1 ? entry.qty + "x " : "") + entry.item.label);
  }
  floor.baskets.delete(agentId);
  const cashLeft = findItem(me.items, CASH)?.count ?? 0;
  const how = method === "cash" ? "in cash" : "by " + method + " card";
  world.log("bank", {
    agent: agentId, from: method, to: "place", sum: total, party, thing: "checkout till", action: "pay basket " + how,
    payment: paymentId(nextPaymentNumber(world.record)), place: place.id, item: bought.join(", "),
    sellerBalance: world.accounts.get(party)?.balance ?? total,
    buyerBalance: method === "cash" ? cashLeft : done.account?.balance ?? 0,
  });
  acted(agentId, "pays " + total + " " + how + " for " + bought.join(", ") + " at " + place.name + " (till " + (world.accounts.get(party)?.balance ?? total) + ")");
  for (const staff of place.setup.staff) if (staff !== agentId) world.notify(staff, world.nameOf(agentId) + " paid $" + total + " " + how + " for " + bought.join(", "));
  return "Paid $" + total + " " + how + ". You now hold: " + bought.join(", ") + ".";
}

/** Returns shop-scoped `Things:` enforcing epistemic fog-of-war: hides checkout menu until you walk to checkout,
 * and shows live stocked shelves only for the aisle you currently stand in. */
export function shopVisibleThings(floor: ShopFloor, agentId: string, spot: string | undefined, isStaff: boolean, rawThings: readonly string[], minute = 0): string[] {
  if (isStaff) return [...rawThings];
  const atCheckout = norm(spot ?? "") === "checkout";
  if (!atCheckout) {
    const base = rawThings.filter((text) => !/^checkout till:/i.test(text));
    const sec = spot ? resolveShopSection(floor, spot) : undefined;
    if (!sec) return base;
    const stocked = sec.items.filter((item) => isStockedNow(item, minute)).map((item) => item.label + " $" + item.price);
    return stocked.length ? ["shelves here (take): " + stocked.join(", "), ...base] : base;
  }
  const total = basketTotal(floor, agentId);
  if (total > 0) {
    return [
      "checkout till: pay basket by debit card ($" + total + ") or pay basket in cash ($" + total + ")",
      ...rawThings.filter((text) => !/^checkout till:/i.test(text)),
    ];
  }
  return [...rawThings];
}
