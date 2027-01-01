import { basketObservation } from "./society-room-contacts.ts";
import { sentThisDecision } from "./society-choice-history.ts";
import { reservationMark, shopName } from "./society-shop-checkout.ts";
// Using a thing (TOOLS_DESIGN.md section 2, docs/banking.md): the one generic `use` every body goes through. An LLM
// body reaches it with the use verb, a mechanical body with its errands; both run the same rules and leave the same
// entries in the world record, so a replay rebuilds every account from it (`replayAccounts`).
import {
  AMOUNT_CHOICES, balanceText, CASH, CREDIT_CARD, DEBIT_CARD, findItem, hasNeeds, matchAction, moveMoney, openAccount, nextPaymentNumber, paymentId, packageLabel, removeItem, tillOf,
  type Account, type PaymentFields, type ActionSetup, type Item, type ItemSpec, type ThingSetup,
} from "@noopolis/model";
import { hash, type AgentMindSpec } from "./society-bodies.ts";
import { noFreeHand } from "./society-carrying.ts";
import { makeRoomInHand } from "./society-offers.ts";
import { finishKettle, freeHands, type HomeTask } from "./society-tasks.ts";
import { matchHomeProp } from "./society-home-rooms.ts";
import { collectHold, payBasketAtTill, releaseHoldTo, reserveItemFor, resolveShopSection, shelfGestures } from "./society-shop-browse.ts";
import type { World, WorldPlace } from "./society-world.ts";

/** Lines for the run log: "withdraws 20 at the cash machine". */
export type Acted = (agent: string, text: string) => void;
export interface UseHooks {
  sessionLength?: import("./personal-pace.ts").SessionLength;
  interruptTask?: (agent: string, reason: string) => void;
  onHomeAction?: (task: Omit<HomeTask, "startedSec">) => void;
  checkHomeAction?: (agent: string, place: string, prop: string, action: string) => string | undefined;
  reservePantry?: (agent: string, place: string, action: string, taskId: string) => string | { ingredient: string } | undefined;
  inspectPantry?: (agent: string, place: string) => string;
  onSleep?: ((agentId: string, nap: boolean) => string) | undefined;
  onCaffeine?: ((agentId: string) => void) | undefined;
}

function shopCustomers(world: World, name: string): string[] {
  const want = shopName(name);
  return [...world.handles].flatMap(([id, handle]) => {
    const full = shopName(world.nameOf(id));
    return (want.startsWith("@") ? want === "@" + handle : want === full || want === full.split(" ")[0]) ? [id] : [];
  });
}

const shown = (labels: readonly { label: string }[]): string => labels.map((entry) => entry.label).join(", ");

/** Carries out `said` ("withdraw 20") on the thing `thingName` names, here or held; returns what the agent is told. */
export function useThing(world: World, agentId: string, thingName: string, said: string, acted: Acted, hooks?: UseHooks): string {
  const me = world.of(agentId);
  const held = findItem(me.items, thingName) ?? (said.toLowerCase() === "drink" && /^(mate|tea|coffee|hot water)$/i.test(thingName)
    ? findItem(me.items, "cup of " + thingName) : undefined);
  if (held?.use) {
    if (said.toLowerCase() !== held.use) return "You can " + held.use + " the " + held.label + ", nothing else.";
    const drinking = held.use === "drink";
    if (drinking && world.activeTasks.get(agentId)?.action === "drink") return "You are already taking a drink.";
    // A counted serving can come from the spare. The inventory update
    // below retires any offer that the remaining pile cannot cover.
    makeRoomInHand(world, agentId, "use", held.count > 1 ? undefined : held);
    freeHands(world, agentId, hooks?.interruptTask);
    const current = world.activeTasks.get(agentId);
    const place = world.placeOf(agentId), room = world.roomOf(agentId), zone = world.zoneOf(agentId);
    // One unit is a serving. Commit it at the first sip, including when interrupted.
    // A drink alongside a compatible task does not replace that task.
    const timed = drinking && !current && hooks?.onHomeAction && room && zone && zone !== "outside" && place?.kind === "home"
      ? { place: place.id, room, ...(room !== zone && { zone }), prop: held.label,
        durationSec: 4 + hash(agentId + "/" + held.label + "/" + world.seconds()) % 4, taskId: "task-" + (world.record.length + 1) }
      : undefined;
    me.items = removeItem(me.items, packageLabel(held), 1).items;
    world.pruneOffers();
    world.log("used", { agent: agentId, item: held.label, action: held.use, ...timed });
    if (drinking && /\b(mate|coffee|tea)\b/i.test(held.label)) hooks?.onCaffeine?.(agentId);
    if (timed) hooks?.onHomeAction?.({ ...timed, agent: agentId, action: held.use, room: timed.zone ?? timed.room });
    const from = drinking && /\bthermos\b/i.test(held.label);
    const words = timed || from ? "a drink from the " + held.label : "the " + held.label;
    acted(agentId, (timed || from ? "takes " : drinking ? "drinks " : "eats ") + words);
    return "You " + (timed || from ? "take" : held.use) + " " + words + (timed ? " (" + timed.durationSec + "s)" : "") + ".";
  }
  const carried = world.heldThings(agentId).find((thing) => thing.item === held);
  if (carried) return act(world, agentId, { id: "held/" + carried.label, label: carried.label, actions: carried.actions }, said, acted, false, carried.item);
  const place = world.placeOf(agentId);
  if (me.outside && me.spot === "outside") return "You are outside. Go back inside to use things there.";
  const shop = world.shopFloor(place);
  const thing = place && world.find(place.setup.things.map((entry) => entry.label), thingName);
  const found = place?.setup.things.find((entry) => entry.label === thing);
  if (place && shop && shopName(thingName) === "shelf" && /^point out\b/i.test(said.trim()) && world.isStaff(agentId, place)) {
    const aisle = resolveShopSection(shop, me.spot ?? "");
    const gesture = shelfGestures(aisle, world.minute()).find(g => shopName(g.action) === shopName(said));
    if (!gesture) return "That product is not on this shelf.";
    const seenBy = [...world.state.keys()].filter(other => other !== agentId && world.nextTo(agentId, other));
    if (!seenBy.length) return "Nobody is beside you at this shelf.";
    const { item, section, action } = gesture;
    world.log("used", { agent: agentId, place: place.id, thing: "shelf", section, action, item: item.label, seenBy });
    for (const other of seenBy) world.notify(other, world.nameOf(agentId) + " points out " + item.label + " on the shelf.", "shown an item");
    acted(agentId, "points out " + item.label + " on the shelf");
    return "You point out " + item.label + " on the shelf.";
  }
  if (place && shop && (/till|checkout|register/i.test(thingName) || /^checkout till$/i.test(found?.label ?? ""))) {
    if (world.isStaff(agentId, place)) {
      if (me.spot?.trim().toLowerCase() !== "checkout") return "The till and reservations are at checkout.";
      const release = /^(?:release|hand|give)\s+(?:the\s+)?(?:reserved\s+)?(.+?)\s+to\s+(.+)$/i.exec(said.trim());
      if (release) {
        const [target, another] = shopCustomers(world, release[2]!);
        if (another) return "More than one person has that name. Use their @name.";
        if (!target) return "Nobody called " + release[2] + " here.";
        if (world.isStaff(target, place)) return "Name a customer who can collect this reservation.";
        const atCheckout = world.nextTo(agentId, target);
        const result = releaseHoldTo(shop, release[1]!, target, world.nameOf(target), atCheckout);
        if (result.ok) {
          world.log("used", { agent: agentId, place: place.id, thing: "checkout till", action: said });
          if (result.offered) world.notify(target, world.nameOf(agentId) + " offers you the reserved " + result.offered.label
            + " at checkout ($" + result.offered.price + "). You can collect it here.");
          acted(agentId, (result.offered ? "offers reserved " + result.offered.label : "reassigns reserved " + release[1])
            + " to " + world.nameOf(target));
        }
        return result.text;
      }
      const match = /^set aside\s+(.+?)\s+for\s+(.+)$/i.exec(said.trim());
      if (!match) return "Use the checkout till to set aside <item> for <name> or release reserved <item> to <name>.";
      const beneficiary = match[2]!.trim();
      const [contact, another] = shopCustomers(world, beneficiary);
      if (another) return "More than one person has that name. Use their @name.";
      if (beneficiary.startsWith("@") && !contact) return "Nobody called " + beneficiary + " here.";
      if (contact && world.isStaff(contact, place)) return "Name a customer who can collect this reservation.";
      const display = contact && beneficiary.startsWith("@") ? world.nameOf(contact) : beneficiary;
      const result = reserveItemFor(shop, match[1]!, display, undefined, contact, world.minute());
      if (result.ok) {
        world.log("used", { agent: agentId, place: place.id, thing: "checkout till", action: said });
        acted(agentId, "sets aside " + match[1] + " for " + match[2]);
      }
      return result.text;
    }
    if (/pay\s+basket/i.test(said)) {
      const method = /cash/i.test(said) ? "cash" : /credit/i.test(said) ? "credit" : "debit";
      return payBasketAtTill(world, agentId, place, shop, method, acted);
    }
    if (/collect|reserved|put by|set aside/i.test(said)) {
      if (me.spot?.trim().toLowerCase() !== "checkout") return "Go to the checkout to collect your reservation.";
      const result = collectHold(shop, agentId, world.nameOf(agentId), said);
      if (result.picked) {
        makeRoomInHand(world, agentId, "pickup");
        world.log("pick", { agent: agentId, place: place.id, section: "checkout", ...reservationMark(world, shop, agentId), item: result.picked.label, price: result.picked.price,
          ...basketObservation(world, agentId, result.picked.label, "pick") });
        acted(agentId, "collects reserved " + result.picked.label + " at checkout");
      }
      return result.text;
    }
    return "Pick items from the aisles first, then pay your basket at checkout.";
  }
  if (place && found) return act(world, agentId, found, said, acted, true);
  if (place?.kind === "home") {
    const context = world.propContext(agentId);
    const prop = matchHomeProp(world.zoneOf(agentId), thingName, said, context);
    if (prop) {
      if (!prop.ok) return prop.text;
      const blocked = hooks?.checkHomeAction?.(agentId, place.id, prop.prop, prop.action);
      if (blocked) return blocked;
      if (prop.action === "pour cup") {
        const drink = world.homeProps.drink(place.id);
        const requested = /\b(mate|coffee|tea)\b/i.exec(said + " " + thingName)?.[1]?.toLowerCase();
        if (requested && drink && requested !== drink) return "The kettle has " + drink + ", not " + requested + ".";
        const full = noFreeHand(me, { id: "cup", kind: "goods", label: "cup of " + drink, use: "drink", count: 1 });
        if (full) return full;
      }
      const timed = !prop.sleep && prop.durationSec > 0 && !!hooks?.onHomeAction;
      const taskId = "task-" + (world.record.length + 1);
      const tools = prop.action === "use laptop" ? context.laptops
        : prop.prop === "pencils" ? context.drawing : prop.action === "read" ? context.books : [];
      const tool = prop.action === "cut cardboard" ? context.shears : findItem(tools, thingName) ?? tools[0];
      const supplies = prop.action === "cut cardboard" ? context.cardboard : prop.prop === "pencils" ? context.paper : [];
      const stock = findItem(supplies, thingName) ?? supplies[0];
      const equipment = { ...(tool && { toolId: tool.id }), ...(stock && { materialId: stock.id }) };
      const work = { ...equipment, agent: agentId, place: place.id, room: world.roomOf(agentId) ?? prop.room, prop: prop.prop, action: prop.action };
      // A paused plate is already served. A failed reservation must not discard paused work.
      const food = timed && !world.workProgress.served(work, world.seconds(), prop.selected)
        && hooks?.reservePantry?.(agentId, place.id, prop.action, taskId);
      if (typeof food === "string") return food;
      const session = !prop.selected && hooks?.sessionLength?.action === prop.action ? hooks.sessionLength : undefined;
      const period = timed ? world.workProgress.begin(work, world.seconds(), session?.durationSec ?? prop.durationSec, prop.selected) : undefined;
      const elapsedSec = period?.timing === "default" && session?.elapsedSec;
      world.log("used", { agent: agentId, thing: prop.prop, action: prop.action, place: place.id, room: work.room, ...(work.room !== prop.room && { zone: prop.room }),
        ...(food && { ingredient: food.ingredient }), ...(elapsedSec && { elapsedSec }), ...equipment, ...(period ? { ...period, taskId } : { instant: true }) });
      acted(agentId, elapsedSec ? "continues to " + prop.action : prop.verbText);
      if (!timed) world.homeProps.finishOpening(place.id, prop.prop, prop.action);
      if (!timed && prop.prop === "kettle") finishKettle(world, agentId, place.id, prop.action);
      // Only a bed action changes whether a bedroom occupant is resting there.
      // Reading, drawing and taking a drink are possible in either posture.
      if (prop.prop === "bed" && !prop.sleep) me.sitting = prop.action === "lie down";
      if (period) hooks?.onHomeAction?.({ ...work, room: prop.room, taskId, durationSec: period.durationSec,
        ...(period.resumedFrom && { resumedFrom: period.resumedFrom }), ...(period.portionSec && { portionSec: period.portionSec }) });
      if (!timed && prop.action === "check fridge") return ("You check the fridge. " + (hooks?.inspectPantry?.(agentId, place.id) ?? "")).trim();
      if (period) return `You ${elapsedSec ? "continue" : "start"} to ${prop.action} at the ${prop.prop} (${period.durationSec}s${period.resumedFrom ? " remaining from before" : ""}).`;
      if (prop.action === "unpack groceries" && context.marked) return "You unpack the unmarked groceries and your own, keeping the other packages separate.";
      if (prop.action === "unpack groceries" || prop.action === "unpack all groceries") return "You unpack your groceries into the kitchen.";
      if (prop.sleep) return hooks?.onSleep?.(agentId, prop.sleep === "nap") ?? "You get into bed and fall asleep.";
      if (prop.room !== "bedroom") me.sitting = prop.prop === "sofa" || prop.prop === "book";
      if (prop.prop === "book") return "You read your book.";
      if (prop.prop === "tv") return prop.action === "turn off" ? "You turn off the TV." : "You watch TV.";
      if (prop.prop === "pencils") return "You " + prop.action + " with the pencils.";
      return "You " + prop.action + " at the " + prop.prop + ".";
    }
  }
  return "There is no " + thingName + " here.";
}

function act(world: World, agentId: string, found: ThingSetup, said: string, acted: Acted, here: boolean, tool?: Item): string {
  const me = world.of(agentId);
  const place = here ? world.placeOf(agentId) : undefined;
  const cleanSaid = said.replace(/\s*\((?:cash|pays)[^)]*\)\s*$/i, "").trim();
  const match = matchAction(found.actions, said) ?? (cleanSaid !== said ? matchAction(found.actions, cleanSaid) : undefined);
  if (!match) return "The " + found.label + " can: " + found.actions.map((entry) => entry.name).join(", ") + ".";
  const { action } = match;
  if (place && action.who === "staff" && !world.isStaff(agentId, place)) return "Only staff use the " + found.label + ".";
  if (found.at && (me.spot !== found.at || me.outside)) return "Go to the " + found.at + " to use the " + found.label + ".";
  if (!hasNeeds(me.items, action.needs)) return "You need " + action.needs.map((need) => need.label + " " + need.count).join(", ") + " for that.";
  if (action.shows && !hasNeeds(me.items, action.shows)) return "Show a " + shown(action.shows) + " to use the " + found.label + ".";
  const full = action.gives && !(action.takes && place) && noFreeHand(me, world.madeItem(action.gives, "new"));
  if (full) return full;
  // A money action pays first; one that also gives (a counter's card sale) hands the item over in the same action.
  let paid: string | undefined;
  if (action.moves || action.tells) {
    const done = bank(world, agentId, found, action, match, acted, place?.id);
    if (done.ok) makeRoomInHand(world, agentId, "use", tool);
    if (!done.ok || !action.gives) return done.text;
    paid = done.text + " ";
  } else if (action.needs.length) {
    for (const need of action.needs) me.items = removeItem(me.items, need.label, need.count).items;
    world.pruneOffers();
  }
  if (action.wears || action.takesOff) {
    const done = world.dress(agentId, { wears: action.wears, takesOff: action.takesOff }, found.label);
    if (/^You (put on|take off) /.test(done)) acted(agentId, done.replace(/^You put/, "puts").replace(/^You take/, "takes").replace(/\.$/, ""));
    return done;
  }
  if (!action.gives) {
    me.sitting = action.name === "sit";
    world.log("used", { agent: agentId, thing: found.label, action: action.name });
    acted(agentId, action.name + "s" + (me.spot ? " at the " + me.spot : ""));
    return "You " + action.name + ".";
  }
  const item: Item = world.madeItem(action.gives, world.newId(action.gives.label));
  world.log("used", { agent: agentId, thing: found.label, action: action.name, gives: item.label, takes: action.takes });
  if (!paid) acted(agentId, action.name.split(" ")[0] + "s a " + item.label + " at the " + found.label);
  if (!action.takes || !place) { world.addItem(agentId, item); return (paid ?? "") + "You now hold " + item.label + "."; }
  world.making = [...world.making, { agent: agentId, place: place.id, spot: found.at ?? me.spot, item, ready: world.minute() + action.takes, action: action.name }];
  return (paid ?? "") + "You start: " + action.name + ". It will be ready on the " + (found.at ?? "spot") + " in " + action.takes + " min.";
}

type Banked = { ok: boolean; text: string };
const refused = (text: string): Banked => ({ ok: false, text });

/** A money action: reads the account, or moves money between cash, the account, the card and the other side. */
function bank(world: World, agentId: string, thing: ThingSetup, action: ActionSetup, match: { amount?: number; person?: string }, acted: Acted, placeId?: string): Banked {
  const me = world.of(agentId);
  const account = world.accounts.get(agentId);
  if (!account) return refused("You have no bank account here.");
  if (action.tells) {
    world.log("balance", { agent: agentId, thing: thing.label });
    return { ok: true, text: balanceText(account) };
  }
  const move = action.moves;
  if (!move) return refused("The " + thing.label + " does nothing with money.");
  const sum = move.sum === "amount" ? match.amount : move.sum;
  if (sum === undefined) return refused("Say how much: " + action.name.replace("{amount}", "20") + ".");
  let party: string | undefined;
  let other: Account | undefined;
  if (move.to === "person") {
    party = match.person ? world.who(match.person) : undefined;
    if (!party || party === agentId) return refused("Nobody called " + (match.person ?? "that") + " to pay in this city.");
    other = world.accounts.get(party);
    if (!other) return refused(world.nameOf(party) + " has no bank account.");
    if (move.from === "account" && action.name === "transfer {amount} to {person}"
      && sentThisDecision(world.record, agentId, world.currentTick() ?? 0).get(party)?.has(sum))
      return refused("You already sent " + sum + " to " + world.nameOf(party) + " in this decision. No second transfer was made.");
  } else if (move.to === "place") {
    if (!placeId) return refused("Pay at a place that takes cards.");
    party = tillOf(placeId);
    other = world.accounts.get(party) ?? openAccount();
  }
  const done = moveMoney({ from: move.from, to: move.to, sum, max: move.max }, { items: me.items, account }, other, world.newId("cash"));
  if (!done.ok) return refused(done.why);
  me.items = action.needs.reduce((items, need) => removeItem(items, need.label, need.count).items, done.items);
  world.pruneOffers();
  if (done.account) world.accounts.set(agentId, done.account);
  if (party && done.other) world.accounts.set(party, done.other);
  const text = action.name.replace("{amount}", String(sum)).replace("{person}", party && move.to === "person" ? world.nameOf(party) : "");
  const sold = move.to === "place" && placeId ? world.places.get(placeId) : undefined;
  const item = sold && soldItem(sold, action);
  const paid = sold && party ? settled(world, agentId, sold.id, party, move.from, item?.label) : undefined;
  world.log("bank", { agent: agentId, from: move.from, to: move.to, sum, ...(party && { party }), thing: thing.label, action: text, ...paid });
  const how = move.from === "cash" ? " in cash" : " by " + move.from + " card";
  // A sale names how it was paid and what the till holds after it, so the Feed shows the till at work.
  acted(agentId, sold && party
    ? "pays " + sum + how + (item ? " for the " + item.label : "") + " at " + sold.name + " (till " + (world.accounts.get(party)?.balance ?? sum) + ")"
    : text + " at the " + thing.label);
  if (move.to === "person" && party) world.notify(party, world.nameOf(agentId) + " sent you " + sum);
  const place = placeId && move.to === "place" ? world.placeOf(agentId) : undefined;
  for (const staff of place?.setup.staff ?? []) if (staff !== agentId) world.notify(staff, world.nameOf(agentId) + " paid " + sum + (move.from === "cash" ? " in cash" : " by card"));
  return { ok: true, text: "Done: " + text + "." + (move.to === "cash" || move.from === "cash" ? " You hold cash " + (findItem(me.items, "cash")?.count ?? 0) + "." : "") };
}

/** A sale's payment fields (`noopolis.payment.v1`): its run-wide id, the place, what it bought and both sides after it. */
function settled(world: World, buyer: string, place: string, till: string, from: string, item: string | undefined): PaymentFields {
  const account = world.accounts.get(buyer), cash = findItem(world.of(buyer).items, CASH)?.count ?? 0;
  return {
    payment: paymentId(nextPaymentNumber(world.record)), place, ...(item && { item }), sellerBalance: world.accounts.get(till)?.balance ?? 0,
    buyerBalance: from === "cash" ? cash : account?.balance ?? 0, ...(from === "credit" && { buyerOwed: account?.owed ?? 0 }),
  };
}

/** Below this much cash, a mechanical body takes cash out at a machine it stands at. */
export const LOW_CASH = 10;

/** A mechanical body's bank errand: standing where a machine pays out cash and holding little, it takes some out. Fixed
 * rules always take 20; seeded rules draw the sum from the run's seed, so a replay draws the same. */
export function bankErrand(world: World, spec: AgentMindSpec, beat: number, seed: string, acted: Acted): string | undefined {
  const place = world.placeOf(spec.id);
  if (!place || !world.accounts.has(spec.id) || (findItem(world.of(spec.id).items, "cash")?.count ?? 0) >= LOW_CASH) return undefined;
  for (const thing of place.setup.things) {
    const action = thing.actions.find((entry) => entry.moves?.to === "cash" && entry.who === "anyone" && !entry.needs.length);
    if (!action?.moves) continue;
    const sum = spec.rules === "deterministic" ? 20 : AMOUNT_CHOICES[hash(seed + "/" + spec.id + "/bank/" + beat) % AMOUNT_CHOICES.length] ?? 20;
    const said = action.name.replace("{amount}", String(sum));
    const before = world.record.length;
    const told = useThing(world, spec.id, thing.label, said, acted);
    return world.record.length > before && world.record.at(-1)?.kind === "bank" ? told : undefined;
  }
  return undefined;
}

/** The item a card sale pays for: the one it hands over, else, at a counter whose staff make the order, the made item its
 * name names ("pay for espresso by debit card" pays for what "make espresso" gives). */
function soldItem(place: WorldPlace, action: ActionSetup): ItemSpec | undefined {
  if (action.gives) return action.gives;
  const made = place.setup.things.flatMap((thing) => thing.actions.flatMap((entry) => (entry.who === "staff" && entry.gives && action.name.includes(entry.gives.label) ? [entry.gives] : [])));
  return made.sort((a, b) => b.label.length - a.label.length)[0];
}

/** Whether the agent already paid by card here since it last arrived: a body on rules buys once a visit. */
function paidThisVisit(world: World, agentId: string): boolean {
  for (let i = world.record.length - 1; i >= 0; i -= 1) {
    const entry = world.record[i];
    if (entry?.["agent"] !== agentId) continue;
    if (entry.kind === "arrive") return false;
    if (entry.kind === "bank" && entry["to"] === "place") return true;
  }
  return false;
}

/** A mechanical body's shop errand while Banking is installed: standing where a counter sells, it buys an item it does
 * not hold yet with a card it holds or the cash it carries, as the counter's payment allows, once a visit and never where
 * it works, through the same `useThing` as a model body. Fixed rules take the first such sale (the menu's order, card
 * before cash, debit before credit) that goes through; seeded rules draw one from the
 * run's seed. At a counter whose staff make the order, it steps up to the counter to pay; when no model body among the
 * staff is there to make it, the counter serves it at once, so a café of bodies on rules still sells its coffee: staff built
 * into the counter (stationary) make it there and staff who walk the room bring it over. */
export function shopErrand(world: World, spec: AgentMindSpec, beat: number, seed: string, acted: Acted): string | undefined {
  const place = world.placeOf(spec.id);
  if (!place || !world.accounts.has(spec.id) || world.isStaff(spec.id, place) || paidThisVisit(world, spec.id)) return undefined;
  const items = world.of(spec.id).items;
  const card = { debit: DEBIT_CARD, credit: CREDIT_CARD } as const;
  const thinking = place.setup.staff.some((id) => world.bodyOf(id) === "llm" && world.placeOf(id)?.id === place.id);
  const sales = place.setup.things.flatMap((thing) => thing.actions.flatMap((action) => {
    const from = action.moves?.from;
    const item = soldItem(place, action);
    const served = !action.gives && !thinking;
    const sum = action.moves?.sum;
    const pays = from === "cash" ? typeof sum === "number" && (findItem(items, CASH)?.count ?? 0) >= sum : (from === "debit" || from === "credit") && !!findItem(items, card[from]);
    const fits = action.who === "anyone" && item && (action.gives || served) && !findItem(items, item.label) && pays;
    return fits ? [{ thing: thing.label, at: thing.at, said: action.name, item, served }] : [];
  }));
  const drawn = sales[hash(seed + "/" + spec.id + "/shop/" + beat) % Math.max(1, sales.length)];
  const tries = spec.rules === "deterministic" ? sales : drawn ? [drawn] : [];
  const me = world.of(spec.id);
  for (const sale of tries) {
    const before = world.record.length, spot = me.spot;
    if (sale.at) { me.spot = sale.at; me.outside = false; }
    const told = useThing(world, spec.id, sale.thing, sale.said, acted);
    if (!world.record.slice(before).some((entry) => entry.kind === "bank")) { me.spot = spot; continue; }
    if (!sale.served) return told;
    const item = world.madeItem(sale.item, world.newId(sale.item.label)), at = sale.at ?? sale.thing;
    // The staff here make and bring it: one built into the counter makes it there, one who walks the room brings it.
    const crew = place.setup.staff.filter((id) => world.placeOf(id)?.id === place.id);
    const maker = crew.find((id) => world.fixed(id)), runner = crew.find((id) => !world.fixed(id));
    world.addItem(spec.id, item);
    world.log("served", { agent: spec.id, place: place.id, thing: sale.thing, item: item.label, ...(maker && { madeBy: maker }), ...(runner && { servedBy: runner }) });
    if (maker) acted(maker, "makes the " + item.label + " for " + world.nameOf(spec.id) + " at the " + at);
    if (runner) acted(runner, "brings " + world.nameOf(spec.id) + " the " + item.label);
    acted(spec.id, runner ? "is brought the " + item.label + " by " + world.nameOf(runner) : "is handed the " + item.label + " at the " + at);
    return told + " You now hold " + item.label + ".";
  }
  return undefined;
}
