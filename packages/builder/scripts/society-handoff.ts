import { basketObservation } from "./society-room-contacts.ts";
import { freeHands } from "./society-tasks.ts";
import { canSetDown, offeredThisDecision } from "./society-choice-history.ts";
import { cannotGive, noFreeHand } from "./society-carrying.ts";
import { makeRoomInHand, offerSource } from "./society-offers.ts";
import { reservationMark } from "./society-shop-checkout.ts";
import { findItem, packageLabel, readItemRef, removeItem, type Item } from "@noopolis/model";
import { collectHold, holdsForAgent, pickShelfItem, resolveShopSection, returnBasketItem } from "./society-shop-browse.ts";
import { depositLocation, withinReach } from "./society-home-rooms.ts";
import { isPlate, MEAL_LOT } from "./society-servings.ts";
import type { World } from "./society-world.ts";

interface HandoffOptions {
  world: World;
  interruptTask?: (agent: string, reason: string) => void;
  acted(agent: string, text: string): void;
  wake(agent: string, why: string): void;
  handed?: (from: string, to: string, item: string) => void;
}

const identity = (item: Item) => item.kind === "tool" ? { itemId: item.id } : item.delivery ? { forAgent: item.delivery.agent } : {};
const words = (label: string): string[] => label.replace(/coloured/gi, "colored").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
export function carriedItem(items: readonly Item[], label: string): Item | undefined {
  const exact = findItem(items, label);
  if (exact) return exact;
  const query = words(label);
  if (!query.length) return undefined;
  const matches = items.filter(item => (item.kind === "goods" || item.kind === "tool") && query.every(word => words(packageLabel(item)).some(w => w === word || w === word + "s" || w + "s" === word)));
  const plain = matches.filter(m => !m.delivery);
  return matches.length === 1 ? matches[0] : plain.length === 1 && matches.every(m => m.label === plain[0]?.label) ? plain[0] : undefined;
}

export function handoffTools(options: HandoffOptions, agentId: string, str: (params: object, key: string) => string, pour?: () => string) {
  const { world } = options, who = world.who, me = () => world.of(agentId);
  type Handler = (params: Record<string, string>) => string;
  const hand: Handler = (params) => {
      const toRaw = str(params, "to");
      const place = world.placeOf(agentId);
      const shop = world.shopFloor(place);
      if (shop && /^(?:shelf|back|rack|aisle)$/i.test(toRaw)) {
        const res = returnBasketItem(shop, agentId, str(params, "item"), me().spot);
        if (res.ok && res.label) {
          makeRoomInHand(world, agentId, "put down");
          world.log("return-item", { agent: agentId, place: place?.id, item: res.label, reserved: res.reserved,
            ...basketObservation(world, agentId, res.label, "return") });
          options.acted(agentId, "puts " + res.label + (res.reserved ? " back behind the till" : " back on the shelf"));
        }
        return res.text;
      }
      const request = str(params, "item");
      // A printed label such as “6 eggs” is one carton.
      const ref = findItem(me().items, request) ? { label: request, count: 1 } : readItemRef(request);
      const held = carriedItem(me().items, ref.label);
      if (ref.count < 1 || !held || held.count < ref.count) {
        const available = place?.kind === "home" && world.zoneOf(agentId) === "kitchen" && world.homeProps.kettleNote(place.id, world.homeMinute())
          ? world.homeProps.drink(place.id) : undefined;
        const hint = available && [available, "cup of " + available, "cup"].includes(ref.label.toLowerCase())
          ? " It is hot in the kettle. Use kettle / pour cup first." : "";
        return "You do not hold " + str(params, "item") + "." + hint;
      }
      const home = place?.kind === "home";
      const location = depositLocation(toRaw, home, world.zoneOf(agentId), me().spot, home ? world.propContext(agentId) : undefined);
      if (place && location) {
        if (location.error) return location.error;
        const fresh = offeredThisDecision(world.record, agentId, world.currentTick() ?? 0, world.offers, me().items);
        if (!canSetDown(held, ref.count, fresh)) return "You are holding out that item. You can put it down next turn.";
        const needed = cannotGive(me(), held, ref.count);
        if (needed) return needed;
        makeRoomInHand(world, agentId, "put down", held);
        freeHands(world, agentId, options.interruptTask, held.id);
        const transferId = "transfer-" + (world.record.length + 1);
        const item = { ...held, count: ref.count };
        me().items = removeItem(me().items, packageLabel(held), ref.count).items;
        world.pruneOffers();
        const dropSpot = location.spot;
        const deposit = { place: place.id, spot: dropSpot, item, transferId };
        world.left = [...world.left, deposit];
        const shown = held.kind === "money" ? held.label + " " + ref.count : held.label;
        world.log("leave-item", { transferId, agent: agentId, place: place.id, ...(dropSpot && { spot: dropSpot }), item: shown, count: item.count, ...identity(item) });
        options.acted(agentId, "leaves " + shown + (location.at ? location.at + " at " : " at ") + place.name);
        for (const other of world.state.keys()) if (other !== agentId && !world.sleeping(other) && withinReach(deposit, world.placeOf(other)?.id, world.of(other).spot, world.zoneOf(other))) options.wake(other, "offered " + shown);
        return "You leave " + shown + (location.at ?? " here") + ".";
      }
      const near = [...world.state.keys()].filter((other) => other !== agentId && world.nextTo(agentId, other));
      if (!near.length) return "Nobody is close enough to hand that to.";
      const to = who(toRaw);
      if (!to || !near.includes(to)) return (to ? world.nameOf(to) : "Nobody called " + toRaw) + " is not close enough to hand that to. Next to you: " + near.map(world.nameOf).join(", ") + ".";
      if (world.offers.some(o => o.from === agentId && o.to === to && packageLabel(o.item) === packageLabel(held) && o.item.count === ref.count)) {
        return "You are already holding that out. It stays with you until they take it.";
      }
      const needed = cannotGive(me(), held, ref.count, true);
      if (needed) return needed;
      const withdrawn = makeRoomInHand(world, agentId, "offer", held);
      freeHands(world, agentId, options.interruptTask, held.id);
      const transferId = "transfer-" + (world.record.length + 1);
      const item = { ...held, count: ref.count };
      world.offers = [...world.offers.filter((offer) => !(offer.from === agentId && offer.to === to && packageLabel(offer.item) === packageLabel(held))),
        { transferId, from: agentId, to, item, minute: world.minute(), place: place?.id ?? "", spot: me().spot }];
      const shown = held.kind === "money" ? held.label + " " + ref.count : held.label;
      world.log("hand", { transferId, place: place?.id, spot: me().spot, agent: agentId, to, item: shown, count: item.count, ...identity(item) });
      options.acted(agentId, "holds out " + shown + " to " + world.nameOf(to));
      options.wake(to, "offered " + shown);
      return "You hold out " + shown + " to " + world.nameOf(to) + "." + withdrawn;
    };

  function fromPantry(label: string): string | undefined {
    const place = world.placeOf(agentId), shelf = world.shelf?.(agentId);
    if (!place || place.kind !== "home" || world.zoneOf(agentId) !== "kitchen" || !shelf) return;
    const parcels = shelf.available(place.id), items = parcels.map(p => p.item);
    const ref = findItem(items, label) ? { label, count: 1 } : readItemRef(label);
    // "Vegetables" means the package when there is one. A plate is asked for as such, or is all there is.
    const selected = carriedItem(items.filter(item => !isPlate(item)), ref.label) ?? carriedItem(items, ref.label);
    if (!selected) return;
    const batch = parcels.find(p => p.item === selected);
    if (!batch) return;
    const full = noFreeHand(me(), { ...selected, count: ref.count });
    if (full) return full;
    const got = shelf.withdraw(place.id, agentId, batch, ref.count);
    if (!got) return "There is no such quantity in that pantry package.";
    makeRoomInHand(world, agentId, "pickup");
    freeHands(world, agentId, options.interruptTask);
    world.addItem(agentId, got);
    const cooked = batch.taskId === MEAL_LOT, from = cooked ? "." : " from the pantry.";
    world.log("take", { ...(cooked ? { serving: true } : { pantryTask: batch.taskId }), agent: agentId, item: got.label, count: got.count, ...identity(got),
      place: place.id, spot: "kitchen" });
    const shown = (got.count > 1 ? got.count + " × " : "") + packageLabel(got);
    options.acted(agentId, "takes " + shown + from.slice(0, -1));
    return "You take " + shown + from;
  }

  const take: Handler = (params) => {
      const requested = str(params, "item");
      const pantry = /^(.+?)\s+from (?:the )?pantry$/iu.exec(requested.trim());
      if (pantry?.[1]) return fromPantry(pantry[1]) ?? "There is no such whole package within reach in the pantry.";
      const { label: want, count } = readItemRef(requested);
      // Cash offers and deposits are actual piles. Asking for a particular
      // amount must not pick the first, differently sized pile nearby.
      const exactCash = want === "cash" && /\d/.test(requested);
      const eligible = (e: { item: Item }) => !exactCash || (e.item.kind === "money" && e.item.count === count);
      const offers = world.offers.filter(entry => eligible(entry) && entry.to === agentId && world.nextTo(entry.from, agentId));
      const heldOut = offers.map(entry => entry.item);
      const offered = findItem(heldOut, requested) ?? carriedItem(heldOut, want);
      const offer = offers.find(entry => entry.item === offered);
      if (offer) {
        const giver = world.of(offer.from);
        const source = offerSource(giver.items, offer.item);
        if (!source) return world.nameOf(offer.from) + " no longer holds it.";
        const full = noFreeHand(me(), offer.item) || (cannotGive(giver, source, offer.item.count) && world.nameOf(offer.from) + " still carries things in it.");
        if (full) return full;
        makeRoomInHand(world, agentId, "pickup");
        freeHands(world, agentId, options.interruptTask);
        giver.items = giver.items.flatMap(item => item !== source ? [item] : item.count > offer.item.count
          ? [{ ...item, count: item.count - offer.item.count }] : []);
        world.addItem(agentId, offer.item);
        world.offers = world.offers.filter(entry => entry !== offer);
        world.pruneOffers();
        const shown = offer.item.kind === "money" ? offer.item.label + " " + offer.item.count : offer.item.label;
        world.log("take", { transferId: offer.transferId, place: world.placeOf(agentId)?.id, spot: me().spot, agent: agentId, from: offer.from, item: shown, count: offer.item.count, ...identity(offer.item) });
        options.handed?.(offer.from, agentId, offer.item.label);
        giver.notes.push(world.nameOf(agentId) + " took " + shown + " from you.");
        options.acted(agentId, "takes " + shown + " from " + world.nameOf(offer.from));
        return "You take " + shown + " from " + world.nameOf(offer.from) + ".";
      }
      const place = world.placeOf(agentId);
      const position = me().spot, room = world.zoneOf(agentId);
      const nearby = world.left.filter(entry => eligible(entry) && withinReach(entry, place?.id, position, room));
      // Name and amount still decide eligibility. Break ties between identical
      // items in one room by the taker's position, preserving order elsewhere.
      if (position) nearby.sort((a, b) => Number(b.spot === position) - Number(a.spot === position));
      const busy = new Set([...world.activeTasks.values()].filter(t => t.agent !== agentId && t.action === "use laptop").map(t => t.toolId));
      const idle = nearby.filter(entry => !busy.has(entry.item.id)).map(entry => entry.item);
      const loose = findItem(idle, requested) ?? carriedItem(idle, want);
      if (!loose && carriedItem(nearby.filter(entry => busy.has(entry.item.id)).map(entry => entry.item), want))
        return "Someone is using that laptop.";
      const lying = nearby.find(entry => entry.item === loose);
      const shop = world.shopFloor(place);
      if (!lying && place && shop) {
        if (world.isStaff(agentId, place)) return "You are on duty here and have no customer basket.";
        const sec = me().spot ? resolveShopSection(shop, me().spot!) : undefined;
        if (!sec) return "Walk to a section first (produce, dairy cold case, aisle 1, aisle 2, bakery) to take items off a shelf.";
        const query = str(params, "item");
        const hold = sec.id === "checkout" && holdsForAgent(shop, world.nameOf(agentId), agentId).length
          ? collectHold(shop, agentId, world.nameOf(agentId), query) : undefined;
        const picked = hold?.ok ? hold : pickShelfItem(shop, agentId, sec, query, world.minute());
        if (picked.ok && picked.picked) {
          makeRoomInHand(world, agentId, "pickup");
          world.log("pick", { agent: agentId, place: place.id, section: sec.name, ...(hold?.ok && reservationMark(world, shop, agentId)), item: picked.picked.label, price: picked.picked.price,
            ...basketObservation(world, agentId, picked.picked.label, "pick") });
          options.acted(agentId, "picks " + picked.picked.label + " in " + sec.name);
          options.wake(agentId, "browsing");
        }
        return picked.text;
      }
      if (!lying && place?.kind === "home" && world.zoneOf(agentId) === "kitchen" && pour) {
        const drink = world.homeProps.drink(place.id);
        if (drink && world.homeProps.kettleNote(place.id, world.homeMinute())
            && [drink, "cup of " + drink, "cup"].includes(want.toLowerCase().replace(/^the /, ""))) return pour();
      }
      if (!lying) return fromPantry(requested) ?? "Nothing like that is held out to you or left where you stand.";
      if (lying.pile && count > lying.item.count) return "There are only " + lying.item.count + ".";
      const rest = lying.pile ? lying.item.count - count : 0, got = rest ? { ...lying.item, id: world.newId(lying.item.label), count } : lying.item;
      const full = noFreeHand(me(), got);
      if (full) return full;
      makeRoomInHand(world, agentId, "pickup");
      freeHands(world, agentId, options.interruptTask);
      world.left = world.left.flatMap(entry => entry !== lying ? [entry] : rest ? [{ ...entry, item: { ...entry.item, count: rest } }] : []);
      world.addItem(agentId, got);
      const shown = got.kind === "money" ? got.label + " " + got.count : got.label;
      world.log("take", { transferId: lying.transferId, ...(lying.openingItem && { openingItem: lying.openingItem }), agent: agentId, item: shown, count: got.count, ...identity(got), place: lying.place, spot: lying.spot });
      options.acted(agentId, "takes the " + shown + (lying.spot ? " from the " + lying.spot : ""));
      return "You take the " + shown + ".";
    };

  return { hand, take };
}
