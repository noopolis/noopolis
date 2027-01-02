import { STAFF_ROOM,staffRooms } from "./society-staff-room.ts"; import { taskChanges,type TaskRecording } from "./society-task-changes.ts";
import { reachCup } from "./society-cup.ts";
import { dishLine, dishesSeen } from "./society-dishes.ts"; import { kitchenState } from "./society-kitchen-state.ts";
import { homePace, advanceAisles, aislePosition, type IndoorWalk } from "./society-indoor-walk.ts";
import { handsFull } from "./society-carrying.ts";
import { supportedOffers } from "./society-offers.ts";
import { chooseWait, settleWait } from "./society-wait-clock.ts";
import { openingDeliveries } from "./society-shop-checkout.ts";
import { bathroomAccess } from "./society-bathroom.ts";
// World layer of a mind run: places' bundles, spots, held items, and hearing (all recorded for replay).
import {
  addItem, bankingPackage, bodyHearing, crowdQuiet, defaultBundles, heldEntry, homeRoomForArea, openPlanHome, heldItemBundles, madeItem, openAccount, placeSetup, spotDistance,
  thingEntry, tillOf, type Account, type AttachedBundle, type DressRules, type Earshot, type Item, type PlaceSetup, type Volume, type WakeInput, type WakePerson,
} from "@noopolis/model";
import { clothingWake, dressAgent, type Dress } from "./society-clothing.ts";
import type { DecisionTargets } from "./chat-decision.ts";
import { type AgentMindSpec, type MindPlace, type WorldView } from "./society-bodies.ts";
import { visibleWork, type HomeTask } from "./society-task-state.ts";
import { digest, directedDeliveries, placedVoice, speechDelivery, visibleAddress, type Delivery, type HeardDetail } from "./society-speech-delivery.ts";
import { worldLog } from "./society-world-log.ts";
import { callsByName } from "./society-spoken-address.ts";
import { speechTiming } from "./society-wake-policy.ts";
import { clockSec, walkingParty } from "./society-walking-party.ts";
import { passingPeople, resolvePassingMap, settleEncounters, speakPassing } from "./society-encounters.ts";
import { createHomePropMemory, homeRoomExits, homeRoomOf, homeRoomPropTargets, homeRoomThings, looseItemLocation, homeSignVisible, groceryContext, isGroceryItem, sleepArousalStrength, walkingSecondsLeft, withinReach } from "./society-home-rooms.ts";
import { abandonBasket, shopTargets, basketHoldingText, isBrowseableShop, shopSectionCoords, shopSectionNames, shopVisibleThings, type ShopFloor } from "./society-shop-browse.ts";
import { aboard, leavableStop, lineNameOf, NO_TRANSIT, rememberStop, stopNameOf, vehicleId, visitStop, type PlaceLine, type Riding } from "./society-transit.ts";
import { loadMarket, shopLookup, type MarketStock } from "./society-market-morning.ts"; import { portableTools } from "./society-portable.ts"; import { openingStock, type PortableMove } from "./society-portable-morning.ts";
import { createWorkProgress, mealSeconds } from "./society-work-progress.ts";
import { cityRulebook } from "./society-city-rules.ts";
import { outdoorChoices } from "./society-outdoor.ts";
import { shoppingActs } from "./society-shopping.ts";
import { jobs, jobTargets, type WorkView } from "./society-jobs.ts";
import { movedThisDecision, offeredThisDecision, sentThisDecision } from "./society-choice-history.ts";
import { atNames, decisionTargetsOf, entranceItems, postSpot } from "./society-world-targets.ts";
export interface WorldPlace extends MindPlace { setup: PlaceSetup; label: string }
export const worldPlace = (place: MindPlace & { bundles?: AttachedBundle[]; members?: string[]; label?: string }, packages: readonly string[] = []): WorldPlace => ({
  ...place, label: place.label ?? (place.kind === "park" ? "park" : place.kind),
  setup: placeSetup(place.bundles?.length ? place.bundles : defaultBundles(place.kind === "park"), { members: place.members ?? [], packages }),
});
export type { AgentState, HeardLine, HeldThing, Left, Making, Offer, SaidLine, WorldEntry } from "./society-world-types.ts";
import type { AgentState, HeardLine, HeldThing, Left, Making, Offer, WorldEntry } from "./society-world-types.ts";
export { atNames };
export type { HeardDetail } from "./society-speech-delivery.ts";
export interface WorldOptions extends TaskRecording { market?:MarketStock; morningMoves?: readonly PortableMove[];
  shelf?: (id: string) => import("./society-pantry.ts").PantryShelf | undefined;
  seed: string; agents: readonly AgentMindSpec[]; places: readonly WorldPlace[]; view: WorldView;
  wake: (agentId: string, why: string) => void;
  packages?: readonly string[]; clothing?: DressRules | undefined;
  onHeard?: (heard: HeardDetail) => void;
  onSpot?: (agent: string, place: string, room: string) => void;
  isAsleep?: (id: string) => boolean | undefined;
  onArouse?: (agentId: string, stimulus: string, strength: number) => boolean;
}
const norm = (text: string): string => text.trim().toLowerCase().replace(/^@/, "").replace(/^the\s+/, "").replace(/\s+/g, " ");
export function createWorld(options: WorldOptions) {
  const { view, seed } = options;
  const specs = new Map(options.agents.map((agent) => [agent.id, agent]));
  const places = new Map(options.places.map((place) => [place.id, place]));
  const handles = atNames(options.agents);
  const state = new Map<string, AgentState>(options.agents.map((agent) => [agent.id, { outside: false, sitting: false, items: [...agent.items ?? []], own: new Set(agent.items?.map(i => i.id)), clothes: { ...agent.clothes }, heard: [], said: [], notes: [], seenSigns: new Set() }]));
  const record: WorldEntry[] = [];
  let clockAt: number | undefined, sessions = 0;
  const packages = options.packages ?? [];
  const banking = packages.includes(bankingPackage.id);
  const accounts = new Map<string, Account>([
    ...options.agents.flatMap((agent) => (agent.bank && banking ? [[agent.id, openAccount(agent.bank)] as const] : [])),
    ...options.places.flatMap((place) => (place.setup.till !== undefined && banking ? [[tillOf(place.id), openAccount({ balance: place.setup.till, creditLimit: 0 })] as const] : [])),
  ]);
  const prior=options.market && loadMarket(options.market,state,accounts);
  const opening = new Map([...accounts].map(([id, account]) => [id, { ...account }]));
  let offers: Offer[] = [];
  const pruneOffers = () => { if (offers.length) offers = supportedOffers(offers, state); };
  let left: Left[] = prior?.left ?? entranceItems(options.places);
  const inventory = openingStock(left, state, options.morningMoves,!!prior), parcels = openingDeliveries(state);
  let making: Making[] = prior?.making ?? [];
  const voices: { speaker: string; place: string; at: Earshot; started: number }[] = [], cursors = new Map<string, number>();
  const roomWalks = new Map<string, IndoorWalk>(), seconds = () => clockSec(view);
  const activeTasks = new Map<string, HomeTask>(), workInSight = (id: string) => visibleWork(activeTasks, id, placeOf(id)?.id, roomOf(id), nameOf, clockSec(view));
  const kitchen=kitchenState();
  const homeProps = createHomePropMemory(), homeMinute = () => (view.day ?? 0) * 1440 + view.minute;
  const propContext = (id: string) => {
    const place = placeOf(id);
    const busy = (piece: string) => [...activeTasks.values()].some(t => t.agent !== id && (t.materialId === piece || t.toolId === piece));
    const context = place?.kind === "home" ? [...place.setup.spots.map((s) => s.name), ...place.setup.placedItems?.map(s => s.at) ?? [], ...place.setup.signs.map((s) => s.text)].join(" ") : undefined;
    return { ...portableTools(of(id), left, place?.id, zoneOf(id), busy), ...homeProps.openings(place?.id, id, activeTasks.values()), active: activeTasks.get(id), onBed: zoneOf(id) === "bedroom" && of(id).sitting, occupied: workInSight(id).exclusive, ...groceryContext(of(id).items, id),
      pan:place && zoneOf(id)==="kitchen" && kitchen.pans.has(place.id) ? {mess:kitchen.pans.get(place.id)!.mess} : undefined,
      care:changes.rules>=13, daily:changes.rules>=12, heating:place && zoneOf(id)==="kitchen" && kitchen.heating.has(place.id), kettleNote: homeProps.kettleNote(place?.id ?? "", homeMinute()), context, applause: !!view.applause };
  };
  const shopFloors = new Map<string, ShopFloor>();
  const encounterAt = new Map<string, number>();
  let lineCount = 0, itemCount = options.market?.itemCount ?? 0;
  const shopFloorOf = shopLookup(shopFloors,()=>changes.reserves,options.market);
  const { passingNear, walkWith } = walkingParty(view, id => resolvePassingMap(options.agents, view).get(id));
  const { log, submitted } = worldLog(record, view, options.onTaskSignal, () => left);
  const changes=taskChanges(view,log,options), staff=staffRooms(options.agents,options.places,changes.rules);
  const speech = speechDelivery(view, log, options.wake, options.onHeard);
  const of = (id: string): AgentState => { const found = state.get(id); if (!found) throw Error("No agent " + id + " in this run."); return found; };
  const nameOf = (id: string): string => specs.get(id)?.name ?? id;
  const transit = () => view.transit ?? NO_TRANSIT;
  const { refusal, cityRules } = cityRulebook(view, specs, places);
  // Every bus and train is a room while riders are aboard: the vehicle bundle, named after its line.
  const vehicles = new Map<string, WorldPlace>();
  const vehicleOf = (riding: Riding & { vehicle: string }): WorldPlace => {
    const id = vehicleId(riding), known = vehicles.get(id);
    if (known) return known;
    const made = worldPlace({ id, name: lineNameOf(transit(), riding.line), kind: "work", label: "vehicle", bundles: [{ bundle: "boardable-vehicle" }] });
    vehicles.set(id, made);
    return made;
  };
  const placeOf = (id: string): WorldPlace | undefined => {
    const where = view.where(id);
    if (where.riding && aboard(where.riding)) return vehicleOf(where.riding);
    // A room of a place ("cafe/common") is in that place.
    return where.moving || !where.place ? undefined : places.get(where.place) ?? places.get(where.place.split("/")[0] ?? "");
  };
  const linesAt = (id: string): PlaceLine[] => {
    const where = view.where(id);
    return where.place && !where.moving && !where.riding ? transit().lines[where.place] ?? [] : [];
  };
  const isSleeping = (id: string): boolean => Boolean(options.isAsleep?.(id) ?? view.where(id).sleeping);
  const studios = new Set(options.places.filter(p => p.kind === "home" && openPlanHome(p.setup)).map(p => p.id));
  const zoneOf = (id: string): string | undefined => placeOf(id)?.kind !== "home" ? staff.back(id) : state.get(id)?.outside ? "outside" : homeRoomOf("home", state.get(id)?.spot, view.where(id).activity, isSleeping(id)) ?? "living room";
  const roomOf = (id: string) => homeRoomForArea(zoneOf(id), studios.has(placeOf(id)?.id ?? ""));
  const bathroom = bathroomAccess(state, placeOf, roomOf, isSleeping, options.wake, () => clockSec(view), () => view.tick);
  const earshot = (id: string): Earshot => { const p = placeOf(id), s = of(id), room = roomOf(id), xy = aislePosition(roomWalks.get(id), seconds()) ?? shopSectionCoords(shopFloorOf(p), s.spot); return { spot: s.spot, outside: s.outside, ...(room && { room }), ...(xy && { xy }) }; };
  const nextTo = (a: string, b: string): boolean => {
    const pa = placeOf(a);
    if (typeof roomWalks.get(a) === "object" || typeof roomWalks.get(b) === "object") return false;
    return !!pa && !isSleeping(a) && !isSleeping(b) && pa === placeOf(b) && (pa.kind === "home" || (of(a).spot ?? "") === (of(b).spot ?? "")) && zoneOf(a) === zoneOf(b) && of(a).outside === of(b).outside;
  };
  const inSight = (id: string, other: string): boolean => {
    const place = placeOf(id);
    return !!place && placeOf(other) === place && (place.kind === "home" || staff.back(id) || staff.back(other) ? roomOf(id) === roomOf(other) : (of(id).spot === "outside") === (state.get(other)?.spot === "outside"));
  };
  const isStaff = (id: string, place: Pick<WorldPlace, "setup">): boolean => place.setup.staff.includes(id);
  const staffWithCompany = (id: string) => !!placeOf(id)?.setup.staff.includes(id) && options.agents.some(a => a.id !== id && nextTo(id, a.id));
  const fixed = (id: string): boolean => specs.get(id)?.stationary === true;
  const heldThings = (id: string): HeldThing[] => of(id).items.flatMap((item) => {
    const bundles = heldItemBundles(item, packages);
    const actions = bundles.length ? placeSetup(bundles, { packages }).things.flatMap((thing) => thing.actions) : [];
    return actions.length ? [{ label: item.label, item, actions }] : [];
  });
  const newId = (label: string): string => "item-" + (itemCount += 1) + "-" + label.replace(/\W+/g, "-");
  /** Follows the clock and the bodies: arrivals reset the spot and wake the agent, made items become ready.
   * The `first` step after a reload finds people in the visit they were saved in: that is no arrival. */
  function settle(previous: ReadonlyMap<string, string | undefined>, first = !previous.size): void {
    if (first && (parcels.length || options.places.some(isBrowseableShop)) && !record.some(e => e.kind === "delivery-stock")) log("delivery-stock", { items: parcels });
    if (first && (inventory.length || options.places.some(p => p.kind === "home")) && !record.some(e => e.kind === "portable-stock")) log("portable-stock", { items: inventory, laptops: true, sofaBooks: true });
    for (const [id, agent] of state) {
      if (isSleeping(id) && agent.spot) agent.spot = undefined;
      const now = placeOf(id)?.id;
      if (now === previous.get(id)) { if (first && now && agent.spot) options.onSpot?.(id, now, zoneOf(id) ?? agent.spot); continue; }
      const oldShop = previous.get(id) ? shopFloors.get(previous.get(id)!) : undefined;
      if (oldShop && abandonBasket(oldShop, id)) log("abandon-basket", { agent: id, place: previous.get(id) });
      const hereNow = placeOf(id);
      agent.place = now;
      staff.visits.delete(id);
      agent.spot = fixed(id) || (hereNow && isStaff(id, hereNow) && Boolean(shopFloorOf(hereNow) ?? hereNow.setup.work)) ? postSpot(hereNow) : !first && shopFloorOf(hereNow) ? "entrance" : !first && hereNow?.kind === "home" && !isSleeping(id) ? "doorway" : undefined;
      agent.since = undefined; agent.outside = false; agent.sitting = false;
      offers = offers.filter((offer) => offer.from !== id && offer.to !== id);
      if (now) {
        const room = agent.spot && (roomOf(id) ?? agent.spot);
        log("arrive", { agent: id, place: now, ...(room && { spot: agent.spot, room }) });
        if (room) options.onSpot?.(id, now, zoneOf(id) ?? room);
        if (!first) {
          options.wake(id, "arrived");
          for (const [otherId] of state) if (otherId !== id && !isSleeping(otherId) && placeOf(otherId)?.id === now) options.wake(otherId, "neighbor arrived");
        }
      }
    }
    for (const made of making.filter((entry) => entry.ready <= view.minute)) {
      left.push({ place: made.place, spot: made.spot, item: made.item });
      log("ready", { agent: made.agent, place: made.place, spot: made.spot, item: made.item.label });
      options.wake(made.agent, made.item.label + " is ready");
    }
    making = making.filter((entry) => entry.ready > view.minute);
    offers = supportedOffers(offers, state).filter((offer) => (view.minute - offer.minute + 1440) % 1440 <= 2 && nextTo(offer.from, offer.to));
    for (const [id, agent] of state) {
      const ride = view.where(id).riding;
      if (!ride && !agent.stopSeen && !agent.stopWait) continue;
      const visit = visitStop(agent, ride, transit(), isSleeping(id), norm);
      if (!visit) continue;
      log("stop", { agent: id, line: visit.line, stop: visit.name });
      if (visit.notify) options.wake(id, "at " + visit.name);
    }
    for (const [id, agent] of state) if (agent.clockWait) {
      const due = settleWait(agent, view, isSleeping(id));
      if (due) options.wake(id, due);
    }
    bathroom.settle();
    settleEncounters(options.agents, view, encounterAt, nameOf, options.wake, log);
  }
  const calledByName = (speaker: string, id: string, words: string) => callsByName(words, nameOf(id), handles.get(id), id, specs.get(speaker)?.parents);
  function speak(speaker: string, text: string, volume: Volume, to?: string): { heardBy: string[]; heardDetails: HeardDetail[]; passingWhere?: string } {
    if (isSleeping(speaker)) return { heardBy: [], heardDetails: [] };
    const place = placeOf(speaker);
    if (!place) {
      const near = passingNear(speaker);
      if (!near.length) throw Error("You are on the move; say it when you get there, or use say with on: phone.");
      const res = speakPassing({ speaker, text, volume, to, lineId: "line-" + (lineCount += 1), nearby: near, passingNear, view, seed, specs, state, handles, nameOf, speech, log });
      return { heardBy: res.heardBy, heardDetails: res.heardDetails, passingWhere: res.whereLabel };
    }
    const id = "line-" + (lineCount += 1);
    const at = earshot(speaker), started = clockSec(view), { estimatedSpeechSec, untilSec } = speechTiming(seed, speaker, text, started);
    // Two clock-minute labels can cover almost two minutes. Use elapsed time even across midnight.
    if ((voices.at(-1)?.started ?? started) > started) voices.length = 0;
    while (voices[0] && started - voices[0].started > 60) voices.shift();
    voices.push({ speaker, place: place.id, at, started });
    log("say", { agent: speaker, estimatedSpeechSec, line: id, place: place.id, spot: at.spot, ...(at.room === "open room" && { zone: zoneOf(speaker) }), ...(at.room && { room: at.room }), volume, text, ...(to && { to }) });
    const own = of(speaker).said;
    own.push({ untilSec, line: id, minute: view.minute, place: place.id, text, ...(to && { addressed: nameOf(to) }) });
    if (own.length > 120) own.splice(0, own.length - 120);
    const heardBy: string[] = [], heardDetails: HeardDetail[] = [], deliveries: Delivery[] = [];
    let someoneCalled = false;
    for (const [listenerId, listener] of state) {
      if (listenerId === speaker || placeOf(listenerId) !== place || staff.back(speaker) || staff.back(listenerId)) continue;
      const spec = specs.get(listenerId);
      const listenerAt = earshot(listenerId);
      const calls = (words: string) => calledByName(speaker, listenerId, words);
      if (isSleeping(listenerId)) {
        if (options.onArouse) {
          const calledBed = to ? to === listenerId : volume !== "whisper" && calls(text);
          const strength = sleepArousalStrength(volume, at.room === listenerAt.room, calledBed);
          if (strength > 0) options.onArouse(listenerId, nameOf(speaker) + (calledBed ? " called you" : volume === "shout" ? " shouted nearby" : " spoke in the room"), strength);
        }
        continue;
      }
      const near = new Set(voices.filter((voice) => voice.place === place.id && voice.speaker !== listenerId
        && voice.speaker !== speaker && spotDistance(voice.at, listenerAt) <= 5).map((voice) => voice.speaker)).size;
      const voice = placedVoice(place.kind === "home",
        { id, text, volume, speaker: nameOf(speaker), at },
        { id: listenerId, name: nameOf(listenerId), at: listenerAt, hearing: bodyHearing(spec?.senses), knows: (who) => who === nameOf(speaker) && ((spec?.knows ?? []).includes(speaker) || !listenerAt.outside) },
        crowdQuiet(place.setup.quiet, near), seed,
      );
      if (!voice) continue;
      const { got, sameRoom: clear } = voice;
      const called = got.band !== "gist" && (to ? to === listenerId : calls(got.text));
      heardBy.push(listenerId);
      const awaited = listener.waitingFor && !/^\d{1,2}:\d{2}$/.test(listener.waitingFor) && got.text.toLowerCase().includes(listener.waitingFor.toLowerCase().replace(/^@/, ""));
      const sameZone = (!at.room || !listenerAt.room || at.room === listenerAt.room) && (!at.xy || !listenerAt.xy || (at.spot ?? "") === (listenerAt.spot ?? ""));
      if (called) someoneCalled = true;
      const ambient = !called && !awaited;
      const audible = got.band === "clear" || (got.band === "partial" && (sameZone || got.text.includes("?")));
      const why = called ? (got.text.includes("?") ? "called?" : "called") : awaited ? "heard " + listener.waitingFor : audible ? (got.text.includes("?") ? "heard?" : "heard") : undefined;
      const address = got.band === "clear" && to && state.has(to) && spec?.senses?.body !== "dog" && visibleAddress(speaker, listenerId, to, nextTo, nameOf);
      const line: HeardLine = { ...got, ...(at.room && got.band !== "gist" && {originRoom:at.room}), ...address, ...(!to && clear && { roomRemark: true }), startedSec: untilSec - estimatedSpeechSec, untilSec, line: id, minute: view.minute, place: place.id, called, read: false, ...(at.spot && { spot: at.spot }) };
      deliveries.push({ id: listenerId, listener, line, source: { speaker, range: voice.range }, ...(!to && called && { calledByWords: calls }), voiceOnly: spec?.senses?.body === "dog", why, ambient,
        inRange: () => placeOf(listenerId) === place && placeOf(speaker) === place && !isSleeping(listenerId) && !isSleeping(speaker)
          && voice.carries(earshot(speaker), earshot(listenerId)) });
    }
    for (const delivery of directedDeliveries(deliveries, to, nameOf)) heardDetails.push(speech.receive(delivery, someoneCalled));
    return { heardBy, heardDetails };
  }
  /** The signs an agent can read from where it stands: big ones anywhere inside, printed ones only at their spot. */
  function signsInSight(id: string): string[] {
    const place = placeOf(id);
    if (!place) return [];
    const at = of(id), room = roomOf(id);
    return place.setup.signs.filter((sign) => !at.outside && (sign.big || !sign.at || sign.at === at.spot) && homeSignVisible(sign.text, room)).map((sign) => sign.text);
  }
  function people(id: string): WakePerson[] {
    const place = placeOf(id);
    if (!place) return view.where(id).moving ? passingPeople(id, passingNear(id), view, nameOf, handles) : [];
    const here = supportedOffers(offers, state).filter(o => o.to === id && nextTo(o.from, id));
    return options.agents.filter((agent) => agent.id !== id && inSight(id, agent.id)).map((agent) => {
      const other = of(agent.id), asleep = isSleeping(agent.id);
      const offered = here.filter(o => o.from === agent.id).map(o => heldEntry(o.item)).join(" and ");
      const base = other.spot ?? (other.outside ? "the door, outside" : roomOf(agent.id));
      const bags = !asleep && other.items.some(isGroceryItem);
      const at = asleep ? (base ? base + ", asleep" : "asleep") : bags ? (base ? base + ", carrying groceries" : "carrying groceries") : base;
      return { name: agent.name + " @" + handles.get(agent.id), staff: isStaff(agent.id, place), at, since: other.since, sitting: other.sitting, offers: offered || undefined };
    });
  }
  /** What `go` reaches: spots (and indoor home rooms) here, then every other place by name. */
  const goTargets = (id: string, forDecision = false): { spots: string[]; places: string[]; lines: string[] } => {
    const here = placeOf(id);
    const back=staff.menu(id), access=here && staff.knows(id,here.id,of(id),seconds()) ? [STAFF_ROOM] : [];
    if (back) return {spots:back.fields["go.to"]!,places:[],lines:[]};
    if (fixed(id)) return {spots:access,places:[],lines:[]};
    if ((!forDecision && aboard(view.where(id).riding))) return { spots: [], places: [], lines: [] };
    const bundleSpots = here ? here.setup.spots.map((spot) => spot.name).filter((name) => name !== of(id).spot && !(studios.has(here.id) && /^(?:open room|studio)$/i.test(name.trim()))) : [];
    const shop = shopFloorOf(here);
    const extraSpots = shop ? shopSectionNames(shop, of(id).spot) : homeRoomExits(here?.kind, zoneOf(id));
    const spots = [...new Set([...extraSpots, ...bundleSpots,...access])];
    return {
      spots: forDecision ? bathroom.choices(id, spots) : spots,
      places: options.places.filter((place) => place !== here && !refusal(id, place.id)).map((place) => place.name),
      lines: linesAt(id).map((entry) => entry.name),
    };
  };
  /** The wake for an agent now: counts only, plus the line that named it. */
  function wakeInput(id: string, extra: Pick<WakeInput, "reach"> & { posts: WakeInput["news"]["posts"]; messages: number }): WakeInput {
    const place = placeOf(id);
    const agent = of(id);
    const where = view.where(id);
    const unread = agent.heard.filter((line) => !line.read);
    const called = [...unread].reverse().find((line) => line.called);
    const signs = signsInSight(id).filter((text) => !agent.seenSigns.has(text));
    const left0 = place ? left.filter(entry => withinReach(entry, place.id, agent.spot, zoneOf(id))) : [];
    const targets = goTargets(id);
    const shop = shopFloorOf(place);
    const roomThings = place?.kind === "home" ? [...homeRoomThings(zoneOf(id), propContext(id)), ...dishLine(dishesSeen({ placeOf, zoneOf, of, kitchen }, id))] : [];
    const rawThings = [...(agent.outside && agent.spot === "outside" ? [] : place?.setup.things.map((thing) => thingEntry(thing, isStaff(id, place))) ?? []), ...roomThings, ...jobs(work, id, true).map(job => job.thing + ": " + job.action), ...left0.map((entry) => heldEntry(entry.item) + looseItemLocation(entry.spot))];
    const basket = shop && basketHoldingText(shop, id);
    return {
      time: view.time, place: place && { name: place.name, kind: place.label },
      walkingTo: where.riding && !aboard(where.riding) ? "the stop for the " + lineNameOf(transit(), where.riding.line)
        : where.moving ? options.places.find((entry) => entry.id === where.to)?.name : undefined,
      spot: agent.spot ?? (agent.outside ? "door, outside" : roomOf(id)),
      rules: [place?.setup.rules ?? "", cityRules(id, place?.id)].filter(Boolean).join("\n"),
      people: people(id),
      things: staff.back(id) ? staff.menu(id)!.fields["use.thing"]! : shop && agent.spot !== "outside" ? shopVisibleThings(shop, id, agent.spot, isStaff(id, place!), rawThings, view.minute, nameOf(id), agent.items, staffWithCompany(id)) : rawThings,
      holding: [...agent.items.map((item) => heldEntry(item, heldThings(id).find((thing) => thing.item === item)?.actions.map((action) => action.name))), ...(basket ? [basket] : []), ...(handsFull(agent) ? ["both hands are full"] : [])],
      reach: extra.reach,
      news: { heard: unread.length - (called ? 1 : 0), notices: signs.length, posts: extra.posts, messages: extra.messages, called: called && (called.speaker ?? called.who) + " said: “" + called.text + "”", notes: changes.rules<11 ? agent.notes : kitchen.notes(id,place?.id,seconds(),agent.notes) },
      spots: targets.spots, places: targets.places, lines: targets.lines,
      leaveTo: place?.setup.space === "vehicle" ? (leavableStop(where.riding) && stopNameOf(transit(), where.riding?.line ?? "", leavableStop(where.riding) ?? ""))
        : place && place.setup.space !== "open" && !agent.outside && !fixed(id) ? "the street" : undefined,
      waiting: agent.waitingFor ?? agent.stopWait?.name,
      ...(options.clothing && clothingWake(agent.clothes, view.weather, !place || place.setup.space === "open" || agent.outside)),
    };
  }
  const work: WorkView = { placeOf, of, isStaff, shopFloor: place => shopFloorOf(place && places.get(place.id)), minute: () => view.minute, get left() { return left; } };
  const openWork = (id: string) => {
    const place = placeOf(id), task = activeTasks.get(id), cup = of(id).openCup;
    const book = place && place.kind !== "home" && task?.action !== "read" && propContext(id).books.length;
    return [...jobs(work, id, true), ...(changes.outdoors && place ? outdoorChoices(place.setup.space === "open", of(id)) : []), ...(changes.shopping ? shoppingActs(work,id) : []), ...(book ? [{ thing:"book", action:"read" }] : []),
      ...(cup && cup.at < seconds() && reachCup(cup,place?.id,zoneOf(id),task) ? [{thing:cup.label,action:"drink"}] : [])];
  };
  const targets = (id: string): DecisionTargets => staff.menu(id) ?? jobTargets(openWork(id), shopTargets(of(id).spot === "outside" ? undefined : shopFloorOf(placeOf(id)), id, of(id).spot, nameOf(id), !!placeOf(id)?.setup.staff.includes(id), decisionTargetsOf({
    id, sent: sentThisDecision(record, id, view.tick ?? 0), place: placeOf(id), agent: of(id), room: zoneOf(id), go: goTargets(id, true), agents: options.agents, handles, isStaff, heldThings, nextTo, offers: supportedOffers(offers, state), left,
    fresh: offeredThisDecision(record, id, view.tick ?? 0, offers, of(id).items),
    moved: movedThisDecision(record, id, view.tick ?? 0), approaching: walkingSecondsLeft({ seconds, roomWalks }, id) > 0, shelf: options.shelf?.(id), homeProps: placeOf(id)?.kind === "home" ? homeRoomPropTargets(zoneOf(id), propContext(id)) : undefined,
  }), view.minute, of(id).items, staffWithCompany(id)));
  return {
    walkMps:(id:string)=>homePace(seed,id,specs.get(id)?.age), changes, staffRooms:staff, kitchen, hearingOf:(id:string)=>bodyHearing(specs.get(id)?.senses).hearing,
    openingPayments:options.market?.counterPayments,
    submitted, shelf: options.shelf, currentTick: () => view.tick, secondsPerTick: () => view.simSecondsPerTick,
    sleeping: isSleeping, walkingTo: (id: string): string | undefined => (view.where(id).moving ? view.where(id).to : undefined),
    workProgress: createWorkProgress(id => mealSeconds(seed, id, view.minute + clockSec(view) % 60 / 60, specs.get(id)), seed, changes.forget), activeTasks, workInSight, propContext, state, handles, record, places, log, of, nameOf, placeOf, roomOf, zoneOf, inSight, earshot, homeProps, homeMinute, shopFloor: shopFloorOf, passingNear, linesAt, nextTo, refusal,
    stopNow: (id: string): string | undefined => { const r = view.where(id).riding, s = leavableStop(r); return r && s ? stopNameOf(transit(), r.line, s) : undefined; },
    onLine: (id: string): boolean => { const b = of(id).boarding; return view.where(id).riding !== undefined || (b !== undefined && view.minute - b < 10); },
    clock: (tick: number): void => {
      if (clockAt === undefined) { sessions = record.filter((e) => e.kind === "session").length; clockAt = record.findLast((e) => e.kind !== "opening")?.tick; }
      const rewind = clockAt !== undefined && tick < clockAt;
      if (rewind) {
        voices.length = 0;
        bathroom.reset(); staff.reset();
        log("session", { session: sessions += 1, from: clockAt });
      }
      advanceAisles(roomWalks, seconds(), rewind);
      speech.advance(rewind);
      clockAt = tick;
    },
    withoutKitchen:(id:string)=>changes.burn && places.get(specs.get(id)?.home ?? "")?.kind!=="home",
    isStaff, fixed, newId, speak, speech, calledByName, digest, signsInSight, wakeInput, targets, settle, heldThings, accounts, opening, packages,
    /** The body an agent in the run thinks with: "mechanical" or "llm". */
    bodyOf: (id: string) => specs.get(id)?.body, residents: (home: string) => options.agents.filter(a => a.home === home).map(a => a.id),
    wake: options.wake, waitFor: (id: string, goal: string) => {
      chooseWait(of(id), view, goal);
      rememberStop(of(id), view.where(id).riding, transit(), goal, norm);
    },
    /** Deliver the latest 12 notices and schedule attention to the event. */
    notify: (id: string, text: string, reason = text): void => {
      const agent = state.get(id);
      if (agent) { agent.notes = [...agent.notes, text].slice(-12); options.wake(id, reason); }
    },
    /** Puts a garment on or takes one off through a place's action, in the world record: "You put on the coat." */
    dress: (id: string, dress: Dress, thing: string): string => {
      const done = dressAgent(of(id).clothes, dress);
      if (done.clothes !== of(id).clothes) {
        of(id).clothes = done.clothes;
        log("dress", { agent: id, thing, ...dress, place: placeOf(id)?.id });
      }
      return done.text;
    },
    /** The agent an @name or a name means. */
    who: (name: string): string | undefined => {
      const want = name.trim().toLowerCase().replace(/^@/, "");
      for (const [id, handle] of handles) if (handle === want || nameOf(id).toLowerCase() === want || nameOf(id).split(" ")[0]?.toLowerCase() === want) return id;
      return undefined;
    },
    time: (): string => view.time,
    bathroomVisit:bathroom.saved, restoreVisit:bathroom.restore,
    bathroomRefusal: bathroom.refusal, bathroomTaken: bathroom.taken, walkWith, roomWalks, seconds,
    minute: (): number => view.minute,
    /** How many messages of a room an agent has read. */
    cursor: (agent: string, room: string): number => cursors.get(agent + "/" + room) ?? 0,
    setCursor: (agent: string, room: string, read: number): void => { cursors.set(agent + "/" + room, read); },
    pruneOffers, get offers() { return offers; }, set offers(next: Offer[]) { offers = next; },
    get left() { return left; }, set left(next: Left[]) { left = next; },
    get itemCount() {return itemCount;}, get making() { return making; }, set making(next: Making[]) { making = next; },
    find: (list: readonly string[], text: string): string | undefined => list.find((entry) => norm(entry) === norm(text)) ?? list.find((entry) => norm(entry).startsWith(norm(text)) && norm(text).length > 2),
    addItem: (id: string, item: Item) => { of(id).items = addItem(of(id).items, item); },
    madeItem,
  };
}
export type World = ReturnType<typeof createWorld>;
