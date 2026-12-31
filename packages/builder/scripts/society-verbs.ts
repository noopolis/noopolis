import { movedThisDecision, offeredThisDecision } from "./society-choice-history.ts";
import { nextDayWait } from "./society-wait-clock.ts";
import { entryObservation } from "./society-room-contacts.ts";
// The eight verbs of Daimon's world verb contract (daimon.world-verbs.v1): read, say, go, leave, wait, use, hand, take.
// Daimon owns their names, argument shapes and descriptions, the same every turn for every agent; this file is the
// browser world's port behind them. Only the targets change, and they live in the wake text, not in the schemas.
// Out of reach is an answer, not a missing tool: a verb that cannot happen says why in plain words.
import { isVolume, MOLTNET, networkName, reachableNetworks, type NetworkReach, type NetworkSpec } from "@noopolis/model";
import type { AgentTool, MoltnetTransport, SocietyModule } from "./society-payload.ts";
import type { HeardDetail, World } from "./society-world.ts";
import { networkRoom } from "./society-networks.ts";
import { parseCompanionGo } from "./society-companions.ts";
import { homeRoomOf, resolveHomeRoom, ROOM_WALK_SECONDS, UNAVAILABLE_DURING_ROOM_WALK, walkingSecondsLeft } from "./society-home-rooms.ts";
import { basketTotal, inspectShopSection, resolveShopSection } from "./society-shop-browse.ts";
import { speechFeedback } from "./society-continuity.ts";
import { outcomeOf, REVIEW_SPEECH, type Verb } from "./society-turn-evidence.ts";
import { hasPhone, receiveTexts, sendText, TEXT_ONLY, type ComposeText, type TextObserver } from "./society-phone.ts";
import { handoffTools } from "./society-handoff.ts";
import { useThing, type UseHooks } from "./society-use.ts";

export { VERBS, type Verb } from "./society-turn-evidence.ts";

export interface VerbOptions extends UseHooks {
  /** One model response can request several tools before any result is known. */
  modelRound?: () => number;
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
  compose?: ComposeText;
  phoned?: TextObserver;
  sawText?: TextObserver;
  handed?: (from: string, to: string, item: string) => void;
  onSpot?: (agent: string, place: string, room: string) => void;
  onInspect?: (agent: string, memoryLine: string) => void;
  onShopSense?: (agent: string, placeName: string, sectionName: string, stocked: readonly string[], empty: readonly string[], moved: readonly { label: string; category: string; from: string }[]) => void;
  onUse?: (agent: string, thing: string, action: string) => void;
  onBlocked?: (agent: string, reason: string) => void;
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
  const read = async (params: Record<string, string>, readId: string, stage: (present: () => void) => void) => {
      const from = str(params, "from").toLowerCase(), networks = reach();
      const matches = (net: NetworkReach) => [net.name, networkName(net), net.id].some(n => n.toLowerCase() === from);
      if (from === "phone" && !hasPhone(world, agentId)) return { readStatus: "unavailable", result: "You have no phone." };
      if (from && !["here", "signs", "phone"].includes(from) && !networks.some(matches)) {
        const sources = ["here (recent speech)", "signs", ...(hasPhone(world, agentId) ? ["phone"] : []), ...networks.map(networkName)];
        return { readStatus: "unavailable", result: "No such source within reach. You can read " + sources.join(", ") + "." };
      }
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
      for (const net of networks) {
        if (from && !matches(net)) continue;
        const cursor = world.cursor(agentId, networkRoom(net.id));
        const { lines, total } = await roomLines(networkRoom(net.id), from ? Math.max(0, cursor - READ) : cursor);
        world.setCursor(agentId, networkRoom(net.id), total);
        if (lines.length) { out.push("On " + networkName(net) + ":", ...lines.slice(-READ).map((line) => "- " + line)); options.acted(agentId, "reads " + networkName(net) + ": " + (lines.at(-1) ?? "")); }
      }
      if (!from || from === "phone") {
        const theirs = await receiveTexts(world, transport, agentId, {
          room: options.phoneRoom, via: "read", readId, stage, onNew: options.sawText, history: from ? READ : 0,
        });
        if (theirs.length) out.push("To your phone, on " + MOLTNET + ":", ...theirs.map((line) => "- " + line));
      }
      return { readStatus: out.length ? "content" : "empty", result: out.length ? out.join("\n") : from ? "Nothing in " + from + "." : "Nothing new." };
    };

  const say: Handler = async (params) => {
      const on = str(params, "on").toLowerCase();
      if (!on) { const stale = options.staleSay?.(agentId); if (stale) return stale; }
      const said = str(params, "text");
      if (!said) return "Say something: text is empty.";
      const toName = str(params, "to");
      const to = toName ? who(toName) : undefined;
      if (toName && !to) return "Nobody called " + toName + " in this city.";
      if (on === "phone") {
        if (!hasPhone(world, agentId)) return "You have no phone.";
        if (!to) return "Say who the message is for: to, an @name.";
        const send = async (draftId?: string) => {
          await sendText(world, agentId, to, said, () => transport.send({ from: { type: "agent", id: agentId },
            target: { kind: "room", room_id: options.phoneRoom(agentId, to) }, parts: [{ kind: "text", text: said }] }, token), draftId);
          options.acted(agentId, "texts " + world.nameOf(to) + ": “" + said + "”");
          if (hasPhone(world, to)) {
            options.onPhoneArouse?.(agentId, to);
            options.wake(to, "a message");
          }
          options.phoned?.(agentId, to, said);
        };
        if (options.compose) return options.compose(agentId, to, said, send);
        await send();
        return "Sent to " + world.nameOf(to) + " on " + MOLTNET + TEXT_ONLY + ".";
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
      const { heardDetails, passingWhere } = world.speak(agentId, said, volume, to);
      const spot = place ? me().spot : passingWhere;
      options.said(agentId, place?.id ?? ("passing:" + (passingWhere ?? "street")), said, { verb: volume === "normal" ? "says" : volume === "shout" ? "shouts" : "whispers", ...(spot && { spot }) }, heardDetails);
      return speechFeedback(world, agentId, volume);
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
      const priorRoom = world.roomOf(agentId);
      const homeRoom = place?.kind === "home" && !followed ? resolveHomeRoom(to) : undefined;
      const sameRoomSpot = homeRoom && homeRoom === world.zoneOf(agentId)
        ? place?.setup.spots.find(s => !s.outside && s.name.toLowerCase() === to.trim().toLowerCase() && homeRoomOf("home", s.name) === homeRoom) : undefined;
      if (place && homeRoom && !sameRoomSpot) {
        const agent = me();
        if (world.zoneOf(agentId) === homeRoom && !agent.outside && agent.spot !== "doorway") return "You are already in the " + homeRoom + ".";
        const blocked = homeRoom === "bathroom" && world.bathroomRefusal(agentId);
        if (blocked) return blocked;
        world.roomWalks.set(agentId, world.seconds());
        Object.assign(agent, { spot: homeRoom, since: world.time(), outside: false, sitting: false });
        world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
        world.log("spot", { agent: agentId, place: place.id, spot: homeRoom, room: world.roomOf(agentId), durationSec: ROOM_WALK_SECONDS,
          ...entryObservation(world, agentId, priorRoom) });
        options.onSpot?.(agentId, place.id, homeRoom);
        options.acted(agentId, "walks into the " + homeRoom);
        const present = [...world.state.keys()].filter((other) => other !== agentId && world.placeOf(other) === place && world.zoneOf(other) === homeRoom);
        for (const other of present) if (!world.sleeping(other)) options.wake(other, "entered room");
        const here = present.map((other) => world.nameOf(other) + (world.sleeping(other) ? " (asleep)" : ""));
        return "You walk into the " + homeRoom + "." + (here.length ? " Here: " + here.join(", ") + "." : " Nobody else is in here.");
      }
      const spot = sameRoomSpot?.name ?? (place && !followed && world.find(place.setup.spots.map((entry) => entry.name), to));
      if (place && spot) {
        const agent = me();
        if (agent.spot === spot && !agent.outside) return "You are already at the " + spot + ".";
        const zone = homeRoomOf(place.kind, spot);
        const changedRoom = zone && zone !== world.zoneOf(agentId);
        if (changedRoom) {
          const blocked = zone === "bathroom" && world.bathroomRefusal(agentId);
          if (blocked) return blocked;
          world.roomWalks.set(agentId, world.seconds());
        }
        const outside = place.setup.spots.find((entry) => entry.name === spot)?.outside === true;
        Object.assign(agent, { spot, since: world.time(), outside, sitting: false });
        world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
        const room = world.roomOf(agentId);
        world.log("spot", { agent: agentId, place: place.id, spot, ...(room && { room }), ...(changedRoom && { durationSec: ROOM_WALK_SECONDS }), ...entryObservation(world, agentId, priorRoom) });
        options.onSpot?.(agentId, place.id, world.zoneOf(agentId) ?? spot);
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
        world.log("go", { agent: agentId, requested: true, place: dest.id, ...(companionId && { with: companionIds.length > 1 ? companionIds : companionId }) });
        return typeof note === "string" ? note : "On the way to " + dest.name + (followed && companionId ? " with " + names(companionIds) : "") + ".";
      }
      // The exits list names the street. Use the same exit checks as an explicit leave.
      if (!companionId && /^(?:the )?street$/i.test(to.trim())) return leave({});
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
      Object.assign(me(), { spot: "outside", since: world.time(), outside: true, sitting: false });
      world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
      world.log("leave", { agent: agentId, place: place.id });
      world.log("spot", { agent: agentId, place: place.id, spot: "outside", room: "outside" });
      options.onSpot?.(agentId, place.id, "outside");
      options.acted(agentId, "steps out of " + place.name);
      return "You step out of " + place.name + " onto the street.";
    };

  const wait: Handler = (params) => {
      const until = str(params, "for");
      world.waitFor(agentId, until);
      world.log("wait", { agent: agentId, for: until });
      if (until && nextDayWait(me(), world.minute())) return "You wait until " + until + " tomorrow.";
      return until ? "You wait for " + until + "." : "You wait.";
    };

  const use = (params: Record<string, string>): string => {
    const thing = str(params, "thing"), action = str(params, "action");
    const start = world.record.length;
    const out = useThing(world, agentId, thing, action, options.acted, options);
    const used = world.record.slice(start).find(e => e.kind === "used" && e.agent === agentId);
    if (used && (!used.taskId || used.action === "drink")) {
      options.onUse?.(agentId, String(used.thing ?? used.item ?? thing), String(used.action ?? action));
      if (!options.onHomeAction && /^You (?:wash|brush|take shower)/i.test(out)) options.wake(agentId, "finished task");

    } else if (/^You put reserved /i.test(out)) options.wake(agentId, "browsing");
    else if (/^Paid \$/.test(out)) options.wake(agentId, "finished checkout");
    return out;
  };

  const { hand, take } = handoffTools(options, agentId, str, () => use({ thing: "kettle", action: "pour cup" }));
  const handlers: Record<Exclude<Verb, "read">, Handler> = { say, go, leave, wait, use, hand, take };
  // Model providers may dispatch one batch in parallel. Keep each result bound to its own effects.
  let failedRound: number | undefined;
  const act = async (call: { verb: Verb } & Record<string, string>): Promise<{ text: string }> => {
      const { verb, ...params } = call;
      const round = options.modelRound?.();
      const place = world.placeOf(agentId)?.id, room = world.roomOf(agentId), spot = me().spot;
      // The previous command in this batch can have put the actor to bed.
      // Reject the attempt without a new wake or a false successful read.
      if (world.sleeping(agentId)) {
        const result = "You are asleep.";
        world.log("verb", { agent: agentId, verb, params, result, ok: false, place, room, spot, ...(round !== undefined && { round }) });
        return { text: result };
      }
      // Only defer precomposed speech in the very same response. A later response has seen the
      // outcome and can acknowledge it, joke about it, change plans or say exactly the same thing.
      if (verb === "say" && round !== undefined && round === failedRound) {
        world.log("reconsider", { agent: agentId, round });
        return { text: REVIEW_SPEECH };
      }
      const start = world.record.length;
      const staged: (() => void)[] = [], readId = "inbox-" + agentId + "-" + start;
      const approaching = walkingSecondsLeft(world, agentId) > 0 && UNAVAILABLE_DURING_ROOM_WALK.includes(verb);
      const moving = verb === "go" || verb === "leave", tick = world.currentTick() ?? 0;
      const moved = moving && movedThisDecision(world.record, agentId, tick);
      const offering = moving && offeredThisDecision(world.record, agentId, tick, world.offers, world.of(agentId).items).length;
      const { result, readStatus } = verb === "read" ? await read(params, readId, show => staged.push(show))
        : { result: approaching ? "You are still walking to the " + spot + "."
          : offering ? "You are holding out an item. You can move on your next turn."
          : moved ? "You just moved. Choose another destination on your next turn." : await handlers[verb](params), readStatus: undefined };
      // A later mailbox can fail or answer on another tick. Commit first displays with the result.
      for (const show of staged) show();
      const effects = world.record.slice(start).filter(e => e.agent === agentId);
      const ok = outcomeOf(verb, effects, readStatus);
      if (!ok && ["hand", "take", "use", "go", "leave"].includes(verb)) failedRound = round;
      if (effects.some(e => ["spot", "go", "board", "leave", "sleep"].includes(e.kind))) {
        world.speech.advance();
        options.interruptTask?.(agentId, "moved or went to sleep");
        // Register the arrival after the old work stops suppressing ordinary attention.
        if (effects.some(e => e.kind === "spot" && (e.durationSec || e.spot === "outside"))) options.wake(agentId, "moved room");
      }
      if (!ok && !/^You are already|^You wait/.test(result)) options.onBlocked?.(agentId, verb + ": " + result);
      const waited = verb === "go" && ok && effects.some(e => e.kind === "wait") && !effects.some(e => ["spot", "go", "board", "leave"].includes(e.kind));
      world.log("verb", { agent: agentId, verb, params, result, ok, ...(waited && { effect: "wait" }), ...(readStatus && { readStatus, readId }), place, room, spot, ...(round !== undefined && { round }) });
      return { text: result };
  };
  let tail = Promise.resolve();
  const port = {
    act(call: { verb: Verb } & Record<string, string>) {
      const result = tail.then(() => act(call));
      tail = result.then(() => undefined, () => undefined);
      return result;
    },
  };
  return options.mind.createWorldVerbSpecs({ port }).map((spec) => ({
    name: spec.name, label: spec.label, description: spec.description,
    parameters: typeboxOf(options.mind.Type, options.mind.WORLD_VERB_SCHEMAS[spec.name]),
    execute: (id, params) => spec.execute(id, params),
  }));
}
