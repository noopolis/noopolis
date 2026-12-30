// World layer of a mind run: places' bundles, spots, held items, and hearing (all recorded for replay).
import {
  addItem, bankingPackage, bodyHearing, crowdQuiet, defaultBundles, hear, heldEntry, heldItemBundles, madeItem, mergedGist, openAccount, placeSetup, spotDistance,
  thingEntry, tillOf, type Account, type AttachedBundle, type DressRules, type Earshot, type Item, type PlaceSetup, type Volume, type WakeInput, type WakePerson,
} from "@noopolis/model";
import { clothingWake, dressAgent, type Dress } from "./society-clothing.ts";
import type { DecisionTargets } from "./chat-decision.ts";
import { closedHours, type AgentMindSpec, type MindPlace, type WorldView } from "./society-bodies.ts";
import { visibleWork, type HomeTask } from "./society-task-state.ts";
import { speechTiming } from "./society-wake-policy.ts";
import { clockSec, walkingParty } from "./society-walking-party.ts";
import { passingPeople, settleEncounters, speakPassing, type NearbyEncounter } from "./society-encounters.ts";
import { createHomePropMemory, homeRoomExits, homeRoomOf, homeRoomPropTargets, homeRoomThings, homeSignVisible, isGroceryItem, sleepArousalStrength, withinReach } from "./society-home-rooms.ts";
import { abandonBasket, shopTargets, basketHoldingText, createShopFloor, isBrowseableShop, shopSectionCoords, shopSectionNames, shopVisibleThings, type ShopFloor } from "./society-shop-browse.ts";
import { aboard, leavableStop, lineNameOf, NO_TRANSIT, stopNameOf, vehicleId, type Riding } from "./society-transit.ts";
import { atNames, decisionTargetsOf, entranceItems } from "./society-world-targets.ts";

export interface WorldPlace extends MindPlace { setup: PlaceSetup; label: string }
export const worldPlace = (place: MindPlace & { bundles?: AttachedBundle[]; members?: string[]; label?: string }, packages: readonly string[] = []): WorldPlace => ({
  ...place, label: place.label ?? (place.kind === "park" ? "park" : place.kind),
  setup: placeSetup(place.bundles?.length ? place.bundles : defaultBundles(place.kind === "park"), { members: place.members ?? [], packages }),
});

export type { AgentState, HeardLine, HeldThing, Left, Making, Offer, SaidLine } from "./society-world-types.ts";
import type { AgentState, HeardLine, HeldThing, Left, Making, Offer } from "./society-world-types.ts";

export type WorldEntry = { minute: number; time: string; tick: number; kind: string; agent?: string } & Record<string, unknown>;
/** What one listener got of a line, as the hearing rule let it through: never more than its share. */
export interface HeardDetail { agent: string; band: string; text: string; speaker?: string | undefined; who: string }

export interface WorldOptions {
  seed: string; agents: readonly AgentMindSpec[]; places: readonly WorldPlace[]; view: WorldView;
  wake: (agentId: string, why: string) => void;
  packages?: readonly string[]; clothing?: DressRules | undefined;
  onSpot?: (agent: string, place: string, room: string) => void;
  isAsleep?: (id: string) => boolean | undefined;
  onArouse?: (agentId: string, stimulus: string, strength: number) => boolean;
}

const norm = (text: string): string => text.trim().toLowerCase().replace(/^@/, "").replace(/^the\s+/, "").replace(/\s+/g, " ");

export { atNames } from "./society-world-targets.ts";
export function createWorld(options: WorldOptions) {
  const { view, seed } = options;
  const specs = new Map(options.agents.map((agent) => [agent.id, agent]));
  const places = new Map(options.places.map((place) => [place.id, place]));
  const handles = atNames(options.agents);
  const state = new Map<string, AgentState>(options.agents.map((agent) => [agent.id, { outside: false, sitting: false, items: [...agent.items ?? []], clothes: { ...agent.clothes }, heard: [], said: [], notes: [], seenSigns: new Set() }]));
  const record: WorldEntry[] = [];
  let clockAt: number | undefined, sessions = 0;
  const packages = options.packages ?? [];
  // Every agent's bank account while Banking is installed, and each place's till ("place:<id>"): a payroll's opens with
  // the owner's money, one paid only by card opens at 0 on its first sale.
  const banking = packages.includes(bankingPackage.id);
  const accounts = new Map<string, Account>([
    ...options.agents.flatMap((agent) => (agent.bank && banking ? [[agent.id, openAccount(agent.bank)] as const] : [])),
    ...options.places.flatMap((place) => (place.setup.till !== undefined && banking ? [[tillOf(place.id), openAccount({ balance: place.setup.till, creditLimit: 0 })] as const] : [])),
  ]);
  const opening = new Map([...accounts].map(([id, account]) => [id, { ...account }]));
  let offers: Offer[] = [];
  let left: Left[] = entranceItems(options.places);
  let making: Making[] = [];
  const voices: { speaker: string; place: string; at: Earshot; minute: number }[] = [];
  const cursors = new Map<string, number>();
  const roomWalks = new Map<string, number>();
  const activeTasks = new Map<string, HomeTask>();
  const workInSight = (id: string) => visibleWork(activeTasks, id, placeOf(id)?.id, roomOf(id), nameOf, clockSec(view));
  const homeProps = createHomePropMemory(), homeMinute = () => (view.day ?? 0) * 1440 + view.minute;
  const propContext = (id: string) => {
    const place = placeOf(id);
    const context = place?.kind === "home" ? [...place.setup.spots.map((s) => s.name), ...place.setup.signs.map((s) => s.text)].join(" ") : undefined;
    return { occupied: workInSight(id).exclusive, hasGoods: of(id).items.some(isGroceryItem),
      scissors: of(id).items.some(i => i.kind === "tool" && /\bscissors\b/i.test(i.label) && i.count > 0),
      kettleNote: homeProps.kettleNote(place?.id ?? "", homeMinute()), context };
  };
  const shopFloors = new Map<string, ShopFloor>();
  const encounterAt = new Map<string, number>();
  let passingMap = new Map<string, NearbyEncounter[]>();
  let lineCount = 0, itemCount = 0;
  const shopFloorOf = (place: WorldPlace | undefined): ShopFloor | undefined => {
    if (!place || !isBrowseableShop(place)) return undefined;
    let floor = shopFloors.get(place.id);
    if (!floor) shopFloors.set(place.id, floor = createShopFloor(place));
    return floor;
  };
  const { passingNear, walkWith } = walkingParty(view, id => passingMap.get(id));
  const log = (kind: string, fields: Record<string, unknown>): void => { record.push({ minute: view.minute, time: view.time, tick: view.tick ?? 0, kind, ...fields }); };
  const of = (id: string): AgentState => { const found = state.get(id); if (!found) throw Error("No agent " + id + " in this run."); return found; };
  const nameOf = (id: string): string => specs.get(id)?.name ?? id;
  const transit = () => view.transit ?? NO_TRANSIT;
  /** Why the rulebook keeps an agent from a place now, or nothing: home is always open to its own people. */
  const refusal = (id: string, place: string): string | undefined => {
    const home = specs.get(id)?.home;
    if (place === home) return undefined;
    const keep = view.civic?.home[id], shut = view.civic?.closed[place];
    if (keep) return "The rule " + keep + " keeps you home now. Go to " + (places.get(home ?? "")?.name ?? "your home") + ".";
    if (shut) return (places.get(place)?.name ?? place) + " is closed now by the rule " + shut + ".";
    // Opening hours hold for visitors; the people who work there come and go.
    const there = places.get(place.split("/")[0] ?? place), hours = there && !there.setup.staff.includes(id) ? closedHours(there, view.minute) : undefined;
    return hours ? (there?.name ?? place) + " is " + hours + "." : undefined;
  };
  /** The city's rules for the wake: each one in force, then what they ask of this agent now, or its group's meeting. */
  const cityRules = (id: string, here: string | undefined): string => {
    const civic = view.civic, meet = civic?.meet?.[id];
    const now = civic?.home[id] ? "You must be home now (" + civic.home[id] + ")." : (here && refusal(id, here))
      || (meet && (here === meet.place ? "You are at your group's meeting: " : "Your group meets now: ") + meet.text + ".");
    if (!civic?.rules.length) return now ? "Now: " + now : "";
    return "City rules: " + civic.rules.join(" ") + (now ? " Now: " + now : "");
  };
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
  /** The lines that board where an agent stands. */
  const linesAt = (id: string): { line: string; name: string }[] => {
    const where = view.where(id);
    return where.place && !where.moving && !where.riding ? transit().lines[where.place] ?? [] : [];
  };
  const isSleeping = (id: string): boolean => Boolean(options.isAsleep?.(id) ?? view.where(id).sleeping);
  const roomOf = (id: string): string | undefined => placeOf(id)?.kind !== "home" ? undefined : state.get(id)?.outside ? "outside" : homeRoomOf("home", state.get(id)?.spot, view.where(id).activity, isSleeping(id)) ?? "living room";
  const earshot = (id: string): Earshot => { const p = placeOf(id), s = of(id), room = roomOf(id), xy = shopSectionCoords(shopFloorOf(p), s.spot); return { spot: s.spot, outside: s.outside, ...(room && { room }), ...(xy && { xy }) }; };
  const nextTo = (a: string, b: string): boolean => {
    const pa = placeOf(a);
    return !!pa && pa === placeOf(b) && (pa.kind === "home" || (of(a).spot ?? "") === (of(b).spot ?? "")) && roomOf(a) === roomOf(b) && of(a).outside === of(b).outside;
  };
  const inSight = (id: string, other: string): boolean => {
    const place = placeOf(id);
    return !!place && placeOf(other) === place && (place.kind === "home" ? roomOf(id) === roomOf(other) : (of(id).spot === "outside") === (state.get(other)?.spot === "outside"));
  };
  const isStaff = (id: string, place: Pick<WorldPlace, "setup">): boolean => place.setup.staff.includes(id);
  const fixed = (id: string): boolean => specs.get(id)?.stationary === true;
  /** Where a fixed body stands in a place: at the things only staff use (the machine), else the first spot. */
  const postSpot = (place: WorldPlace | undefined): string | undefined =>
    place?.setup.things.find((thing) => thing.at && thing.actions.some((action) => action.who === "staff"))?.at ?? place?.setup.spots[0]?.name;
  const heldThings = (id: string): HeldThing[] => of(id).items.flatMap((item) => {
    const bundles = heldItemBundles(item, packages);
    const actions = bundles.length ? placeSetup(bundles, { packages }).things.flatMap((thing) => thing.actions) : [];
    return actions.length ? [{ label: item.label, item, actions }] : [];
  });
  const newId = (label: string): string => "item-" + (itemCount += 1) + "-" + label.replace(/\W+/g, "-");

  /** Follows the clock and the bodies: arrivals reset the spot and wake the agent, made items become ready. */
  function settle(previous: ReadonlyMap<string, string | undefined>): void {
    for (const [id, agent] of state) {
      if (isSleeping(id) && agent.spot) agent.spot = undefined;
      const now = placeOf(id)?.id;
      if (now === previous.get(id)) continue;
      const oldShop = previous.get(id) ? shopFloors.get(previous.get(id)!) : undefined;
      if (oldShop && abandonBasket(oldShop, id)) log("abandon-basket", { agent: id, place: previous.get(id) });
      const hereNow = placeOf(id);
      agent.place = now;
      agent.spot = fixed(id) || (hereNow && isStaff(id, hereNow) && Boolean(shopFloorOf(hereNow))) ? postSpot(hereNow) : previous.size > 0 && shopFloorOf(hereNow) ? "entrance" : previous.size > 0 && hereNow?.kind === "home" && !isSleeping(id) ? "doorway" : undefined;
      agent.since = undefined; agent.outside = false; agent.sitting = false;
      offers = offers.filter((offer) => offer.from !== id && offer.to !== id);
      if (now) {
        const room = agent.spot && (roomOf(id) ?? agent.spot);
        log("arrive", { agent: id, place: now, ...(room && { spot: agent.spot, room }) });
        if (room) options.onSpot?.(id, now, room);
        if (previous.size > 0) {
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
    offers = offers.filter((offer) => (view.minute - offer.minute + 1440) % 1440 <= 2 && nextTo(offer.from, offer.to));
    for (const [id, agent] of state) {
      const riding = view.where(id).riding;
      if (riding) agent.boarding = undefined;
      if (!riding || !aboard(riding)) { agent.stopSeen = undefined; continue; }
      const stop = leavableStop(riding);
      if (!stop || stop === agent.stopSeen) continue;
      agent.stopSeen = stop;
      const name = stopNameOf(transit(), riding.line, stop);
      log("stop", { agent: id, line: riding.line, stop: name });
      if (agent.waitingFor && norm(agent.waitingFor) === norm(name)) { agent.waitingFor = undefined; options.wake(id, "at " + name); }
    }
    for (const [id, agent] of state) {
      const goal = agent.waitingFor && /^\d{1,2}:\d{2}$/.test(agent.waitingFor) ? agent.waitingFor : undefined;
      if (goal && view.time >= goal.padStart(5, "0")) { agent.waitingFor = undefined; options.wake(id, "it is " + goal); }
    }
    passingMap = settleEncounters(options.agents, view, encounterAt, nameOf, options.wake, log);
  }
  /** Says a line aloud where the speaker stands (or while passing someone on stairs/street). */
  function speak(speaker: string, text: string, volume: Volume, to?: string): { heardBy: string[]; heardDetails: HeardDetail[]; passingWhere?: string } {
    if (isSleeping(speaker)) return { heardBy: [], heardDetails: [] };
    const place = placeOf(speaker);
    if (!place) {
      const near = passingNear(speaker);
      if (!near.length) throw Error("You are on the move; say it when you get there, or use say with on: phone.");
      const res = speakPassing({ speaker, text, volume, to, lineId: "line-" + (lineCount += 1), nearby: near, view, seed, specs, state, handles, nameOf, wake: options.wake, log });
      return { heardBy: res.heardBy, heardDetails: res.heardDetails, passingWhere: res.whereLabel };
    }
    const id = "line-" + (lineCount += 1);
    const at = earshot(speaker), { estimatedSpeechSec, untilSec } = speechTiming(seed, speaker, text, clockSec(view));
    while (voices[0] && voices[0].minute < view.minute - 2) voices.shift();
    voices.push({ speaker, place: place.id, at, minute: view.minute });
    log("say", { agent: speaker, estimatedSpeechSec, line: id, place: place.id, spot: at.spot, ...(at.room && { room: at.room }), volume, text, ...(to && { to }) });
    const own = of(speaker).said;
    own.push({ untilSec, line: id, minute: view.minute, place: place.id, text });
    if (own.length > 120) own.splice(0, own.length - 120);
    const heardBy: string[] = [], heardDetails: HeardDetail[] = [], ambientWakes: [string, string][] = [];
    let someoneCalled = false;
    for (const [listenerId, listener] of state) {
      if (listenerId === speaker || placeOf(listenerId) !== place) continue;
      const spec = specs.get(listenerId);
      const listenerAt = earshot(listenerId);
      const first = (nameOf(listenerId).split(" ")[0] ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      if (isSleeping(listenerId)) {
        if (options.onArouse) {
          const normRaw = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
          const addressedOther = Boolean(to && to !== listenerId);
          const calledBed = to === listenerId || (!addressedOther && volume !== "whisper" && ((first.length >= 2 && new RegExp("\\b" + first + "\\b", "i").test(normRaw))
            || (place.kind === "home" && (specs.get(speaker)?.age ?? 25) < 18 && (spec?.age ?? 25) >= 18 && /\b(?:mom|mama|dad|papa)\b/i.test(normRaw))));
          const strength = sleepArousalStrength(volume, at.room === listenerAt.room, calledBed);
          if (strength > 0) options.onArouse(listenerId, nameOf(speaker) + (calledBed ? " called you" : volume === "shout" ? " shouted nearby" : " spoke in the room"), strength);
        }
        continue;
      }
      const near = new Set(voices.filter((voice) => voice.place === place.id && voice.minute >= view.minute - 1 && voice.speaker !== listenerId
        && voice.speaker !== speaker && spotDistance(voice.at, listenerAt) <= 5).map((voice) => voice.speaker)).size;
      const clear = place.kind === "home" && volume === "normal" && at.room === listenerAt.room && !at.outside && !listenerAt.outside;
      const got = clear ? { band: "clear" as const, text, speaker: nameOf(speaker), who: nameOf(speaker) } : hear(
        { id, text, volume, speaker: nameOf(speaker), at },
        { id: listenerId, name: nameOf(listenerId), at: listenerAt, hearing: bodyHearing(spec?.senses), knows: (who) => who === nameOf(speaker) && ((spec?.knows ?? []).includes(speaker) || !listenerAt.outside) },
        crowdQuiet(place.setup.quiet, near), seed,
      );
      if (!got) continue;
      const handle = handles.get(listenerId) ?? "";
      const normText = got.text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      const named = (place.kind === "home" && (specs.get(speaker)?.age ?? 25) < 18 && (spec?.age ?? 25) >= 18 && /\b(?:mom|mama|dad|papa)\b/i.test(normText))
        || Boolean(first.length >= 2 && new RegExp("\\b" + first + "\\b", "i").test(normText));
      const called = got.band !== "gist" && (to ? to === listenerId : new RegExp("@" + handle + "\\b", "i").test(got.text) || named);
      listener.heard.push({ ...got, untilSec, line: id, minute: view.minute, place: place.id, called, read: false, ...(at.spot && { spot: at.spot }) });
      if (listener.heard.length > 120) listener.heard.splice(0, listener.heard.length - 120);
      log("heard", { agent: listenerId, line: id, band: got.band, text: got.text, as: got.speaker ?? got.who, called, ...(spec?.senses?.body === "dog" && { voiceOnly: true }) });
      heardBy.push(listenerId);
      heardDetails.push({ agent: listenerId, ...got, speaker: got.speaker ?? undefined });
      const awaited = listener.waitingFor && !/^\d{1,2}:\d{2}$/.test(listener.waitingFor) && got.text.toLowerCase().includes(listener.waitingFor.toLowerCase().replace(/^@/, ""));
      const sameZone = (!at.room || !listenerAt.room || at.room === listenerAt.room) && (!at.xy || !listenerAt.xy || (at.spot ?? "") === (listenerAt.spot ?? ""));
      if (called || awaited) { if (called) someoneCalled = true; options.wake(listenerId, called ? (got.text.includes("?") ? "called?" : "called") : "heard " + listener.waitingFor); }
      else if (got.band === "clear" || (got.band === "partial" && (sameZone || got.text.includes("?")))) ambientWakes.push([listenerId, got.text.includes("?") ? "heard?" : "heard"]);
    }
    for (const [listenerId, why] of ambientWakes) if (!someoneCalled || of(listenerId).waitingFor) options.wake(listenerId, why);
    return { heardBy, heardDetails };
  }

  /** The heard lines an agent has not read, as read prints them; gist from one spot within a minute merged. */
  function digest(heard: readonly HeardLine[]): string[] {
    const out: string[] = [];
    const gists = new Map<string, HeardLine[]>();
    for (const line of heard) {
      if (line.band !== "gist") { out.push((line.speaker ?? line.who) + (line.band === "partial" ? " (partly heard)" : "") + ": “" + line.text + "”"); continue; }
      const key = (line.spot ?? "") + "/" + Math.floor(line.minute);
      gists.set(key, [...gists.get(key) ?? [], line]);
    }
    for (const group of gists.values()) out.push("You hear " + mergedGist(group) + ".");
    return out;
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
    return options.agents.filter((agent) => agent.id !== id && inSight(id, agent.id)).map((agent) => {
      const other = of(agent.id), asleep = isSleeping(agent.id);
      const offer = offers.find((entry) => entry.from === agent.id && entry.to === id);
      const base = other.spot ?? (other.outside ? "the door, outside" : roomOf(agent.id));
      const bags = !asleep && other.items.some(isGroceryItem);
      const at = asleep ? (base ? base + ", asleep" : "asleep") : bags ? (base ? base + ", carrying groceries" : "carrying groceries") : base;
      return { name: agent.name + " @" + handles.get(agent.id), staff: isStaff(agent.id, place), at, since: other.since, sitting: other.sitting, offers: offer && heldEntry(offer.item) };
    });
  }

  /** What `go` reaches: spots (and indoor home rooms) here, then every other place by name. */
  const goTargets = (id: string): { spots: string[]; places: string[]; lines: string[] } => {
    const here = placeOf(id);
    if (aboard(view.where(id).riding) || fixed(id)) return { spots: [], places: [], lines: [] };
    const bundleSpots = here ? here.setup.spots.map((spot) => spot.name).filter((name) => name !== of(id).spot) : [];
    const shop = shopFloorOf(here);
    const extraSpots = shop ? shopSectionNames(shop, of(id).spot) : homeRoomExits(here?.kind, roomOf(id));
    return {
      spots: [...new Set([...extraSpots, ...bundleSpots])],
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
    const left0 = place ? left.filter(entry => withinReach(entry, place.id, agent.spot, roomOf(id))) : [];
    const targets = goTargets(id);
    const shop = shopFloorOf(place);
    const roomThings = place?.kind === "home" ? homeRoomThings(roomOf(id), propContext(id)) : [];
    const rawThings = [...(agent.outside && agent.spot === "outside" ? [] : place?.setup.things.map((thing) => thingEntry(thing, isStaff(id, place))) ?? []), ...roomThings, ...left0.map((entry) => heldEntry(entry.item) + (entry.spot === "doorway" ? " at the doorway (take)" : " left here (take)"))];
    const basket = shop && basketHoldingText(shop, id);
    return {
      time: view.time, place: place && { name: place.name, kind: place.label },
      walkingTo: where.riding && !aboard(where.riding) ? "the stop for the " + lineNameOf(transit(), where.riding.line)
        : where.moving ? options.places.find((entry) => entry.id === where.to)?.name : undefined,
      spot: agent.spot ?? (agent.outside ? "door, outside" : roomOf(id)),
      rules: [place?.setup.rules ?? "", cityRules(id, place?.id)].filter(Boolean).join("\n"),
      people: people(id),
      things: shop && agent.spot !== "outside" ? shopVisibleThings(shop, id, agent.spot, isStaff(id, place!), rawThings, view.minute, nameOf(id)) : rawThings,
      holding: [...agent.items.map((item) => heldEntry(item, heldThings(id).find((thing) => thing.item === item)?.actions.map((action) => action.name))), ...(basket ? [basket] : [])],
      reach: extra.reach,
      news: { heard: unread.length - (called ? 1 : 0), notices: signs.length, posts: extra.posts, messages: extra.messages, called: called && (called.speaker ?? called.who) + " said: “" + called.text + "”", notes: agent.notes },
      spots: targets.spots, places: targets.places, lines: targets.lines,
      leaveTo: place?.setup.space === "vehicle" ? (leavableStop(where.riding) && stopNameOf(transit(), where.riding?.line ?? "", leavableStop(where.riding) ?? ""))
        : place && place.setup.space !== "open" && !agent.outside && !fixed(id) ? "the street" : undefined,
      waiting: agent.waitingFor,
      ...(options.clothing && clothingWake(agent.clothes, view.weather, !place || place.setup.space === "open" || agent.outside)),
    };
  }
  const targets = (id: string): DecisionTargets => shopTargets(of(id).spot === "outside" ? undefined : shopFloorOf(placeOf(id)), id, of(id).spot, nameOf(id), !!placeOf(id)?.setup.staff.includes(id), decisionTargetsOf({
    id, place: placeOf(id), agent: of(id), room: roomOf(id), go: goTargets(id), agents: options.agents, handles, isStaff, heldThings, nextTo, offers, left,
    homeProps: placeOf(id)?.kind === "home" ? homeRoomPropTargets(roomOf(id), propContext(id)) : undefined,
  }));

  return {
    currentTick: () => view.tick,
    sleeping: (id: string) => isSleeping(id),
    walkingTo: (id: string): string | undefined => (view.where(id).moving ? view.where(id).to : undefined),
    activeTasks, workInSight, propContext, state, handles, record, places, log, of, nameOf, placeOf, roomOf, inSight, earshot, homeProps, homeMinute, shopFloor: shopFloorOf, passingNear, linesAt, nextTo, refusal,
    stopNow: (id: string): string | undefined => { const r = view.where(id).riding, s = leavableStop(r); return r && s ? stopNameOf(transit(), r.line, s) : undefined; },
    onLine: (id: string): boolean => { const b = of(id).boarding; return view.where(id).riding !== undefined || (b !== undefined && view.minute - b < 10); },
    clock: (tick: number): void => {
      if (clockAt === undefined) { sessions = record.filter((e) => e.kind === "session").length; clockAt = record.findLast((e) => e.kind !== "opening")?.tick; }
      if (clockAt !== undefined && tick < clockAt) log("session", { session: sessions += 1, from: clockAt });
      clockAt = tick;
    },
    isStaff, fixed, newId, speak, digest, signsInSight, wakeInput, targets, settle, heldThings, accounts, opening, packages,
    /** The body an agent in the run thinks with: "mechanical" or "llm". */
    bodyOf: (id: string) => specs.get(id)?.body,
    wake: options.wake,
  /** Tells an agent what happened to its money in its next wake, and wakes it. The last 12 notes are kept. */
    notify: (id: string, text: string): void => {
      const agent = state.get(id);
      if (agent) { agent.notes = [...agent.notes, text].slice(-12); options.wake(id, text); }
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
    walkWith, roomWalks, seconds: () => clockSec(view),
    minute: (): number => view.minute,
    /** How many messages of a room an agent has read. */
    cursor: (agent: string, room: string): number => cursors.get(agent + "/" + room) ?? 0,
    setCursor: (agent: string, room: string, read: number): void => { cursors.set(agent + "/" + room, read); },
    get offers() { return offers; }, set offers(next: Offer[]) { offers = next; },
    get left() { return left; }, set left(next: Left[]) { left = next; },
    get making() { return making; }, set making(next: Making[]) { making = next; },
    find: (list: readonly string[], text: string): string | undefined => list.find((entry) => norm(entry) === norm(text)) ?? list.find((entry) => norm(entry).startsWith(norm(text)) && norm(text).length > 2),
    addItem: (id: string, item: Item) => { of(id).items = addItem(of(id).items, item); },
    madeItem,
  };
}

export type World = ReturnType<typeof createWorld>;
