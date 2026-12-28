// World layer of a mind run: places' bundles, spots, held items, and hearing (all recorded for replay).
import {
  actionChoices, addItem, bankingPackage, bodyHearing, crowdQuiet, defaultBundles, hear, heldEntry, heldItemBundles, madeItem, mergedGist, openAccount, placeSetup, spotDistance,
  thingEntry, tillOf, type Account, type ActionSetup, type AttachedBundle, type DressRules, type Earshot, type Item, type PlaceSetup, type Volume, type WakeInput, type WakePerson,
} from "@noopolis/model";
import { clothingWake, dressAgent, type Dress } from "./society-clothing.ts";
import type { DecisionTargets } from "./chat-decision.ts";
import { closedHours, type AgentMindSpec, type MindPlace, type WorldView } from "./society-bodies.ts";
import { homeRoomExits, homeRoomOf, homeSignVisible } from "./society-home-rooms.ts";
import { aboard, leavableStop, lineNameOf, NO_TRANSIT, stopNameOf, vehicleId, type Riding } from "./society-transit.ts";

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
  seed: string;
  agents: readonly AgentMindSpec[];
  places: readonly WorldPlace[];
  view: WorldView;
  /** Wakes an agent before its next beat. */
  wake: (agentId: string, why: string) => void;
  /** The simulation packages installed ("banking"). */
  packages?: readonly string[];
  /** The dress rule, present only while the Clothing package is installed. */
  clothing?: DressRules | undefined;
}

const norm = (text: string): string => text.trim().toLowerCase().replace(/^@/, "").replace(/^the\s+/, "").replace(/\s+/g, " ");

/** Short @names from first names, unique within the run. */
export function atNames(agents: readonly { id: string; name: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const agent of agents) {
    const base = (agent.name.split(" ")[0] ?? agent.id).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "") || agent.id;
    let name = base;
    for (let n = 2; [...out.values()].includes(name); n += 1) name = base + n;
    out.set(agent.id, name);
  }
  return out;
}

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
  let left: Left[] = [];
  let making: Making[] = [];
  const voices: { speaker: string; place: string; at: Earshot; minute: number }[] = [];
  const cursors = new Map<string, number>();
  let lineCount = 0, itemCount = 0;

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
    const id = vehicleId(riding);
    const known = vehicles.get(id);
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
  const roomOf = (id: string): string | undefined => homeRoomOf(placeOf(id)?.kind, of(id).spot, view.where(id).activity, view.where(id).sleeping);
  const earshot = (id: string): Earshot => { const room = roomOf(id) ?? (placeOf(id)?.kind === "home" ? "living room" : undefined); return { spot: of(id).spot, outside: of(id).outside, ...(room && { room }) }; };
  /** Whether two agents stand next to each other: same place, same room/spot (or both just inside). */
  const nextTo = (a: string, b: string): boolean => {
    const pa = placeOf(a);
    return !!pa && pa === placeOf(b) && (of(a).spot ?? "") === (of(b).spot ?? "") && roomOf(a) === roomOf(b) && of(a).outside === of(b).outside;
  };
  const isStaff = (id: string, place: WorldPlace): boolean => place.setup.staff.includes(id);
  /** Whether an agent's body is fixed at its post (a counter machine): it never goes anywhere, not even to a spot. */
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
      if (view.where(id).sleeping && agent.spot) agent.spot = undefined;
      const now = placeOf(id)?.id;
      if (now === previous.get(id)) continue;
      agent.place = now;
      agent.spot = fixed(id) ? postSpot(placeOf(id)) : undefined; agent.since = undefined; agent.outside = false; agent.sitting = false;
      offers = offers.filter((offer) => offer.from !== id && offer.to !== id);
      if (now) {
        log("arrive", { agent: id, place: now });
        if (previous.size > 0) {
          options.wake(id, "arrived");
          for (const [otherId] of state) if (otherId !== id && !view.where(otherId).sleeping && placeOf(otherId)?.id === now) options.wake(otherId, "neighbor arrived");
        }
      }
    }
    for (const made of making.filter((entry) => entry.ready <= view.minute)) {
      left.push({ place: made.place, spot: made.spot, item: made.item });
      log("ready", { agent: made.agent, place: made.place, spot: made.spot, item: made.item.label });
      options.wake(made.agent, made.item.label + " is ready");
    }
    making = making.filter((entry) => entry.ready > view.minute);
    offers = offers.filter((offer) => view.minute - offer.minute <= 2 && nextTo(offer.from, offer.to));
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
  }

  /** Says a line aloud where the speaker stands; every listener in the same place gets its own share, once. */
  function speak(speaker: string, text: string, volume: Volume, to?: string): { heardBy: string[]; heardDetails: HeardDetail[] } {
    if (view.where(speaker).sleeping) return { heardBy: [], heardDetails: [] };
    const place = placeOf(speaker);
    if (!place) throw Error("You are on the move; say it when you get there, or use say with on: phone.");
    const id = "line-" + (lineCount += 1);
    const at = earshot(speaker);
    while (voices[0] && voices[0].minute < view.minute - 2) voices.shift();
    voices.push({ speaker, place: place.id, at, minute: view.minute });
    log("say", { agent: speaker, line: id, place: place.id, spot: at.spot, volume, text, ...(to && { to }) });
    const own = of(speaker).said;
    own.push({ line: id, minute: view.minute, place: place.id, text });
    if (own.length > 120) own.splice(0, own.length - 120);
    const heardBy: string[] = [], heardDetails: HeardDetail[] = [], ambientWakes: [string, string][] = [];
    let someoneCalled = false;
    for (const [listenerId, listener] of state) {
      if (listenerId === speaker || view.where(listenerId).sleeping || placeOf(listenerId) !== place) continue;
      const spec = specs.get(listenerId);
      const listenerAt = earshot(listenerId);
      const near = new Set(voices.filter((voice) => voice.place === place.id && voice.minute >= view.minute - 1 && voice.speaker !== listenerId
        && voice.speaker !== speaker && spotDistance(voice.at, listenerAt) <= 5).map((voice) => voice.speaker)).size;
      const got = hear(
        { id, text, volume, speaker: nameOf(speaker), at },
        { id: listenerId, name: nameOf(listenerId), at: listenerAt, hearing: bodyHearing(spec?.senses), knows: (who) => who === nameOf(speaker) && ((spec?.knows ?? []).includes(speaker) || !listenerAt.outside) },
        crowdQuiet(place.setup.quiet, near), seed,
      );
      if (!got) continue;
      const handle = handles.get(listenerId) ?? "", first = (nameOf(listenerId).split(" ")[0] ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      const normText = got.text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      const named = (place.kind === "home" && (specs.get(speaker)?.age ?? 25) < 18 && (spec?.age ?? 25) >= 18 && /\b(?:mom|mama|dad|papa)\b/i.test(normText))
        || Boolean(first.length >= 2 && new RegExp("\\b" + first + "\\b", "i").test(normText));
      const called = got.band !== "gist" && (to === listenerId || new RegExp("@" + handle + "\\b", "i").test(got.text) || named);
      listener.heard.push({ ...got, line: id, minute: view.minute, place: place.id, called, read: false, ...(at.spot && { spot: at.spot }) });
      if (listener.heard.length > 120) listener.heard.splice(0, listener.heard.length - 120);
      log("heard", { agent: listenerId, line: id, band: got.band, text: got.text });
      heardBy.push(listenerId);
      heardDetails.push({ agent: listenerId, ...got, speaker: got.speaker ?? undefined });
      const awaited = listener.waitingFor && !/^\d{1,2}:\d{2}$/.test(listener.waitingFor) && got.text.toLowerCase().includes(listener.waitingFor.toLowerCase().replace(/^@/, ""));
      const sameRoom = !at.room || !listenerAt.room || at.room === listenerAt.room;
      if (called || awaited) { if (called) someoneCalled = true; options.wake(listenerId, called ? (got.text.includes("?") ? "called?" : "called") : "heard " + listener.waitingFor); }
      else if (got.band === "clear" || (got.band === "partial" && (sameRoom || got.text.includes("?")))) ambientWakes.push([listenerId, got.text.includes("?") ? "heard?" : "heard"]);
    }
    if (!someoneCalled) for (const [listenerId, why] of ambientWakes) options.wake(listenerId, why);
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
    if (!place) return [];
    return options.agents.filter((agent) => agent.id !== id && placeOf(agent.id) === place).map((agent) => {
      const other = of(agent.id), asleep = view.where(agent.id).sleeping;
      const offer = offers.find((entry) => entry.from === agent.id && entry.to === id);
      const base = other.spot ?? (other.outside ? "the door, outside" : roomOf(agent.id));
      const at = asleep ? (base ? base + ", asleep" : "asleep") : base;
      return { name: agent.name + " @" + handles.get(agent.id), staff: isStaff(agent.id, place), at, since: other.since, sitting: other.sitting, offers: offer && heldEntry(offer.item) };
    });
  }

  /** What `go` reaches: spots (and indoor home rooms) here, then every other place by name. */
  const goTargets = (id: string): { spots: string[]; places: string[]; lines: string[] } => {
    const here = placeOf(id);
    if (aboard(view.where(id).riding) || fixed(id)) return { spots: [], places: [], lines: [] };
    const bundleSpots = here ? here.setup.spots.map((spot) => spot.name).filter((name) => name !== of(id).spot) : [];
    const roomSpots = homeRoomExits(here?.kind, roomOf(id)).filter((room) => !bundleSpots.includes(room));
    return {
      spots: [...bundleSpots, ...roomSpots],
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
    const left0 = place ? left.filter((entry) => entry.place === place.id && (entry.spot ?? "") === (agent.spot ?? "")) : [];
    const targets = goTargets(id);
    return {
      time: view.time,
      place: place && { name: place.name, kind: place.label },
      walkingTo: where.riding && !aboard(where.riding) ? "the stop for the " + lineNameOf(transit(), where.riding.line)
        : where.moving ? options.places.find((entry) => entry.id === where.to)?.name : undefined,
      spot: agent.spot ?? (agent.outside ? "door, outside" : roomOf(id)),
      rules: [place?.setup.rules ?? "", cityRules(id, place?.id)].filter(Boolean).join("\n"),
      people: people(id),
      things: [
        ...(place?.setup.things.map((thing) => thingEntry(thing, isStaff(id, place))) ?? []),
        ...left0.map((entry) => heldEntry(entry.item) + " left here (take)"),
      ],
      holding: agent.items.map((item) => heldEntry(item, heldThings(id).find((thing) => thing.item === item)?.actions.map((action) => action.name))),
      reach: extra.reach,
      news: { heard: unread.length - (called ? 1 : 0), notices: signs.length, posts: extra.posts, messages: extra.messages, called: called && (called.speaker ?? called.who) + " said: “" + called.text + "”", notes: agent.notes },
      spots: targets.spots,
      places: targets.places,
      lines: targets.lines,
      leaveTo: place?.setup.space === "vehicle" ? (leavableStop(where.riding) && stopNameOf(transit(), where.riding?.line ?? "", leavableStop(where.riding) ?? ""))
        : place && place.setup.space !== "open" && !agent.outside && !fixed(id) ? "the street" : undefined,
      waiting: agent.waitingFor,
      ...(options.clothing && clothingWake(agent.clothes, view.weather, !place || place.setup.space === "open" || agent.outside)),
    };
  }

  /** The values a small model may pick for each verb field this turn: the decoding grammar's enums. */
  function targets(id: string): DecisionTargets {
    const place = placeOf(id);
    const agent = of(id);
    const go = goTargets(id);
    const things = place?.setup.things ?? [];
    const byThing: Record<string, string[]> = {};
    const everyone = options.agents.filter((other) => other.id !== id).slice(0, 8).map((other) => "@" + handles.get(other.id));
    const said = (actions: readonly ActionSetup[]): string[] => actions.flatMap((action) => actionChoices(action.name, everyone));
    for (const thing of things) {
      const open = said(thing.actions.filter((action) => action.who === "anyone" || isStaff(id, place as WorldPlace)));
      if (open.length) byThing[thing.label] = open;
    }
    for (const item of agent.items) if (item.use) byThing[item.label] = [item.use];
    for (const thing of heldThings(id)) byThing[thing.label] = said(thing.actions);
    const near = options.agents.filter((other) => other.id !== id && nextTo(id, other.id)).map((other) => "@" + handles.get(other.id));
    const cash = agent.items.find((item) => item.kind === "money");
    const handable = [...agent.items.filter((item) => item.kind !== "money").map((item) => item.label), ...(cash ? Array.from({ length: Math.min(cash.count, 20) }, (_, i) => cash.label + " " + (i + 1)) : [])];
    const takable = [
      ...offers.filter((offer) => offer.to === id).map((offer) => offer.item.kind === "money" ? offer.item.label + " " + offer.item.count : offer.item.label),
      ...left.filter((entry) => entry.place === place?.id && (entry.spot ?? "") === (agent.spot ?? "")).map((entry) => entry.item.label),
    ];
    const none = (values: string[]): string[] => (values.length ? [...new Set(values)] : ["none"]);
    return { fields: { "go.to": none([...go.spots, ...go.lines, ...go.places]), "use.thing": none(Object.keys(byThing)), "hand.item": none(handable), "hand.to": none(near), "take.item": none(takable) }, dependent: { "use.action": { on: "thing", options: byThing } } };
  }

  return {
    sleeping: (id: string) => view.where(id).sleeping,
    state, handles, record, places, log, of, nameOf, placeOf, roomOf, linesAt, nextTo, refusal,
    /** The stop a rider's vehicle stands at that it may get off at now, by name. */
    stopNow: (id: string): string | undefined => {
      const riding = view.where(id).riding;
      const stop = leavableStop(riding);
      return riding && stop ? stopNameOf(transit(), riding.line, stop) : undefined;
    },
    /** Whether an agent is on a line: just chose it, walks to its stop, waits there or rides. */
    onLine: (id: string): boolean => {
      const boarding = of(id).boarding;
      return view.where(id).riding !== undefined || (boarding !== undefined && view.minute - boarding < 10);
    },
    /** Follows the run's clock: a tick below the last one (a jump into the past) opens the run's next session, written
     * down at once as a `session` entry. The first call picks up a restored record's sessions and last tick. */
    clock: (tick: number): void => {
      if (clockAt === undefined) {
        sessions = record.filter((entry) => entry.kind === "session").length;
        clockAt = record.findLast((entry) => entry.kind !== "opening")?.tick;
      }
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
