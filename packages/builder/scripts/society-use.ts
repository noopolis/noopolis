import { leaveDish } from "./society-dishes.ts";
import { shoppingActs } from "./society-shopping.ts";
import { tendPan } from "./society-pan.ts";
import { workEquipment } from "./society-work-equipment.ts";
import { reachCup, cupRecord, isHotDrink } from "./society-cup.ts";
import { basketObservation } from "./society-room-contacts.ts";
import { reservationMark, shopName } from "./society-shop-checkout.ts";
// Using a thing (TOOLS_DESIGN.md section 2, docs/banking.md): the one generic `use` every body goes through. An LLM
// body reaches it with the use verb, a mechanical body with its errands; both run the same rules and leave the same
// entries in the world record, so a replay rebuilds every account from it (`replayAccounts`).
import {
  AMOUNT_CHOICES, CASH, CREDIT_CARD, DEBIT_CARD, findItem, hasNeeds, matchAction, packageLabel, removeItem,
  type Item, type ThingSetup,
} from "@noopolis/model";
import { hash, type AgentMindSpec } from "./society-bodies.ts";
import { bank, soldItem } from "./society-use-money.ts";
import { gesture } from "./society-gesture.ts";
import { noFreeHand } from "./society-carrying.ts";
import { staffUse } from "./society-staff-access.ts";
import { portableMeal } from "./society-packed.ts";
import { isPlate, seatRefusal } from "./society-servings.ts";
import { startOpenWork, startOutdoor } from "./society-open-work.ts";
import { startJob } from "./society-work-stock.ts";
import { makeRoomInHand } from "./society-offers.ts";
import { finishKettle, freeHands, type HomeTask } from "./society-tasks.ts";
import { matchHomeProp } from "./society-home-rooms.ts";
import { collectHold, payBasketAtTill, releaseHoldTo, reserveItemFor, resolveShopSection, shelfGestures } from "./society-shop-browse.ts";
import type { World } from "./society-world.ts";
import type { Acted } from "./society-world-types.ts";

export type { Acted } from "./society-world-types.ts";
export interface UseHooks {
  sessionLength?: import("./personal-types.ts").SessionLength;
  interruptTask?: (agent: string, reason: string) => void;
  onHomeAction?: (task: Omit<HomeTask, "startedSec">) => void;
  checkHomeAction?: (agent: string, place: string, prop: string, action: string) => string | undefined;
  reservePantry?: (agent: string, place: string, action: string, taskId: string, portions?: number) => string | { ingredient: string } | undefined;
  inspectPantry?: (agent: string, place: string) => string;
  onSleep?: ((agentId: string, nap: boolean) => string) | undefined;
  onCaffeine?: ((agentId: string) => void) | undefined;
}

/** A usual meal, before the person's own pace. */
const MEAL_SEC = 600;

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
  const inBack=staffUse(world,agentId,thingName,said,acted,hooks?.onHomeAction);
  if (inBack) return inBack;
  const signal = gesture(world, agentId, thingName, said, acted);
  if (signal) return signal;
  const cup = me.openCup;
  if (cup && said === "drink" && thingName === cup.label) {
    const current = world.activeTasks.get(agentId);
    if (!reachCup(cup,world.placeOf(agentId)?.id,world.zoneOf(agentId),current) || cup.at >= world.seconds())
      return "You cannot reach that cup right now.";
    cup.left--;
    cup.at = world.seconds();
    world.log("used",{agent:agentId,item:cup.label,action:"drink",place:cup.place,room:cup.zone,...cupRecord(cup,current?.taskId)});
    if (!cup.left) { delete me.openCup; leaveDish(world, agentId, "cup", cup.zone); }
    const words = (cup.left ? "another sip from the " : "the last sip from the ") + cup.label;
    acted(agentId,"takes "+words);
    return "You take "+words+".";
  }
  const held = findItem(me.items, thingName) ?? (said.toLowerCase() === "drink" && /^(mate|tea|coffee|hot water)$/i.test(thingName)
    ? findItem(me.items, "cup of " + thingName) : undefined);
  if (held?.use) {
    if (said.toLowerCase() !== held.use) return "You can " + held.use + " the " + held.label + ", nothing else.";
    const meal = (isPlate(held) || (world.changes.rules>=12 && portableMeal(held,world.changes.burn))) && hooks?.onHomeAction ? eatPlate(world, agentId, held, acted, hooks.onHomeAction) : undefined;
    if (meal) return meal;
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
    const total = hooks?.sessionLength?.action==="drink" ? hooks.sessionLength.sips : undefined;
    const opened = drinking && total && total>1 && place && zone && !cup && isHotDrink(held.label)
      ? {id:held.id+"/"+world.seconds(),label:held.label,place:place.id,zone,total,left:total-1,at:world.seconds()} : undefined;
    if (opened) me.openCup=opened;
    else if (drinking && /^cup of /.test(held.label)) leaveDish(world, agentId, "cup");
    world.log("used", { agent: agentId, item: held.label, action: held.use, ...timed, ...(opened && cupRecord(opened,current?.taskId)) });
    if (drinking && /\b(mate|coffee|tea)\b/i.test(held.label)) hooks?.onCaffeine?.(agentId);
    if (timed) hooks?.onHomeAction?.({ ...timed, agent: agentId, action: held.use, room: timed.zone ?? timed.room });
    const from = drinking && /\bthermos\b/i.test(held.label);
    const words = timed || from ? "a drink from the " + held.label : "the " + held.label;
    // The page tells what kind of act it was by these words (agent-lines.ts).
    acted(agentId, (drinking ? from ? "drinks from" : "drinks" : "eats") + " the " + held.label);
    return "You " + (timed || from ? "take" : held.use) + " " + words + (timed ? " (" + timed.durationSec + "s)" : "") + ".";
  }
  const carried = world.heldThings(agentId).find((thing) => thing.item === held);
  if (carried) return act(world, agentId, { id: "held/" + carried.label, label: carried.label, actions: carried.actions }, said, acted, false, carried.item);
  const place = world.placeOf(agentId);
  const outdoor = startOutdoor(world, agentId, thingName, said, acted, hooks);
  if (outdoor) return outdoor;
  if (me.outside && me.spot === "outside") return "You are outside. Go back inside to use things there.";
  const shop = world.shopFloor(place);
  const thing = place && world.find(place.setup.things.map((entry) => entry.label), thingName);
  const found = place?.setup.things.find((entry) => entry.label === thing);
  const open = startOpenWork(world, agentId, thingName, said, acted, hooks);
  if (open) return open;
  if (shop && place && world.changes.shopping && (thingName==="shelf" || thingName==="basket")) {
    const step=shoppingActs(world,agentId).find(o=>o.thing===thingName && o.action===said);
    if (step) {
      if (!hooks?.onHomeAction || world.activeTasks.has(agentId)) return "Finish the current activity first.";
      const durationSec=Math.round(step.seconds/world.walkMps(agentId));
      const task={agent:agentId,place:place.id,action:said,durationSec,taskId:"task-"+(world.record.length+1)};
      world.log("used",{...task,thing:thingName,spot:me.spot});
      hooks.onHomeAction({...task,room:"",prop:thingName});
      acted(agentId,said);
      return "You start to "+said+" ("+durationSec+"s).";
    }
  }
  const job = startJob(world, agentId, thingName, said, acted, hooks);
  if (job) return job;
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
  // A book needs no furniture: at work, in a park or on the bus it is read from the hand.
  const books = place && place.kind !== "home" && /^read\b/i.test(said.trim()) ? world.propContext(agentId).books : [];
  const ownBook = books.length > 0 && (/^(?:the )?book$/i.test(thingName.trim()) || !!findItem(books, thingName));
  if (place && (place.kind === "home" || ownBook)) {
    const context = world.propContext(agentId);
    const prop = matchHomeProp(ownBook ? "living room" : world.zoneOf(agentId), thingName, said, context);
    if (prop) {
      if (!prop.ok) return prop.text;
      const blocked = hooks?.checkHomeAction?.(agentId, place.id, prop.prop, prop.action) ?? seatRefusal(world, agentId, prop.prop, prop.action);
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
      const equipment = workEquipment(context,prop,thingName);
      const work = { ...equipment, agent: agentId, place: place.id, room: world.roomOf(agentId) ?? (place.kind === "home" ? prop.room : ""), prop: prop.prop, action: prop.action };
      // A paused plate is already served. A failed reservation must not discard paused work.
      if (!timed && (prop.action==="tend pan" || prop.action==="wipe stove")) return "This needs time at the stove.";
      const tending=prop.action==="tend pan" ? tendPan(world,place.id,agentId) : undefined;
      if (prop.action==="tend pan" && !tending) return "There is no pan left to tend.";
      const food = timed && !tending && !world.workProgress.served(work, world.seconds(), prop.selected)
        && hooks?.reservePantry?.(agentId, place.id, prop.action, taskId, prop.portions);
      if (typeof food === "string") return food;
      if (prop.action==="pack lunch" && !food) return "There is no food to pack.";
      const session = !prop.selected && hooks?.sessionLength?.action === prop.action ? hooks.sessionLength : undefined;
      const period = tending ? {...tending,portionSec:undefined} : timed ? world.workProgress.begin(work, world.seconds(), session?.durationSec ?? prop.durationSec, prop.selected) : undefined;
      const elapsedSec = period?.timing === "default" && session?.elapsedSec;
      world.log("used", { agent: agentId, thing: prop.prop, action: prop.action, place: place.id, room: work.room, ...(work.room && work.room !== prop.room && { zone: prop.room }),
        ...(food && { ingredient: food.ingredient }), ...(prop.portions && { portions: prop.portions }), ...(elapsedSec && { elapsedSec }), ...equipment, ...(period ? { ...period, taskId } : { instant: true }) });
      const activity = prop.action==="use laptop" ? "work on the laptop" : prop.prop==="cello case" && /^(play|practice|tune)$/.test(prop.action) ? prop.action+" the cello" : undefined;
      const describe = () => acted(agentId, elapsedSec ? "continues to " + (activity ?? prop.action) : prop.verbText);
      if (!period || world.changes.rules<11) describe();
      if (!timed) world.homeProps.finishOpening(place.id, prop.prop, prop.action);
      if (!timed && prop.prop === "kettle") finishKettle(world, agentId, place.id, prop.action);
      // Only a bed action changes whether a bedroom occupant is resting there.
      // Reading, drawing and taking a drink are possible in either posture.
      if (prop.prop === "bed" && !prop.sleep) me.sitting = prop.action === "lie down";
      if (period) hooks?.onHomeAction?.({ ...work, room: work.room && prop.room, taskId, durationSec: period.durationSec, ...(elapsedSec && { elapsedSec }),
        ...(tending && {pantryTaskId:tending.pantryTaskId}), ...(period.resumedFrom && { resumedFrom: period.resumedFrom }), ...(period.portionSec && { portionSec: period.portionSec }) });
      if (period && world.changes.rules>=11) describe();
      if (!timed && prop.action === "check fridge") return ("You check the fridge. " + (hooks?.inspectPantry?.(agentId, place.id) ?? "")).trim();
      if (period && session && activity) return `You ${elapsedSec ? "continue" : "start"} to ${activity} (${period.durationSec}s).`;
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

/** A plate takes as long to eat as a meal at the table, in the room where the person is. It leaves the hand when it is
 * empty. After an interruption the rest stays on it. */
function eatPlate(world: World, agentId: string, plate: Item, acted: Acted, start: NonNullable<UseHooks["onHomeAction"]>): string | undefined {
  const place = world.placeOf(agentId), room = world.roomOf(agentId) ?? "", zone = world.zoneOf(agentId) ?? "";
  const bag = world.changes.rules>=12 && portableMeal(plate,world.changes.burn);
  if (!place || (!bag && (place.kind !== "home" || !room || !zone || zone === "outside"))) return undefined;
  const current = world.activeTasks.get(agentId);
  if (current?.toolId === plate.id) return "You are already eating that.";
  const work = { agent: agentId, place: place.id, room, prop: plate.label, action: "eat", toolId: plate.id };
  const period = world.workProgress.begin(work, world.seconds(), MEAL_SEC, false), taskId = "task-" + (world.record.length + 1);
  world.log("used", { ...work, thing: plate.label, item: plate.label, ...(zone !== room && { zone }), ...period, taskId });
  acted(agentId, "eats the " + plate.label);
  start({ ...work, room: zone, taskId, durationSec: period.durationSec, ...(period.resumedFrom && { resumedFrom: period.resumedFrom }), ...(period.portionSec && { portionSec: period.portionSec }) });
  return "You start to eat the " + plate.label + " (" + period.durationSec + "s" + (period.resumedFrom ? " remaining from before" : "") + ").";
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
