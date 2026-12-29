import { findItem, readItemRef, removeItem, type Item } from "@noopolis/model";
import { collectHold, holdsForAgent, pickShelfItem, resolveShopSection, returnBasketItem } from "./society-shop-browse.ts";
import type { World } from "./society-world.ts";

interface HandoffOptions {
  world: World;
  acted(agent: string, text: string): void;
  wake(agent: string, why: string): void;
  handed?: (from: string, to: string, item: string) => void;
}

const words = (label: string): string[] => label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
export function carriedItem(items: readonly Item[], label: string): Item | undefined {
  const exact = findItem(items, label);
  if (exact) return exact;
  const query = words(label);
  if (!query.length) return undefined;
  const matches = items.filter(item => item.kind === "goods" && query.every(word => words(item.label).includes(word)));
  return matches.length === 1 ? matches[0] : undefined;
}

export function handoffTools(options: HandoffOptions, agentId: string, str: (params: object, key: string) => string) {
  const { world } = options, who = world.who, me = () => world.of(agentId);
  type Handler = (params: Record<string, string>) => string;
  const hand: Handler = (params) => {
      const toRaw = str(params, "to");
      const place = world.placeOf(agentId);
      const shop = world.shopFloor(place);
      if (shop && /^(?:shelf|back|rack|aisle)$/i.test(toRaw)) {
        const res = returnBasketItem(shop, agentId, str(params, "item"));
        if (res.ok && res.label) {
          world.log("return-item", { agent: agentId, place: place!.id, item: res.label });
          options.acted(agentId, "puts " + res.label + " back on the shelf");
        }
        return res.text;
      }
      const ref = readItemRef(str(params, "item"));
      const held = carriedItem(me().items, ref.label);
      if (ref.count < 1 || !held || held.count < ref.count) return "You do not hold " + str(params, "item") + ".";
      if (place && (!toRaw || /^(?:here|door|doormat|mat|floor|table|counter|landing|outside)$/i.test(toRaw))) {
        const item = { ...held, count: ref.count };
        me().items = removeItem(me().items, held.label, ref.count).items;
        const dropSpot = place.kind === "home" && /^(?:door|doormat|mat|landing|outside)$/i.test(toRaw) ? "doorway" : me().spot;
        world.left = [...world.left, { place: place.id, spot: dropSpot, item }];
        const shown = held.kind === "money" ? held.label + " " + ref.count : held.label;
        world.log("leave-item", { agent: agentId, place: place.id, ...(dropSpot && { spot: dropSpot }), item: shown });
        options.acted(agentId, "leaves " + shown + (dropSpot === "doorway" ? " at the doorway of " : " at ") + place.name);
        for (const other of world.state.keys()) if (other !== agentId && world.placeOf(other) === place) options.wake(other, "offered " + shown);
        return dropSpot === "doorway" ? "You leave " + shown + " at the doorway." : "You leave " + shown + " here.";
      }
      const near = [...world.state.keys()].filter((other) => other !== agentId && world.nextTo(agentId, other));
      if (!near.length) return "Nobody is close enough to hand that to.";
      const to = who(toRaw);
      if (!to || !near.includes(to)) return (to ? world.nameOf(to) : "Nobody called " + toRaw) + " is not close enough to hand that to. Next to you: " + near.map(world.nameOf).join(", ") + ".";
      const item = { ...held, count: ref.count };
      world.offers = [...world.offers.filter((offer) => !(offer.from === agentId && offer.to === to && offer.item.label === held.label)),
        { from: agentId, to, item, minute: world.minute(), place: place?.id ?? "", spot: me().spot }];
      const shown = held.kind === "money" ? held.label + " " + ref.count : held.label;
      world.log("hand", { agent: agentId, to, item: shown });
      options.acted(agentId, "holds out " + shown + " to " + world.nameOf(to));
      options.wake(to, "offered " + shown);
      options.handed?.(agentId, to, held.label);
      return "You hold out " + shown + " to " + world.nameOf(to) + ".";
    };

  const take: Handler = (params) => {
      const want = readItemRef(str(params, "item")).label;
      const offers = world.offers.filter(entry => entry.to === agentId && world.nextTo(entry.from, agentId));
      const offered = carriedItem(offers.map(entry => entry.item), want);
      const offer = offers.find(entry => entry.item === offered);
      if (offer) {
        const giver = world.of(offer.from);
        if ((findItem(giver.items, offer.item.label)?.count ?? 0) < offer.item.count) return world.nameOf(offer.from) + " no longer holds it.";
        giver.items = removeItem(giver.items, offer.item.label, offer.item.count).items;
        world.addItem(agentId, offer.item);
        world.offers = world.offers.filter((entry) => entry !== offer);
        const shown = offer.item.kind === "money" ? offer.item.label + " " + offer.item.count : offer.item.label;
        world.log("take", { agent: agentId, from: offer.from, item: shown });
        options.acted(agentId, "takes " + shown + " from " + world.nameOf(offer.from));
        return "You take " + shown + " from " + world.nameOf(offer.from) + ".";
      }
      const place = world.placeOf(agentId);
      const shop = world.shopFloor(place);
      if (place && shop) {
        const sec = me().spot ? resolveShopSection(shop, me().spot!) : undefined;
        if (!sec) return "Walk to a section first (produce, dairy cold case, aisle 1, aisle 2, bakery) to take items off a shelf.";
        const query = str(params, "item");
        const hold = sec.id === "checkout" && holdsForAgent(shop, world.nameOf(agentId)).length
          ? collectHold(shop, agentId, world.nameOf(agentId), query) : undefined;
        const picked = hold?.ok ? hold : pickShelfItem(shop, agentId, sec, query, world.minute());
        if (picked.ok && picked.picked) {
          world.log("pick", { agent: agentId, place: place.id, section: sec.name, ...(hold?.ok && { reserved: true }), item: picked.picked.label, price: picked.picked.price });
          options.acted(agentId, "picks " + picked.picked.label + " in " + sec.name);
          options.wake(agentId, "browsing");
        }
        return picked.text;
      }
      const lying = world.left.find((entry) => entry.place === place?.id && (entry.spot ?? "") === (me().spot ?? "") && carriedItem([entry.item], want));
      if (!lying) return "Nothing like that is held out to you or left where you stand.";
      world.left = world.left.filter((entry) => entry !== lying);
      world.addItem(agentId, lying.item);
      world.log("take", { agent: agentId, item: lying.item.label, place: lying.place, spot: lying.spot });
      options.acted(agentId, "takes the " + lying.item.label + (lying.spot ? " from the " + lying.spot : ""));
      return "You take the " + lying.item.label + ".";
    };

  return { hand, take };
}
