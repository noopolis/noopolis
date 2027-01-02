// Decoupled supermarket & grocery floor state: epistemic fog-of-war (shoppers only see the section they walk to),
// multiple brands/prices/stock/limits per aisle, moved-shelf discovery, baskets, and till settlement.
import { GROCERY_XY, type Item } from "@noopolis/model";
import { addShelfChoices } from "./society-choice-history.ts";
import { basketMethods, basketTotal, shopName as norm } from "./society-shop-checkout.ts";
export { basketTotal, basketHoldingText, payBasketAtTill } from "./society-shop-checkout.ts";
import type { DecisionTargets } from "./chat-decision.ts";
import type { BasketItem, ShelfItem, ShopFloor, ShopHold, ShopPlaceLike, ShopSection } from "./society-shop-types.ts";
export type { BasketItem, ShelfItem, ShopActed, ShopFloor, ShopHold, ShopPlaceLike, ShopSection, ShopWorldLike } from "./society-shop-types.ts";

/** True for grocery/supermarket shops that support aisle-by-aisle browsing (leaves cafés/counters unchanged). */
export function isBrowseableShop(place: ShopPlaceLike | undefined): boolean {
  if (!place || place.kind !== "shop") return false;
  if (place.label === "grocery" || /supermarket|grocery|market|almacen|almacén/i.test(place.name)) {
    return !place.setup.bundles.includes("counter-service");
  }
  return false;
}

/** Packs sold before the run starts. An opening condition, like the stock itself. */
const SOLD_EARLY: Readonly<Record<string, number>> = { potatoes: 4, "milk-dia": 6, "noodles-marolio": 6, "yerba-playadito": 3, "crackers-dia": 4, "toast-dia": 4 };

/** Builds physical aisles and stocked shelf items for a grocery shop, preserving any custom menu items. */
export function createShopFloor(place: ShopPlaceLike, reserves=true): ShopFloor {
  const sections = [
    {
      id: "produce", name: "produce", aliases: ["produce", "fruit", "vegetables", "verduras", "fresh produce"], xy: GROCERY_XY.produce,
      items: [
        { id: "veg-mix", category: "vegetables", brand: "Fresh", label: "fresh vegetables", price: 140, stock: 12 },
        { id: "potatoes", category: "potatoes", brand: "Fresh", label: "bag of potatoes", price: 75, stock: 10 },
        { id: "onions", category: "onions", brand: "Fresh", label: "red onions", price: 65, stock: 10 },
        { id: "apples", category: "apples", brand: "Río Negro", label: "red apples", price: 110, stock: 8 },
      ],
    },
    {
      id: "dairy", name: "dairy cold case", aliases: ["dairy cold case", "dairy", "cold case", "fridge", "milk aisle"], xy: GROCERY_XY["dairy cold case"],
      items: [
        { id: "milk-serenisima", category: "milk", brand: "La Serenísima", label: "La Serenísima whole milk", price: 62, stock: 8, limit: 2 },
        { id: "milk-dia", category: "milk", brand: "Día", label: "Día house milk", price: 54, stock: 6, limit: 2 },
        { id: "eggs", category: "eggs", brand: "Granja", label: "half-dozen eggs", price: 110, stock: 8 },
        { id: "butter-ilolay", category: "butter", brand: "Ilolay", label: "Ilolay butter", price: 115, stock: 5 },
        { id: "yogurt-ser", category: "yogurt", brand: "Ser", label: "natural yogurt", price: 68, stock: 6 },
      ],
    },
    {
      id: "aisle-1", name: "aisle 1", aliases: ["aisle 1", "dry goods", "pasta", "yerba", "aisle one"], xy: GROCERY_XY["aisle 1"],
      items: [
        { id: "noodles-marolio", category: "pasta", brand: "Marolio", label: "Marolio noodles", price: 58, stock: 10 },
        { id: "pasta-lucchetti", category: "pasta", brand: "Lucchetti", label: "Lucchetti spaghetti", price: 84, stock: 8 },
        { id: "yerba-taragui", category: "yerba", brand: "Taragüi", label: "Taragüi yerba 500g", price: 165, stock: 7 },
        { id: "yerba-playadito", category: "yerba", brand: "Playadito", label: "Playadito yerba 500g", price: 190, stock: 4 },
        { id: "coffee-cabrales", category: "coffee", brand: "Cabrales", label: "Cabrales ground coffee", price: 195, stock: 6 },
        { id: "tea-taragui", category: "tea", brand: "Taragüi", label: "Taragüi tea bags", price: 90, stock: 8 },
        { id: "lentils-dia", category: "lentils", brand: "Día", label: "dried lentils", price: 95, stock: 9 },
      ],
    },
    {
      id: "aisle-2", name: "aisle 2", aliases: ["aisle 2", "pantry", "baking", "oil", "aisle two", "cleaning"], xy: GROCERY_XY["aisle 2"],
      items: [
        { id: "flour-pureza", category: "flour", brand: "Pureza", label: "Pureza 0000 flour", price: 48, stock: 5, limit: 1, movedFrom: "aisle 1" },
        { id: "oil-dia", category: "oil", brand: "Día", label: "Día sunflower oil", price: 112, stock: 6 },
        { id: "tomato-campagnola", category: "tomato", brand: "La Campagnola", label: "tomato puree", price: 52, stock: 10 },
        { id: "crackers-dia", category: "cookies", brand: "Día", label: "sweet crackers", price: 65, stock: 8 },
        { id: "alcohol-gel", category: "alcohol gel", brand: "Generic", label: "alcohol gel", price: 180, stock: 0, note: "empty shelf" },
      ],
    },
    {
      id: "bakery", name: "bakery", aliases: ["bakery", "bread", "bread rack", "pan"], xy: GROCERY_XY.bakery,
      items: [
        { id: "bread-fresh", category: "bread", brand: "Bakery", label: "fresh bread", price: 85, stock: 8, availableFromMinute: 8 * 60 + 30, note: "delivered at 08:30" },
        { id: "toast-dia", category: "crackers", brand: "Día", label: "water crackers", price: 45, stock: 10 },
      ],
    },
    {
      id: "checkout", name: "checkout", aliases: ["checkout", "till", "register", "checkout till", "queue"], xy: GROCERY_XY.checkout,
      items: [
        { id: "mints", category: "candy", brand: "DRF", label: "mint candies", price: 30, stock: 12 },
      ],
    },
  ];
  const floor: ShopFloor = { ...(reserves && {reserves}), placeId: place.id, holds: [], baskets: new Map(), sections: sections.map(section => ({ ...section, items: section.items.map(item => {
    // The reserve is one full shelf. Earlier sales left gaps out front. A purchase limit applies to buyers only.
    const product: Omit<ShelfItem, "room" | "back"> = item, room=item.stock+(SOLD_EARLY[item.id] ?? 0);
    return { ...product, room, back: reserves ? room : product.limit === 1 ? 0 : item.stock };
  }) })) };
  for (const sign of place.setup.signs) {
    const match = /reserved\s+(.+?)\s+for\s+([A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)?)(?:\s*\(([^)]+)\))?/i.exec(sign.text);
    if (!match) continue;
    const item = reservationItem(floor, match[1]!);
    if (item) addHold(floor, item, match[2]!, match[3]?.trim());
  }
  return floor;
}

// A category can be shorthand for the label, but cannot override
// a missing brand, grade or subtype. Match entire words, including digits.
const words = (text: string) => norm(text).match(/[\p{L}\d]+/gu) ?? [];
function matchesItem(item: ShelfItem, query: string): boolean {
  const requested = words(query.replace(/^(?:(?:an?|one) )?(?:(?:bag|bottle|box|pack|loaf|carton) of )?/u, ""));
  const listed = new Set(words([item.label, item.brand, item.category].join(" ")));
  return requested.length > 0 && requested.every(w => listed.has(w) || (w.length > 2 && listed.has(w + "s")));
}

function reservationItem(floor: ShopFloor, itemQuery: string): ShelfItem | undefined {
  const query = norm(itemQuery);
  const items = floor.sections.flatMap((section) => section.items);
  const matches = items.filter((i) => matchesItem(i, query));
  return matches.find((i) => norm(i.label) === query)
    ?? matches.find((i) => query.includes(norm(i.brand)))
    ?? matches.find((i) => i.stock > 0) ?? matches[0];
}

// A posted reservation can already be behind the till even if the public shelf is empty.
function addHold(floor: ShopFloor, item: ShelfItem, forName: string, note?: string, assignedTo?: string) {
  item.stock = Math.max(0, item.stock - 1);
  floor.holds.push({ id: "hold-" + floor.holds.length, forName: forName.trim(), item, ...(note && { note }), ...(assignedTo && { assignedTo }) });
}

function alreadyReserved(floor: ShopFloor, item: ShelfItem, name: string, id?: string, except?: ShopHold) {
  const target = norm(name);
  return floor.holds.some(h => h !== except && h.item.id === item.id && (id && h.assignedTo ? id === h.assignedTo
    : norm(h.forName) === target || norm(h.forName).split(" ")[0] === target.split(" ")[0]));
}

export function reserveItemFor(floor: ShopFloor, itemQuery: string, forName: string, note?: string, assignedTo?: string, minute = 0) {
  const item = reservationItem(floor, itemQuery);
  if (!item || !isStockedNow(item, minute) || !forName.trim()) return { ok: false, text: "No such stocked item or missing recipient." };
  if (alreadyReserved(floor, item, forName, assignedTo)) {
    return { ok: false, text: "Already set aside " + item.label + " for " + forName.trim() + "." };
  }
  addHold(floor, item, forName, note, assignedTo);
  return { ok: true, text: "You set aside " + item.label + " for " + forName.trim() + "." };
}

export function holdsForAgent(floor: ShopFloor, agentName: string, agentId?: string): ShopHold[] {
  const name = norm(agentName);
  return floor.holds.filter((h) => !h.collected && (h.assignedTo ? agentId === h.assignedTo
    : norm(h.forName) === name || norm(h.forName) === name.split(" ")[0]));
}

export function collectHold(floor: ShopFloor, agentId: string, agentName: string, query = ""): { ok: boolean; text: string; picked?: ShelfItem } {
  const holds = holdsForAgent(floor, agentName, agentId);
  const want = norm(query.replace(/\b(?:collect|reserved|put by|set aside|my)\b/gi, "").split("(")[0]!);
  const matches = holds.filter((h) => !want || matchesItem(h.item, want));
  const hold = matches[0];
  if (!hold) return { ok: false, text: "No matching reservation for you here." };
  if (matches.some((h) => h.item !== hold.item)) return { ok: false, text: "Say which reserved item to collect." };
  hold.collected = true;
  const basket = floor.baskets.get(agentId) ?? [];
  basket.push({ sectionId: "checkout", item: hold.item, qty: 1, reserved: true, hold });
  floor.baskets.set(agentId, basket);
  return { ok: true, picked: hold.item, text: "You put reserved " + hold.item.label + " in your basket ($" + basketTotal(floor, agentId) + " total)." };
}

/** A clerk can assign an existing reservation to someone collecting it.
 * Only that shopper's own take or collect adds to their unpaid basket. */
export function releaseHoldTo(floor: ShopFloor, query: string, toAgentId: string, toName: string, atCheckout: boolean): { ok: boolean; text: string; offered?: ShelfItem } {
  const pending = floor.holds.filter((h) => !h.collected);
  const want = norm(query.replace(/\b(?:release|hand|give|reserved|put by|set aside)\b/gi, ""));
  const [item, forName] = want.split(/\s+for\s+/u);
  const matches = pending.filter(h => {
    const who = norm(h.forName);
    const named = (s: string) => s === who || s === who.split(" ")[0];
    return !want || (forName === undefined && named(want))
      || ((forName === undefined || named(forName)) && matchesItem(h.item, item ?? ""));
  });
  if (matches.length > 1) return { ok: false, text: "Say which reserved item and for whom." };
  const hold = matches[0];
  if (!hold) return { ok: false, text: "No matching reserved item behind the till." };
  if (!toAgentId || !toName.trim()) return { ok: false, text: "Name the person who can collect it." };
  if (alreadyReserved(floor, hold.item, toName, toAgentId, hold)) {
    return { ok: false, text: "Already set aside " + hold.item.label + " for " + toName.trim() + "." };
  }
  hold.forName = toName.trim();
  hold.assignedTo = toAgentId;
  if (!atCheckout) return { ok: true, text: "You reassign reserved " + hold.item.label + " to " + hold.forName + "." };
  return { ok: true, offered: hold.item, text: "You offer reserved " + hold.item.label + " to " + hold.forName + " at checkout. It is still behind the till." };
}

function restoreEntry(entry: BasketItem, qty: number) {
  if (!entry.reserved) entry.item.stock += qty;
  else if (entry.hold) entry.hold.collected = false;
}

export function abandonBasket(floor: ShopFloor, id: string) {
  for (const entry of floor.baskets.get(id) ?? []) restoreEntry(entry, entry.qty);
  return floor.baskets.delete(id);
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

/** Local 2D floor coordinates (metres) for a shop section or entrance so aisle speech attenuates naturally. */
export function shopSectionCoords(floor: ShopFloor | undefined, spot: string | undefined): readonly [number, number] | undefined {
  if (!floor) return undefined;
  return !spot || norm(spot) === "entrance" ? GROCERY_XY.entrance : resolveShopSection(floor, spot)?.xy;
}

const isStockedNow = (item: ShelfItem, minute: number): boolean =>
  item.stock > 0 && (item.availableFromMinute === undefined || minute >= item.availableFromMinute);

/** A clerk can indicate only an actual product on the shelf they face. */
export function shelfGestures(aisle: ShopSection | undefined, minute: number) {
  if (!aisle || aisle.id === "checkout") return [];
  return aisle.items.filter(item => isStockedNow(item, minute))
    .map(item => ({ item, section: aisle.id, action: "point out " + item.label }));
}

/** Apply the same basket limit to both the available choices and execution.
 * Reserved items do not consume the shopper's public-shelf allowance. */
function atLimit(floor: ShopFloor, id: string, item: ShelfItem) {
  if (!item.limit) return false;
  const basket = floor.baskets.get(id) ?? [];
  return basket.filter(e => !e.reserved && e.item.category === item.category).reduce((n, e) => n + e.qty, 0) >= item.limit;
}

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
      empty.push(item.label + " (out of stock" + (item.note ? ", " + item.note : "") + ")");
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
  const partial = exact.length ? exact : section.items.filter(item => matchesItem(item, want));
  if (!partial.length) {
    return { ok: false, text: "There is no " + query + " on the shelves here in " + section.name + "." };
  }
  const available = partial.filter((item) => isStockedNow(item, minute));
  if (!available.length) {
    const first = partial[0]!;
    return { ok: false, text: first.label + " is out of stock right now" + (first.note ? " (" + first.note + ")" : "") + "." };
  }
  if (available.length > 1) {
    return { ok: false, text: "Multiple options here: " + available.map((item) => item.label + " ($" + item.price + ")").join(" or ") + ". Say which one to take." };
  }
  const item = available[0]!;
  const basket = floor.baskets.get(agentId) ?? [];
  if (atLimit(floor, agentId, item)) {
    return { ok: false, text: "Store rationing limit: at most " + item.limit + " " + item.category + " per household." };
  }
  item.stock -= 1;
  const existing = basket.find((entry) => !entry.reserved && entry.item.id === item.id);
  if (existing) existing.qty += 1;
  else basket.push({ sectionId: section.id, item, qty: 1 });
  floor.baskets.set(agentId, basket);
  const total = basketTotal(floor, agentId);
  return { ok: true, picked: item, text: "You put " + item.label + " ($" + item.price + ") in your basket (basket total: $" + total + ")." };
}

/** Puts an unpaid item from the shopper's basket back on its shelf. */
function returnable(entry: BasketItem, section: string) {
  return section === "checkout" || entry.sectionId === section;
}

export function returnBasketItem(floor: ShopFloor, agentId: string, query: string, spot: string | undefined): {
  ok: boolean; text: string; label?: string; reserved?: boolean;
} {
  const basket = floor.baskets.get(agentId);
  if (!basket?.length) return { ok: false, text: "Your basket is empty." };
  const reserved = /^reserved\s+/i.test(query.trim());
  const want = norm(query.trim().replace(/^reserved\s+/i, "").replace(/\s*\(for [^)]+\)$/i, ""));
  if (!want) return { ok: false, text: "Name the item you want to return." };
  const matches = basket.filter(e => (!reserved || e.reserved) && matchesItem(e.item, want));
  const exact = matches.filter(e => norm(e.item.label) === want);
  const options = exact.length ? exact : matches;
  const regular = options.filter(entry => !entry.reserved);
  const choices = regular.length ? regular : options;
  if (choices.length > 1) return { ok: false, text: "Say which purchase to return: " + choices.map(e => e.item.label).join(" or ") + "." };
  const entry = choices[0];
  if (!entry) return { ok: false, text: "No " + query + " in your basket." };
  const section = spot && resolveShopSection(floor, spot)?.id;
  if (!section || !returnable(entry, section)) {
    const where = floor.sections.find(s => s.id === entry.sectionId)?.name;
    return { ok: false, text: "Return that at checkout" + (where && !entry.reserved ? " or " + where : "") + "." };
  }
  const index = basket.indexOf(entry);
  restoreEntry(entry, 1);
  entry.qty -= 1;
  if (entry.qty <= 0) basket.splice(index, 1);
  if (!basket.length) floor.baskets.delete(agentId);
  return { ok: true, label: entry.item.label, reserved: !!entry.reserved, text: "You put " + entry.item.label + (entry.reserved ? " back behind the till." : " back on the shelf.") };
}

/** Returns shop-scoped `Things:` enforcing epistemic fog-of-war: hides checkout menu until you walk to checkout,
 * and shows live stocked shelves only for the aisle you currently stand in. */
export function shopVisibleThings(floor: ShopFloor, agentId: string, spot: string | undefined, isStaff: boolean, rawThings: readonly string[], minute = 0, agentName?: string, items: readonly Item[] = [], company = false): string[] {
  const base = rawThings.filter((text) => !/^checkout till:/i.test(text));
  const atCheckout = norm(spot ?? "") === "checkout";
  if (isStaff && atCheckout) {
    const pending = floor.holds.filter((h) => !h.collected), done = floor.holds.filter((h) => h.collected);
    base.push("checkout till: set aside <item> for <name>" + (pending.length ? " or release reserved <item> to <name>" : ""));
    if (pending.length) base.push("behind till (reserved): " + pending.map((h) => h.item.label + " for " + h.forName + (h.note ? " (" + h.note + ")" : "")).join(", "));
    if (done.length) base.push("already collected today: " + done.map((h) => h.item.label + " by " + h.forName).join(", "));
    return base;
  }
  const sec = spot ? resolveShopSection(floor, spot) : undefined;
  if (!sec) return base;
  const stocked = sec.items.filter((item) => isStockedNow(item, minute)).map(item =>
    item.label + " $" + item.price + (atLimit(floor, agentId, item) ? " (basket limit reached)" : ""));
  if (stocked.length) {
    const label = isStaff ? (company ? "shelf: point out <product> · " : "shelves here: ") : "shelves here (take): ";
    base.unshift(label + stocked.join(", "));
  }
  if (!atCheckout) return base;
  const total = basketTotal(floor, agentId);
  const actions = (agentName ? holdsForAgent(floor, agentName, agentId) : []).map((h) =>
    "collect reserved " + h.item.label + (h.note ? " (" + h.note + ")" : "") + " ($" + h.item.price + ")");
  if (total > 0) {
    const methods = basketMethods(items);
    actions.push(methods.length ? methods.map(m => m + " ($" + total + ")").join(" or ") : "unpaid basket $" + total + " (no payment method in hand)");
  }
  return ["checkout till: " + (actions.join("; ") || "(basket empty, browse aisles first)"), ...base];
}


// The constrained model grammar otherwise reintroduces the machine bundle's direct sales.
export function shopTargets(floor: ShopFloor | undefined, id: string, spot: string | undefined, name: string, staff: boolean, targets: DecisionTargets, minute: number, items: readonly Item[], company = false): DecisionTargets {
  const use = targets.dependent?.["use.action"];
  if (!floor || !use) return targets;
  const { options } = use;
  const aisle = spot ? resolveShopSection(floor, spot) : undefined;
  const section = aisle?.id;
  if (staff && company) {
    const show = shelfGestures(aisle, minute);
    if (show.length) options.shelf = [...(options.shelf ?? []), ...show.map(entry => entry.action)];
  }
  if (aisle && !staff) {
    const stock = aisle.items.filter(item => isStockedNow(item, minute) && !atLimit(floor, id, item)).map(item => item.label);
    const reserved = section === "checkout" ? holdsForAgent(floor, name, id).map(h => "reserved " + h.item.label) : [];
    if (stock.length || reserved.length) {
      const nearby = targets.fields["take.item"]?.filter(item => item !== "none") ?? [];
      targets.fields["take.item"] = [...new Set([...nearby, ...stock, ...reserved])];
    }
  }
  const giveBack = floor.baskets.get(id)?.filter(e => section && returnable(e, section))
    .map(e => (e.reserved ? "reserved " : "") + e.item.label);
  if (giveBack?.length) addShelfChoices(targets, giveBack);
  const actions: string[] = [];
  if (staff && section === "checkout") {
    // The clerk fills in an item and a person. Enumerating the entire
    // warehouse would leak stock. The till checks any actual request.
    const reserve = "set aside [^<>]+ for [^<>]+";
    const release = floor.holds.some(h => !h.collected) ? "|release reserved [^<>]+ to [^<>]+" : "";
    use.patterns = { "checkout till": "^(" + reserve + release + ")$" };
  }
  else if (norm(spot ?? "") === "checkout") {
    for (const hold of holdsForAgent(floor, name, id)) actions.push("collect reserved " + hold.item.label);
    if (basketTotal(floor, id)) actions.push(...basketMethods(items));
  }
  for (const label of Object.keys(options)) if (/^checkout till$/i.test(label)) delete options[label];
  if ((staff && section === "checkout") || actions.length) options["checkout till"] = actions;
  targets.fields["use.thing"] = Object.keys(options).length ? Object.keys(options) : ["none"];
  return targets;
}
