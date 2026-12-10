// The eight verbs of Daimon's world verb contract (daimon.world-verbs.v1): read, say, go, leave, wait, use, hand, take.
// Daimon owns their names, argument shapes and descriptions, the same every turn for every agent; this file is the
// browser world's port behind them. Only the targets change, and they live in the wake text, not in the schemas.
// Out of reach is an answer, not a missing tool: a verb that cannot happen says why in plain words.
import { findItem, hasNeeds, isVolume, readItemRef, reachableNetworks, removeItem, type Item, type NetworkReach, type NetworkSpec } from "@noopolis/model";
import type { AgentTool, MoltnetTransport, SocietyModule } from "./society-payload.ts";
import type { World } from "./society-world.ts";
import { networkRoom } from "./society-networks.ts";

export const VERBS = ["read", "say", "go", "leave", "wait", "use", "hand", "take"] as const;
export type Verb = (typeof VERBS)[number];

export interface VerbOptions {
  mind: Pick<SocietyModule, "Type" | "createWorldVerbSpecs" | "WORLD_VERB_SCHEMAS">;
  world: World;
  transport: Pick<MoltnetTransport, "send" | "roomMessages">;
  networks: readonly NetworkSpec[];
  /** The private room two agents' phones share. */
  phoneRoom: (a: string, b: string) => string;
  /** The agent walks or rides to a place. */
  goPlace: (agent: string, place: string) => void;
  /** The agent walks to the stop serving where it stands and boards the line there. */
  board: (agent: string, line: string, name: string) => void;
  /** The agent gets off its vehicle at the stop it stands at. */
  /** Gets a rider off at the next stop, or at the stop serving place `to`. */
  leave: (agent: string, stop: string, to?: string) => void;
  /** A line for the run log: "hands cash 4 to Max". */
  acted: (agent: string, text: string) => void;
  /** A line said aloud, for the city's speech bubbles. */
  said: (agent: string, place: string, text: string) => void;
  wake: (agent: string, why: string) => void;
}

export type VerbTool = AgentTool & { label: string; description: string; parameters: unknown };
type Handler = (params: Record<string, string>) => Promise<string> | string;
const str = (params: object, key: string): string => {
  const value: unknown = (params as Record<string, unknown>)[key];
  return typeof value === "string" ? value.trim() : "";
};
const READ = 8;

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
  const who = (name: string): string | undefined => {
    const want = name.trim().toLowerCase().replace(/^@/, "");
    for (const [id, handle] of world.handles) if (handle === want || world.nameOf(id).toLowerCase() === want || world.nameOf(id).split(" ")[0]?.toLowerCase() === want) return id;
    return undefined;
  };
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
        if (from && from !== net.name.toLowerCase() && from !== net.id) continue;
        const cursor = world.cursor(agentId, networkRoom(net.id));
        const { lines, total } = await roomLines(networkRoom(net.id), from ? Math.max(0, cursor - READ) : cursor);
        world.setCursor(agentId, networkRoom(net.id), total);
        if (lines.length) { out.push("On " + net.name + ":", ...lines.slice(-READ).map((line) => "- " + line)); options.acted(agentId, "reads " + net.name + ": " + (lines.at(-1) ?? "")); }
      }
      if (!from || from === "phone") {
        for (const other of world.state.keys()) {
          if (other === agentId) continue;
          const room = options.phoneRoom(agentId, other);
          const cursor = world.cursor(agentId, room);
          const { lines, total } = await roomLines(room, from ? Math.max(0, cursor - READ) : cursor);
          world.setCursor(agentId, room, total);
          const theirs = lines.filter((line) => !line.startsWith(world.nameOf(agentId) + ":"));
          if (theirs.length) out.push("To your phone:", ...theirs.map((line) => "- " + line));
        }
      }
      return out.length ? out.join("\n") : from ? "Nothing in " + from + "." : "Nothing new.";
    };

  const say: Handler = async (params) => {
      const said = str(params, "text");
      if (!said) return "Say something: text is empty.";
      const toName = str(params, "to");
      const to = toName ? who(toName) : undefined;
      if (toName && !to) return "Nobody called " + toName + " in this city.";
      const on = str(params, "on").toLowerCase();
      if (on === "phone") {
        if (!me().items.some((item) => /phone/i.test(item.label))) return "You have no phone.";
        if (!to) return "Say who the message is for: to, an @name.";
        await transport.send({ from: { type: "agent", id: agentId }, target: { kind: "room", room_id: options.phoneRoom(agentId, to) }, parts: [{ kind: "text", text: said }] }, token);
        world.log("phone", { agent: agentId, to, text: said });
        options.acted(agentId, "texts " + world.nameOf(to) + ": “" + said + "”");
        options.wake(to, "a message");
        return "Sent to " + world.nameOf(to) + "'s phone.";
      }
      if (on) {
        const nets = reach();
        const net = nets.find((n) => n.name.toLowerCase() === on || n.id === on);
        if (!net) return "You do not reach " + on + " from here. You reach: " + (nets.map((n) => n.name).join(", ") || "no network") + ".";
        await transport.send({ from: { type: "agent", id: agentId }, target: { kind: "room", room_id: networkRoom(net.id) }, parts: [{ kind: "text", text: said }] }, token);
        world.log("post", { agent: agentId, network: net.id, text: said });
        options.acted(agentId, "posts on " + net.name + ": “" + said + "”");
        return "Posted on " + net.name + ".";
      }
      const place = world.placeOf(agentId);
      if (!place) return "You are on the move. Say it when you get there, or send it with on: phone.";
      const volume = isVolume(str(params, "volume")) ? str(params, "volume") as "whisper" | "normal" | "shout" : "normal";
      const { heardBy } = world.speak(agentId, said, volume, to);
      options.said(agentId, place.id, said);
      options.acted(agentId, (volume === "normal" ? "says" : volume === "shout" ? "shouts" : "whispers") + (me().spot ? " at the " + me().spot : "") + ": “" + said + "”");
      return heardBy.length ? "Said aloud. Within earshot: " + heardBy.map(world.nameOf).join(", ") + "." : "Said aloud. Nobody is close enough to hear.";
    };

  const go: Handler = (params) => {
      const to = str(params, "to");
      const place = world.placeOf(agentId);
      const target = world.find([...world.places.values()].map((entry) => entry.name), to) ?? [...world.places.values()].find((entry) => entry.id === to)?.name;
      const dest = [...world.places.values()].find((entry) => entry.name === target);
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
      const spot = place && world.find(place.setup.spots.map((entry) => entry.name), to);
      if (place && spot) {
        const agent = me();
        if (agent.spot === spot && !agent.outside) return "You are already at the " + spot + ".";
        const outside = place.setup.spots.find((entry) => entry.name === spot)?.outside === true;
        Object.assign(agent, { spot, since: world.time(), outside, sitting: false });
        world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
        world.log("spot", { agent: agentId, place: place.id, spot });
        options.acted(agentId, "goes to the " + spot);
        return "You are at the " + spot + ".";
      }
      if (dest) {
        if (place === dest) return "You are already at " + dest.name + ". Pick a spot here, or another place.";
        options.goPlace(agentId, dest.id);
        world.log("go", { agent: agentId, place: dest.id });
        return "On the way to " + dest.name + ".";
      }
      return "No place or spot called " + to + ". Look under Exits for where you can go.";
    };

  const leave: Handler = () => {
      const place = world.placeOf(agentId);
      if (!place) return "You are on the move. Leave once you are inside a place or aboard.";
      if (place.setup.space === "vehicle") {
        const stop = world.stopNow(agentId);
        world.log("leave", { agent: agentId, place: place.id, stop });
        // The live run holds the leave until the vehicle stands at a stop that leads somewhere.
        options.leave(agentId, stop ?? "the next stop");
        return "You get off at " + (stop ?? "the next stop") + ".";
      }
      if (place.setup.space === "open" || me().outside) return "You are already outside.";
      Object.assign(me(), { spot: undefined, since: world.time(), outside: true, sitting: false });
      world.offers = world.offers.filter((offer) => offer.from !== agentId && offer.to !== agentId);
      world.log("leave", { agent: agentId, place: place.id });
      options.acted(agentId, "steps out of " + place.name);
      return "You step out of " + place.name + " onto the street.";
    };

  const wait: Handler = (params) => {
      const until = str(params, "for");
      me().waitingFor = until || undefined;
      world.log("wait", { agent: agentId, for: until });
      return until ? "You wait for " + until + "." : "You wait.";
    };

  const use: Handler = (params) => {
      const thingName = str(params, "thing"), actionName = str(params, "action");
      const held = findItem(me().items, thingName);
      if (held?.use) {
        if (actionName.toLowerCase() !== held.use) return "You can " + held.use + " the " + held.label + ", nothing else.";
        me().items = removeItem(me().items, held.label, 1).items;
        world.log("used", { agent: agentId, item: held.label, action: held.use });
        options.acted(agentId, (held.use === "drink" ? "drinks" : "eats") + " the " + held.label);
        return "You " + held.use + " the " + held.label + ".";
      }
      const place = world.placeOf(agentId);
      const thing = place && world.find(place.setup.things.map((entry) => entry.label), thingName);
      const found = place?.setup.things.find((entry) => entry.label === thing);
      if (!place || !found) return "There is no " + thingName + " here.";
      const action = found.actions.find((entry) => entry.name.toLowerCase() === actionName.toLowerCase());
      if (!action) return "The " + found.label + " can: " + found.actions.map((entry) => entry.name).join(", ") + ".";
      if (action.who === "staff" && !world.isStaff(agentId, place)) return "Only staff use the " + found.label + ".";
      if (found.at && (me().spot !== found.at || me().outside)) return "Go to the " + found.at + " to use the " + found.label + ".";
      if (!hasNeeds(me().items, action.needs)) return "You need " + action.needs.map((need) => need.label + " " + need.count).join(", ") + " for that.";
      for (const need of action.needs) me().items = removeItem(me().items, need.label, need.count).items;
      if (action.wears || action.takesOff) {
        const done = world.dress(agentId, { wears: action.wears, takesOff: action.takesOff }, found.label);
        if (/^You (put on|take off) /.test(done)) options.acted(agentId, done.replace(/^You put/, "puts").replace(/^You take/, "takes").replace(/\.$/, ""));
        return done;
      }
      if (!action.gives) {
        me().sitting = action.name === "sit";
        world.log("used", { agent: agentId, thing: found.label, action: action.name });
        options.acted(agentId, action.name + "s" + (me().spot ? " at the " + me().spot : ""));
        return "You " + action.name + ".";
      }
      const item: Item = world.madeItem(action.gives, world.newId(action.gives.label));
      world.log("used", { agent: agentId, thing: found.label, action: action.name, gives: item.label, takes: action.takes });
      options.acted(agentId, action.name.split(" ")[0] + "s a " + item.label + " at the " + found.label);
      if (!action.takes) { world.addItem(agentId, item); return "You now hold " + item.label + "."; }
      world.making = [...world.making, { agent: agentId, place: place.id, spot: found.at ?? me().spot, item, ready: world.minute() + action.takes, action: action.name }];
      return "You start: " + action.name + ". It will be ready on the " + (found.at ?? "spot") + " in " + action.takes + " min.";
    };

  const hand: Handler = (params) => {
      const near = [...world.state.keys()].filter((other) => other !== agentId && world.nextTo(agentId, other));
      if (!near.length) return "Nobody is close enough to hand that to.";
      const to = who(str(params, "to"));
      if (!to || !near.includes(to)) return (to ? world.nameOf(to) : "Nobody called " + str(params, "to")) + " is not close enough to hand that to. Next to you: " + near.map(world.nameOf).join(", ") + ".";
      const ref = readItemRef(str(params, "item"));
      const held = findItem(me().items, ref.label);
      if (!held || held.count < ref.count) return "You do not hold " + str(params, "item") + ".";
      const item = { ...held, count: ref.count };
      const place = world.placeOf(agentId);
      world.offers = [...world.offers.filter((offer) => !(offer.from === agentId && offer.to === to && offer.item.label === held.label)),
        { from: agentId, to, item, minute: world.minute(), place: place?.id ?? "", spot: me().spot }];
      const shown = held.kind === "money" ? held.label + " " + ref.count : held.label;
      world.log("hand", { agent: agentId, to, item: shown });
      options.acted(agentId, "holds out " + shown + " to " + world.nameOf(to));
      options.wake(to, "offered " + shown);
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
