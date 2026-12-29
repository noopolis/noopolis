// The eight verbs of Daimon's world verb contract (daimon.world-verbs.v1): read, say, go, leave, wait, use, hand, take.
// Daimon owns their names, argument shapes and descriptions, the same every turn for every agent; this file is the
// browser world's port behind them. Only the targets change, and they live in the wake text, not in the schemas.
// Out of reach is an answer, not a missing tool: a verb that cannot happen says why in plain words.
import { findItem, isVolume, MOLTNET, networkName, readItemRef, reachableNetworks, removeItem, type NetworkReach, type NetworkSpec } from "@noopolis/model";
import type { AgentTool, MoltnetTransport, SocietyModule } from "./society-payload.ts";
import type { HeardDetail, World } from "./society-world.ts";
import { networkRoom } from "./society-networks.ts";
import { parseCompanionGo } from "./society-companions.ts";
import { homeRoomOf, resolveHomeRoom } from "./society-home-rooms.ts";
import { basketTotal, collectHold, holdsForAgent, inspectShopSection, pickShelfItem, resolveShopSection, returnBasketItem } from "./society-shop-browse.ts";
import { useThing } from "./society-use.ts";

export const VERBS = ["read", "say", "go", "leave", "wait", "use", "hand", "take"] as const;
export type Verb = (typeof VERBS)[number];

export interface VerbOptions {
  mind: Pick<SocietyModule, "Type" | "createWorldVerbSpecs" | "WORLD_VERB_SCHEMAS">;
  world: World;
  transport: Pick<MoltnetTransport, "send" | "roomMessages">;
  networks: readonly NetworkSpec[];
  /** The private room two agents' phones share. */
  phoneRoom: (a: string, b: string) => string;
  /** The agent walks or rides to a place, maybe with someone. A string it returns is what the agent is told. */
  goPlace: (agent: string, place: string, companionIds?: string | readonly string[]) => unknown;
  /** Where following someone leads, when they are about to leave or on their way. */
  followTarget?: (companionId: string) => string | undefined;
  /** The agent walks to the stop serving where it stands and boards the line there. */
  board: (agent: string, line: string, name: string) => void;
  /** Gets a rider off at the next stop, or at the stop serving place `to`. */
  leave: (agent: string, stop: string, to?: string) => void;
  /** A line for the run log: "hands cash 4 to Max". */
  acted: (agent: string, text: string) => void;
  /** A line said aloud: the city's speech bubble and its one line in the run log, how and at which spot it was said. */
  said: (agent: string, place: string, text: string, manner?: SaidManner, heardDetails?: readonly HeardDetail[]) => void;
  wake: (agent: string, why: string) => void;
  /** Optional hooks when an agent phones, offers an item, moves indoor spots, inspects a shelf, or goes stale. */
  phoned?: (from: string, to: string, text: string) => void;
  handed?: (from: string, to: string, item: string) => void;
  onSpot?: (agent: string, place: string, room: string) => void;
  onInspect?: (agent: string, memoryLine: string) => void;
  onShopSense?: (agent: string, placeName: string, sectionName: string, stocked: readonly string[], empty: readonly string[], moved: readonly { label: string; category: string; from: string }[]) => void;
  onUse?: (agent: string, thing: string, action: string) => void;
  onBlocked?: (agent: string, reason: string) => void;
  onSleep?: (agent: string, nap: boolean) => string;
  onCaffeine?: (agent: string) => void;
  onPhoneArouse?: (from: string, to: string) => void;
  staleSay?: (agent: string) => string | undefined;
}

/** How a line was said aloud: its volume as a verb and the spot the speaker stands at. */
export interface SaidManner { verb: "says" | "shouts" | "whispers"; spot?: string }

export type VerbTool = AgentTool & { label: string; description: string; parameters: unknown };
type Handler = (params: Record<string, string>) => Promise<string> | string;
const str = (params: object, key: string): string => {
  const value: unknown = (params as Record<string, unknown>)[key];
  return typeof value === "string" ? value.trim() : "";
};
const READ = 8;
/** What a body fixed at its post is told when it tries to walk. */
const fixedHere = (place: string | undefined): string =>
  "You are built in at your post" + (place ? " in " + place : "") + " and cannot walk or step out. Call someone over instead.";

/** Pi validates tool arguments with TypeBox: the contract's plain JSON Schema, rebuilt with the payload's own Type. */
function typeboxOf(T: SocietyModule["Type"], schema: { properties?: Record<string, object>; required?: string[] }): unknown {
  const required = new Set(schema.required ?? []);
  const properties = Object.fromEntries(Object.entries(schema.properties ?? {}).map(([name, property]) => {
    const options: Record<string, unknown> = { ...property };
    delete options["type"];
    return [name, required.has(name) ? T.String(options) : T.Optional(T.String(options))];
  }));
  return T.Object(properties, { additionalProperties: false });
}

/** The eight verbs for one agent. Their schemas never change; the world decides what each call reaches. */
export function verbTools(options: VerbOptions, agentId: string): VerbTool[] {
  const { world, transport } = options;
  const token = { token: agentId + "-token" };
  const me = () => world.of(agentId);
  const reach = (): NetworkReach[] => reachableNetworks(options.networks, { id: agentId, items: me().items }, world.placeOf(agentId) ? { place: world.placeOf(agentId)?.id, moving: false } : { moving: true });
  const who = world.who;
  const roomLines = async (room: string, from: number): Promise<{ lines: string[]; total: number }> => {
    const page = await transport.roomMessages(room, { limit: 200 }, token);
    const lines = page.messages.map((m) => (m.from?.id ? world.nameOf(m.from.id) : "Someone") + ": “" + m.parts.map((part) => part.text ?? "").join("") + "”");
    return { lines: lines.slice(from), total: lines.length };
  };
  const read: Handler = async (params) => {
      const from = str(params, "from").toLowerCase();
      const agent = me();
      const out: string[] = [];
      if (!from || from === "here") {
        const lines = from ? agent.heard.slice(-READ) : agent.heard.filter((line) => !line.read);
        for (const line of lines) line.read = true;
        const heard = world.digest(lines);
        if (heard.length) { out.push("Heard:", ...heard.map((line) => "- " + line)); options.acted(agentId, "reads what it heard: " + heard.join(" ")); }
      }
      if (!from || from === "signs") {
        const signs = world.signsInSight(agentId).filter((sign) => from || !agent.seenSigns.has(sign));
        for (const sign of signs) agent.seenSigns.add(sign);
        if (signs.length) out.push("Signs:", ...signs.map((sign) => "- " + sign));
      }
      for (const net of reach()) {
        if (from && from !== net.name.toLowerCase() && from !== networkName(net).toLowerCase() && from !== net.id) continue;
        const cursor = world.cursor(agentId, networkRoom(net.id));
        const { lines, total } = await roomLines(networkRoom(net.id), from ? Math.max(0, cursor - READ) : cursor);
        world.setCursor(agentId, networkRoom(net.id), total);
        if (lines.length) { out.push("On " + networkName(net) + ":", ...lines.slice(-READ).map((line) => "- " + line)); options.acted(agentId, "reads " + networkName(net) + ": " + (lines.at(-1) ?? "")); }
      }
      if (!from || from === "phone") {
        for (const other of world.state.keys()) {
          if (other === agentId) continue;
          const room = options.phoneRoom(agentId, other);
          const cursor = world.cursor(agentId, room);
          const { lines, total } = await roomLines(room, from ? Math.max(0, cursor - READ) : cursor);
          world.setCursor(agentId, room, total);
          const theirs = lines.filter((line) => !line.startsWith(world.nameOf(agentId) + ":"));
          if (theirs.length) out.push("To your phone, on " + MOLTNET + ":", ...theirs.map((line) => "- " + line));
        }
      }
      return out.length ? out.join("\n") : from ? "Nothing in " + from + "." : "Nothing new.";
    };

  const say: Handler = async (params) => {
      if (world.sleeping(agentId)) return "You are asleep.";
      const on = str(params, "on").toLowerCase();
      if (!on) { const stale = options.staleSay?.(agentId); if (stale) return stale; }
      const said = str(params, "text");
      if (!said) return "Say something: text is empty.";
      const toName = str(params, "to");
      const to = toName ? who(toName) : undefined;
      if (toName && !to) return "Nobody called " + toName + " in this city.";
      if (on === "phone") {
        if (!me().items.some((item) => /phone/i.test(item.label))) return "You have no phone.";
        if (!to) return "Say who the message is for: to, an @name.";
        await transport.send({ from: { type: "agent", id: agentId }, target: { kind: "room", room_id: options.phoneRoom(agentId, to) }, parts: [{ kind: "text", text: said }] }, token);
        world.log("phone", { agent: agentId, to, text: said });
        options.acted(agentId, "texts " + world.nameOf(to) + ": “" + said + "”");
        options.onPhoneArouse?.(agentId, to);
        options.wake(to, "a message");
        options.phoned?.(agentId, to, said);
        return "Sent to " + world.nameOf(to) + " on " + MOLTNET + ".";
      }
      if (on) {
        const nets = reach();
        const net = nets.find((n) => n.name.toLowerCase() === on || networkName(n).toLowerCase() === on || n.id === on);
        if (!net) return "You do not reach " + on + " from here. You reach: " + (nets.map(networkName).join(", ") || "no network") + ".";
        await transport.send({ from: { type: "agent", id: agentId }, target: { kind: "room", room_id: networkRoom(net.id) }, parts: [{ kind: "text", text: said }] }, token);
        world.log("post", { agent: agentId, network: net.id, text: said });
        options.acted(agentId, "posts on " + networkName(net) + ": “" + said + "”");
        return "Posted on " + networkName(net) + ".";
      }
      const place = world.placeOf(agentId);
      const near = !place ? world.passingNear(agentId) : [];
      if (!place && !near.length) return "You are on the move. Say it when you get there, or send it on " + MOLTNET + " with on: phone.";
      const volume = isVolume(str(params, "volume")) ? str(params, "volume") as "whisper" | "normal" | "shout" : "normal";
      const { heardBy, heardDetails, passingWhere } = world.speak(agentId, said, volume, to);
      const spot = place ? me().spot : passingWhere;
      options.said(agentId, place?.id ?? ("passing:" + (passingWhere ?? "street")), said, { verb: volume === "normal" ? "says" : volume === "shout" ? "shouts" : "whispers", ...(spot && { spot }) }, heardDetails);
      return heardBy.length ? "Said aloud. Within earshot: " + heardBy.map(world.nameOf).join(", ") + "." : "Said aloud. Nobody is close enough to hear.";
    };

  const go: Handler = (params) => {
      const asked = parseCompanionGo(str(params, "to"), who), to = asked.placeQuery;
      const companionIds = (asked.companionIds ?? []).filter((id) => id !== agentId), [companionId] = companionIds;
      const names = (ids: readonly string[]): string => ids.map(world.nameOf).join(" and ");
      const place = world.placeOf(agentId);
      if (world.fixed(agentId)) return fixedHere(place?.name);
      const followId = to ? undefined : companionIds.map((id) => options.followTarget?.(id) ?? world.walkingTo(id)).find(Boolean);
      const followed = followId ? world.places.get(followId) ?? world.places.get(followId.split("/")[0] ?? "") : undefined;
      if (companionId && !to && !followed) {
        const near = companionIds.filter((id) => {
          const theirs = world.placeOf(id);
          return place && theirs && (theirs === place || (place.building && place.building === theirs.building));
        });
        if (!near.length) return names(companionIds) + (companionIds.length > 1 ? " are" : " is") + " not heading anywhere from here right now.";
        me().waitingFor = near.map((id) => "@" + (world.handles.get(id) ?? id)).join(" and ");
        world.log("wait", { agent: agentId, for: me().waitingFor });
        return "You wait by the door to walk with " + names(near) + ".";
      }
      const target = world.find([...world.places.values()].map((entry) => entry.name), to) ?? [...world.places.values()].find((entry) => entry.id === to)?.name;
      const dest = followed ?? [...world.places.values()].find((entry) => entry.name === target);
      if (place?.setup.space === "vehicle" && !dest) return "You are on the " + place.name + ". Name a place to get off for, or leave at a stop.";
      if (dest && dest !== place && (place?.setup.space === "vehicle" || world.onLine(agentId))) {
        // The live run holds the leave until the vehicle stands at a stop serving that place.
        options.leave(agentId, "the stop for " + dest.name, dest.id);
        world.log("leave", { agent: agentId, to: dest.id });
        return "You ride on and get off at the stop for " + dest.name + ".";
      }
      const line = world.linesAt(agentId).find((entry) => entry.name === world.find(world.linesAt(agentId).map((known) => known.name), to));
      if (line) {
        options.board(agentId, line.line, line.name);
        me().boarding = world.minute();
        world.log("board", { agent: agentId, line: line.line });
        return "You walk to the stop for the " + line.name + " and wait for it.";
      }
      const shop = world.shopFloor(place);
      const section = place && shop && !followed ? resolveShopSection(shop, to) : undefined;
      if (place && shop && section) {
        const agent = me();
        Object.assign(agent, { spot: section.name, since: world.time(), outside: false, sitting: false });
        world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
        world.log("spot", { agent: agentId, place: place.id, spot: section.name });
        options.onSpot?.(agentId, place.id, section.name);
        options.acted(agentId, "walks to " + section.name);
        const present = [...world.state.keys()].filter((other) => other !== agentId && !world.sleeping(other) && world.placeOf(other) === place && (world.of(other).spot ?? "").toLowerCase() === section.name.toLowerCase());
        for (const other of present) options.wake(other, "entered aisle");
        const view = inspectShopSection(place.name, section, world.minute());
        if (!world.isStaff(agentId, place) && section.id !== "checkout") {
          if (view.moved.length || view.empty.length) {
            const facts = view.moved.map((m) => m.label + " moved from " + m.from);
            if (view.empty.length) facts.push("out of stock: " + view.empty.join(", "));
            options.onInspect?.(agentId, place.name + ", " + section.name + " — " + facts.join("; ") + ".");
          }
          options.onShopSense?.(agentId, place.name, section.name, view.stocked, view.empty, view.moved);
        }
        options.wake(agentId, "browsing");
        return "You walk to " + section.name + ". " + view.text + (present.length ? " Here: " + present.map(world.nameOf).join(", ") + "." : "");
      }
      const homeRoom = place?.kind === "home" && !followed ? resolveHomeRoom(to) : undefined;
      if (place && homeRoom) {
        const agent = me();
        if (world.roomOf(agentId) === homeRoom && !agent.outside && agent.spot !== "doorway") return "You are already in the " + homeRoom + ".";
        if (homeRoom === "bathroom") {
          const occupant = [...world.state.keys()].find((other) => other !== agentId && !world.sleeping(other) && world.placeOf(other) === place && world.roomOf(other) === "bathroom");
          if (occupant) { options.onBlocked?.(agentId, "bathroom door shut"); return "The bathroom door is shut — " + world.nameOf(occupant) + " is inside."; }
        }
        Object.assign(agent, { spot: homeRoom, since: world.time(), outside: false, sitting: false });
        world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
        world.log("spot", { agent: agentId, place: place.id, spot: homeRoom });
        options.onSpot?.(agentId, place.id, homeRoom);
        options.acted(agentId, "walks into the " + homeRoom);
        const present = [...world.state.keys()].filter((other) => other !== agentId && world.placeOf(other) === place && world.roomOf(other) === homeRoom);
        for (const other of present) if (!world.sleeping(other)) options.wake(other, "entered room");
        options.wake(agentId, "moved room");
        const here = present.map((other) => world.nameOf(other) + (world.sleeping(other) ? " (asleep)" : ""));
        return "You walk into the " + homeRoom + "." + (here.length ? " Here: " + here.join(", ") + "." : " Nobody else is in here.");
      }
      const spot = place && !followed && world.find(place.setup.spots.map((entry) => entry.name), to);
      if (place && spot) {
        const agent = me();
        if (agent.spot === spot && !agent.outside) return "You are already at the " + spot + ".";
        const outside = place.setup.spots.find((entry) => entry.name === spot)?.outside === true;
        Object.assign(agent, { spot, since: world.time(), outside, sitting: false });
        world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
        world.log("spot", { agent: agentId, place: place.id, spot });
        if (place.kind === "home") options.onSpot?.(agentId, place.id, homeRoomOf("home", spot) ?? spot);
        options.acted(agentId, "goes to the " + spot);
        return "You are at the " + spot + ".";
      }
      if (dest) {
        if (place === dest) return "You are already at " + dest.name + ". Pick a spot here, or another place.";
        if (world.walkingTo(agentId) === dest.id) return "You are already on your way to " + dest.name + ".";
        const unpaid = place && world.shopFloor(place) ? basketTotal(world.shopFloor(place)!, agentId) : 0;
        if (unpaid > 0) return "You still have unpaid items in your basket ($" + unpaid + "). Pay at checkout or put them back on a shelf first.";
        const refused = world.refusal(agentId, dest.id);
        if (refused) return refused;
        const note = options.goPlace(agentId, dest.id, companionIds);
        world.log("go", { agent: agentId, place: dest.id, ...(companionId && { with: companionIds.length > 1 ? companionIds : companionId }) });
        return typeof note === "string" ? note : "On the way to " + dest.name + (followed && companionId ? " with " + names(companionIds) : "") + ".";
      }
      return "No place or spot called " + to + ". Look under Exits for where you can go.";
    };

  const leave: Handler = () => {
      const place = world.placeOf(agentId);
      if (world.fixed(agentId)) return fixedHere(place?.name);
      if (!place) return "You are on the move. Leave once you are inside a place or aboard.";
      if (place.setup.space === "vehicle") {
        const stop = world.stopNow(agentId);
        world.log("leave", { agent: agentId, place: place.id, stop });
        // The live run holds the leave until the vehicle stands at a stop that leads somewhere.
        options.leave(agentId, stop ?? "the next stop");
        return "You get off at " + (stop ?? "the next stop") + ".";
      }
      if (place.setup.space === "open" || me().outside) return "You are already outside.";
      const unpaid = world.shopFloor(place) ? basketTotal(world.shopFloor(place)!, agentId) : 0;
      if (unpaid > 0) return "You still have unpaid items in your basket ($" + unpaid + "). Pay at checkout or put them back on a shelf first.";
      Object.assign(me(), { spot: undefined, since: world.time(), outside: true, sitting: false });
      world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
      world.log("leave", { agent: agentId, place: place.id });
      options.acted(agentId, "steps out of " + place.name);
      options.wake(agentId, "moved room");
      return "You step out of " + place.name + " onto the street.";
    };

  const wait: Handler = (params) => {
      const until = str(params, "for");
      me().waitingFor = until || undefined;
      world.log("wait", { agent: agentId, for: until });
      return until ? "You wait for " + until + "." : "You wait.";
    };

  const use: Handler = (params) => {
    const thing = str(params, "thing"), action = str(params, "action");
    const out = useThing(world, agentId, thing, action, options.acted, { onSleep: options.onSleep, onCaffeine: options.onCaffeine });
    if (/^You (?!aren't )/.test(out)) {
      options.onUse?.(agentId, thing, action);
      if (/^You (?:wash|brush|take shower)/i.test(out)) options.wake(agentId, "finished task");
      else if (/^You put reserved /i.test(out)) options.wake(agentId, "browsing");
    } else if (/^Paid \$/.test(out)) options.wake(agentId, "finished checkout");
    return out;
  };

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
      const held = findItem(me().items, ref.label);
      if (!held || held.count < ref.count) return "You do not hold " + str(params, "item") + ".";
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
      const offer = world.offers.find((entry) => entry.to === agentId && findItem([entry.item], want) && world.nextTo(entry.from, agentId));
      if (offer) {
        const giver = world.of(offer.from);
        if (!findItem(giver.items, offer.item.label)) return world.nameOf(offer.from) + " no longer holds it.";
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
      const lying = world.left.find((entry) => entry.place === place?.id && (entry.spot ?? "") === (me().spot ?? "") && findItem([entry.item], want));
      if (!lying) return "Nothing like that is held out to you or left where you stand.";
      world.left = world.left.filter((entry) => entry !== lying);
      world.addItem(agentId, lying.item);
      world.log("take", { agent: agentId, item: lying.item.label, place: lying.place, spot: lying.spot });
      options.acted(agentId, "takes the " + lying.item.label + (lying.spot ? " from the " + lying.spot : ""));
      return "You take the " + lying.item.label + ".";
    };

  const handlers: Record<Verb, Handler> = { read, say, go, leave, wait, use, hand, take };
  const port = {
    async act(call: { verb: Verb } & Record<string, string>): Promise<{ text: string }> {
      const { verb, ...params } = call;
      const result = await handlers[verb](params);
      world.log("verb", { agent: agentId, verb, params, result });
      return { text: result };
    },
  };
  return options.mind.createWorldVerbSpecs({ port }).map((spec) => ({
    name: spec.name, label: spec.label, description: spec.description,
    parameters: typeboxOf(options.mind.Type, options.mind.WORLD_VERB_SCHEMAS[spec.name]),
    execute: (id, params) => spec.execute(id, params),
  }));
}
