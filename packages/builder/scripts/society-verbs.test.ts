import { describe, expect, it } from "vitest";
import { formatWake, wakeParts, wakeText } from "@noopolis/model";
import { decisionSchema, decisionTools, readDecision } from "./chat-decision.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule, type MoltnetMessage } from "./society-payload.ts";
import { VERBS, verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";
import { REVIEW_SPEECH, turnOutcome } from "./society-turn-evidence.ts";
import { compactTools, isTerminalRound } from "./society-models.ts";
import { networkRoom } from "./society-networks.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const agent = (id: string, name: string, items: AgentMindSpec["items"] = []): AgentMindSpec => ({ id, name, body: "llm", rules: "deterministic", voice: false, home: "home", items });

/** Brewed: Max behind the counter, Dev in front of it with cash and a phone, Gus on the terrace; a far park. */
function cafe(handed?: (from: string, to: string, item: string) => void, round?: () => number) {
  const clock = { time: "16:00", minute: 960 };
  const where: Record<string, Whereabouts> = { max: { place: "cafe", moving: false }, dev: { place: "cafe", moving: false }, gus: { place: "cafe", moving: false } };
  const view: WorldView = { get time() { return clock.time; }, get minute() { return clock.minute; }, places: [], where: (id) => where[id] ?? { moving: false } };
  const agents = [
    agent("max", "Max Weber"),
    agent("dev", "Dev Rao", [{ id: "c", kind: "money", label: "cash", count: 12 }, { id: "p", kind: "tool", label: "phone", count: 1, bundles: [{ bundle: "network-access", params: { networks: ["internet"] } }] }]),
    agent("gus", "Gus"),
  ];
  const places = [
    worldPlace({ id: "cafe", name: "Brewed", kind: "shop", label: "cafe", members: ["max"], bundles: [
      { bundle: "room-with-rules" }, { bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4, use: "drink" }] } },
      { bundle: "seating", params: { tables: 1, terrace: 1 } },
    ] }),
    worldPlace({ id: "park", name: "Park", kind: "park" }),
  ];
  const woken: string[] = [], log: string[] = [], gone: string[] = [], sections: string[] = [];
  const world = createWorld({ seed: "run-1", agents, places, view, wake: (id, why) => woken.push(id + ": " + why) });
  const rooms = new Map<string, MoltnetMessage[]>();
  const transport = {
    roomMessages: async (id: string) => ({ messages: rooms.get(id) ?? [] }),
    send: async (body: object) => {
      const sent = body as { from: { id: string }; target: { room_id: string }; parts: { text: string }[] };
      rooms.set(sent.target.room_id, [...rooms.get(sent.target.room_id) ?? [], { from: { id: sent.from.id }, parts: sent.parts }]);
    },
  };
  const networks = [{ id: "internet", recipe: "internet" as const, name: "Internet", places: ["cafe"], members: null }];
  const tools = (id: string) => verbTools({
    onSpot: (who, place, spot) => sections.push(who + "@" + place + ":" + spot),
    mind, world, transport, networks, ...(round && { modelRound: round }), ...(handed && { handed }), phoneRoom: (a, b) => [a, b].sort().join("--"),
    goPlace: (who, to) => gone.push(who + " -> " + to), board: (who, line) => gone.push(who + " boards " + line), leave: (who, stop) => gone.push(who + " off at " + stop), acted: (who, text) => log.push(who + " " + text), said: (who, _place, text, manner) => log.push(who + " " + (manner?.verb ?? "says") + (manner?.spot ? " at the " + manner.spot : "") + ": “" + text + "”"), wake: (who, why) => woken.push(who + ": " + why),
  }, id);
  const call = async (id: string, verb: string, params: object = {}): Promise<string> => {
    const tool = tools(id).find((entry) => entry.name === verb);
    if (!tool) throw Error("no verb " + verb);
    return (await tool.execute("call", params)).content.map((part) => part.text ?? "").join("");
  };
  world.settle(new Map());
  return { world, call, clock, woken, log, gone, tools, rooms, where, sections };
}

it("cannot look up the destination of someone who is out of sight by asking to follow", async () => {
  const { call, gone, where } = cafe();
  where.gus = { moving: true, from: "elsewhere", to: "park", nearby: [] };
  expect(await call("dev", "go", { to: "with @gus" })).toContain("not heading anywhere from here");
  expect(gone).toEqual([]);
});
async function scene() {
  const run = cafe();
  const { call, world, clock } = run;
  await call("max", "go", { to: "counter" });
  await call("dev", "go", { to: "counter" });
  await call("gus", "go", { to: "terrace 1" });
  const order = await call("dev", "say", { text: "@max one flat white please" });
  const paid = await call("dev", "hand", { item: "cash 4", to: "@max" });
  const took = await call("max", "take", { item: "cash 4" });
  const made = await call("max", "use", { thing: "espresso machine", action: "make flat white" });
  clock.minute += 1; clock.time = "16:01";
  world.settle(new Map([...world.state].map(([id, state]) => [id, state.place])));
  const served = await call("dev", "take", { item: "flat white" });
  const drank = await call("dev", "use", { thing: "flat white", action: "drink" });
  return { ...run, order, paid, took, made, served, drank };
}

describe("the eight verbs in a cafe", () => {
  it("accepts the advertised street exit, leaves the body outside, and needs reentry to reach indoor objects", async () => {
    const { world, call, sections } = cafe();
    expect(world.wakeInput("dev", { reach: [], posts: [], messages: 0 }).leaveTo).toBe("the street");
    expect(await call("dev", "go", { to: "the street" })).toContain("step out");
    expect(world.record.at(-1)).toMatchObject({ kind: "verb", verb: "go", ok: true });
    expect(world.record.at(-2)).toMatchObject({ kind: "spot", room: "outside" });
    expect(world.of("dev").outside).toBe(true);
    expect(world.inSight("dev", "max")).toBe(false);
    expect(world.targets("dev").fields["use.thing"]).not.toContain("espresso machine");
    expect(await call("dev", "use", { thing: "espresso machine", action: "make flat white" })).toContain("outside");
    expect(await call("dev", "leave")).toMatch(/already outside/);
    expect(await call("dev", "go", { to: "counter" })).toContain("at the counter");
    expect(sections).toEqual(["dev@cafe:outside", "dev@cafe:counter"]);
    expect(world.inSight("dev", "max")).toBe(true);
    expect(world.of("dev").outside).toBe(false);
  });

  it("sends no speech, phone messages or network posts during sleep", async () => {
    const { call, where, log, rooms, world } = cafe();
    where["dev"]!.sleeping = true;
    const before = world.record.length;
    for (const on of ["", "phone", "internet"])
      expect(await call("dev", "say", { text: "Hello", to: "@max", ...(on && { on }) })).toBe("You are asleep.");
    expect(rooms.size).toBe(0);
    expect(log).toEqual([]);
    expect(world.speak("dev", "Hello", "normal").heardBy).toEqual([]);
    expect(world.record.slice(before).filter(entry => entry.kind !== "verb")).toEqual([]);
    expect(world.speak("max", "Anyone there?", "normal").heardBy).not.toContain("dev");
  });

  it("gives every agent Daimon's eight verbs with the contract's schemas", () => {
    const { tools } = cafe();
    expect(mind.WORLD_VERBS_CONTRACT).toBe("daimon.world-verbs.v1");
    expect(tools("dev").map((tool) => tool.name)).toEqual([...VERBS]);
    expect(JSON.stringify(tools("dev").map((tool) => tool.parameters))).toBe(JSON.stringify(tools("gus").map((tool) => tool.parameters)));
    for (const tool of tools("dev")) expect(JSON.parse(JSON.stringify(tool.parameters))).toEqual(mind.WORLD_VERB_SCHEMAS[tool.name as (typeof VERBS)[number]]);
  });

  it("orders at the counter, pays cash, makes a flat white that the customer takes and drinks", async () => {
    const { order, paid, took, made, served, drank, world, woken } = await scene();
    expect(order).toBe("Said aloud. Within earshot: Max Weber. Farther away: Gus. Your words might not carry that far.");
    expect(woken).toContain("max: called");
    expect(paid).toBe("You hold out cash 4 to Max Weber.");
    expect(took).toBe("You take cash 4 from Dev Rao.");
    expect(made).toBe("You start: make flat white. It will be ready on the counter in 1 min.");
    expect(served).toBe("You take the flat white.");
    expect(drank).toBe("You drink the flat white.");
    expect(world.of("dev").items.map((item) => item.label + " " + item.count)).toEqual(["cash 8", "phone 1"]);
    expect(world.of("max").items.map((item) => item.label + " " + item.count)).toEqual(["cash 4"]);
  });

  it("reports a line said aloud once, with how and where it was said", async () => {
    const { log } = await scene();
    expect(log.filter((line) => line.includes("@max one flat white please"))).toEqual(["dev says at the counter: “@max one flat white please”"]);
  });

  it("lets the far agent on the terrace hear only the gist", async () => {
    const { call } = await scene();
    expect(await call("gus", "read")).toBe("Heard:\n- You hear someone talking at the counter.");
    expect(await call("max", "read")).toContain("Dev Rao: “@max one flat white please”");
  });

  it("answers out of reach instead of hiding a verb", async () => {
    const { call } = cafe();
    await call("dev", "go", { to: "counter" });
    expect(await call("dev", "hand", { item: "cash 2", to: "@max" })).toBe("Nobody is close enough to hand that to.");
    expect(await call("dev", "use", { thing: "espresso machine", action: "make flat white" })).toBe("Only staff use the espresso machine.");
    expect(await call("max", "use", { thing: "espresso machine", action: "make flat white" })).toBe("Go to the counter to use the espresso machine.");
    expect(await call("dev", "take", { item: "flat white" })).toBe("Nothing like that is held out to you or left where you stand.");
    expect(await call("dev", "go", { to: "Park" })).toBe("On the way to Park.");
  });

  it("writes on a network it reaches and reads it back", async () => {
    const { call, rooms } = cafe();
    expect(await call("dev", "say", { text: "Brewed has oat milk again", on: "Agora" })).toBe("Posted on Agora.");
    expect(rooms.get(networkRoom("internet"))).toHaveLength(1);
    expect(await call("gus", "read")).toContain("On Agora:\n- Dev Rao: “Brewed has oat milk again”");
    expect(await call("gus", "say", { text: "hi", on: "phone", to: "@dev" })).toBe("You have no phone.");
  });

  it("holds a Moltnet message until its recipient has a phone, with one presentation even on reread", async () => {
    const { call, world, woken } = cafe();
    expect(await call("dev", "say", { text: "Running late", on: "phone", to: "@gus" })).toBe("Sent to Gus on Moltnet (text only, no attachments).");
    expect(await call("gus", "read")).not.toContain("Running late");
    expect(woken).not.toContain("gus: a message");
    world.addItem("gus", { id: "g", kind: "tool", label: "phone", count: 1 });
    expect(await call("gus", "read")).toContain("To your phone, on Moltnet:\n- Dev Rao: “Running late” (text only, no attachments)");
    expect(await call("gus", "read", { from: "phone" })).toContain("Running late");
    expect(world.record.filter(e => e.kind === "phone-presented")).toHaveLength(1);
    expect(world.record.at(-1)).toMatchObject({ verb: "read", ok: true, readStatus: "content" });
    expect(turnOutcome(world.record.slice(-1), "")).toBe("observed");
  });

  it("prints the wake with fixed headings and the line that named the agent", async () => {
    const { world } = await scene();
    const text = wakeText(world.wakeInput("max", { reach: ["Internet"], posts: [], messages: 0 }));
    expect(text).toContain("16:01. You are in Brewed (cafe), at the counter.");
    expect(text).toContain("Rules: Customers order in turn at the counter");
    expect(text).toContain("People: Dev Rao @dev (next to you), Gus @gus (at terrace 1 since 16:00)");
    expect(text).toContain("Things: espresso machine at the counter (staff only): make flat white, chair: sit or stand");
    expect(text).toContain("New: Dev Rao said: “@max one flat white please”");
    expect(text.split("\n").map((row) => /^([A-Z]\w+):/.exec(row)?.[1]).filter(Boolean)).toEqual(["Rules", "People", "Things", "Holding", "Reach", "New", "Exits"]);    // The editor's preview prints what Daimon prints in a run, and the wake keeps the contract's shape.
    const parts = wakeParts(world.wakeInput("max", { reach: ["Internet"], posts: [{ network: "Internet", count: 2 }], messages: 1 }));
    expect(formatWake(parts)).toBe(mind.formatWorldWake(parts));
    expect(mind.parseWorldWake(text)).toBeDefined();
    expect(mind.formatWorldWake({ time: "09:00", where: "You are outside." })).toBe(formatWake({ time: "09:00", where: "You are outside.", rules: [], people: [], things: [], holding: [], reach: [], news: [], exits: [] }));
  });

  it("hands a small model this turn's targets through the decoding grammar", async () => {
    const { world, tools } = await scene();
    const chat = tools("max").map((tool) => ({ type: "function" as const, function: { name: tool.name, description: tool.description, parameters: tool.parameters } }));
    const decisions = decisionTools(chat, world.targets("max"));
    expect(decisions.find((tool) => tool.name === "go")?.fields).toEqual([{ name: "to", options: ["table 1", "terrace 1", "Park", "with @dev", "Park with @dev"] }]);
    const go = (to: string) => readDecision(JSON.stringify({ name: "go", arguments: { to } }), decisions);
    expect(go("Park with @dev")).not.toBeNull();
    expect(go("Park with @gus")).toBeNull();
    expect(go("table 1 with @dev")).toBeNull();
    expect(decisions.find((tool) => tool.name === "hand")?.fields).toEqual([{ name: "item", options: ["cash 1", "cash 2", "cash 3", "cash 4"] }, { name: "to", options: ["@dev"] }]);
    expect(readDecision("{\"name\":\"use\",\"arguments\":{\"thing\":\"espresso machine\",\"action\":\"make flat white\"}}", decisions)).not.toBeNull();
    expect(readDecision("{\"name\":\"use\",\"arguments\":{\"thing\":\"chair\",\"action\":\"make flat white\"}}", decisions)).toBeNull();
    expect(JSON.stringify(decisionSchema(decisions))).toContain("\"enum\":[\"sit\",\"stand\"]");
  });

  it("records the scene so a replay with the same seed hears and holds the same", async () => {
    const first = await scene(), second = await scene();
    expect(second.world.record).toEqual(first.world.record);
    expect(first.world.record.filter((entry) => entry.kind === "heard").map((entry) => entry["agent"] + ":" + entry["band"])).toEqual(["max:clear", "gus:gist"]);
  });

  it("lets an agent leave a held item at the door for contactless drop-off and lets a neighbor take it", async () => {
    const { call, world } = cafe();
    expect(await call("dev", "hand", { item: "cash 2", to: "door" })).toBe("You leave cash 2 here.");
    expect(world.of("dev").items.find((item) => item.label === "cash")?.count).toBe(10);
    expect(await call("max", "take", { item: "cash" })).toBe("You take the cash 2.");
    expect(world.record.findLast(e => e.kind === "take")).toMatchObject({ agent: "max", item: "cash 2", count: 2 });
    expect(world.of("max").items.find((item) => item.label === "cash")?.count).toBe(2);
  });

  it("lets home residents walk room-to-room via go, enforces single-occupancy bathroom, and guards stale speech", async () => {
    const where: Record<string, Whereabouts> = {
      mara: { place: "home", moving: false, activity: "bath" },
      julian: { place: "home", moving: false, activity: "kitchen" },
    };
    const view: WorldView = { time: "07:20", minute: 440, places: [{ id: "home", name: "Flat", kind: "home" }], where: (id) => where[id] ?? { moving: false } };
    const agents = [agent("mara", "Mara"), agent("julian", "Julián")];
    const places = [worldPlace({ id: "home", name: "Flat", kind: "home", bundles: [{ bundle: "room-with-rules", params: { spots: ["dining table", "bathroom mirror"] } }] })];
    const spots: string[] = [], wakes: string[] = [];
    const stale: { reason?: string } = {};
    const world = createWorld({ seed: "home-go", agents, places, view, wake: (id, why) => wakes.push(id + ":" + why) });
    const transport = { roomMessages: async () => ({ messages: [] }), send: async () => {} };
    const tools = (id: string) => verbTools({
      mind, world, transport, networks: [], phoneRoom: (a, b) => a + "--" + b,
      goPlace: () => {}, board: () => {}, leave: () => {}, acted: () => {}, said: () => {},
      wake: (who, why) => wakes.push(who + ":" + why),
      onSpot: (who, place, room) => spots.push(who + "@" + place + ":" + room),
      staleSay: () => stale.reason,
    }, id);
    const call = async (id: string, verb: string, params: object = {}) =>
      (await tools(id).find((t) => t.name === verb)!.execute("c", params)).content.map((p) => p.text ?? "").join("");
    world.settle(new Map());

    // Bathroom is occupied by Mara, so Julián is turned away politely.
    const destinations = () => world.targets("julian").fields["go.to"];
    const doors = ["bathroom mirror", "bathroom"];
    expect(destinations()).toEqual(expect.arrayContaining(doors));
    for (const to of doors) {
      const reply = await call("julian", "go", { to });
      expect(reply).toContain("The bathroom door is shut.");
      expect(reply).not.toContain("Mara");
      for (const spot of doors) expect(destinations()).not.toContain(spot);
      expect(destinations()).toContain("dining table");
      expect(world.roomOf("julian")).toBe("kitchen");
    }
    expect(await call("julian", "wait", { for: "bathroom" })).toBe("You wait for bathroom.");
    const previous = new Map(agents.map(a => [a.id, "home"]));
    world.settle(previous);
    expect(world.of("julian").notes).toEqual([]);
    // Mara walks into the kitchen: emits onSpot, reports Julián is there, and wakes Julián.
    expect(await call("mara", "go", { to: "kitchen" })).toBe("You walk into the kitchen. Here: Julián.");
    expect(spots).toEqual(["mara@home:kitchen"]);
    expect(destinations()).toEqual(expect.arrayContaining(doors));
    expect(wakes).toContain("julian:entered room");
    world.settle(previous);
    world.settle(previous);
    expect(world.of("julian").notes).toEqual(["You heard the bathroom door open."]);
    expect(world.of("julian").waitingFor).toBeUndefined();
    expect(world.of("mara").notes).toEqual([]);
    world.of("julian").spot = "kitchen";
    expect(await call("julian", "go", { to: "dining table" })).toBe("You are at the dining table.");
    expect(world.roomOf("julian")).toBe("kitchen");
    expect(await call("julian", "go", { to: "dining table" })).toBe("You are already at the dining table.");
    expect(await call("julian", "go", { to: "kitchen" })).toBe("You are already in the kitchen.");
    // A fresh wake may act at a local spot but cannot also leave that spot in the same instant.
    world.log("wake", { agent: "julian" });
    world.of("julian").spot = "kitchen";
    expect(await call("julian", "go", { to: "nowhere" })).toContain("No place or spot");
    expect(world.targets("julian").unavailable).toBeUndefined();
    expect(await call("julian", "go", { to: "dining table" })).toBe("You are at the dining table.");
    expect(world.targets("julian").unavailable).toEqual(["go", "leave"]);
    expect(await call("julian", "say", { text: "Here." })).toContain("Said aloud");
    expect(await call("julian", "go", { to: "bedroom" })).toContain("just moved");
    expect(await call("julian", "leave")).toContain("just moved");
    expect(world.of("julian").spot).toBe("dining table");
    world.log("decided", { agent: "julian" });
    expect(world.targets("julian").unavailable).toBeUndefined();
    expect(await call("julian", "go", { to: "bedroom" })).toContain("You walk into");
    // Stale speech guard drops delayed aloud speech after fast-forward.
    stale.reason = "The moment passed.";
    expect(await call("mara", "say", { text: "Morning" })).toBe("The moment passed.");
  });
});

it("does not apply a handoff effect when something is just offered or offered twice", async () => {
  const receipts: string[][] = [];
  const { call, world } = cafe((...args) => receipts.push(args));
  await call("max", "go", { to: "counter" });
  await call("dev", "go", { to: "counter" });
  expect(await call("dev", "hand", { item: "cash 4", to: "@max" })).toContain("hold out");
  expect(await call("dev", "hand", { item: "cash 4", to: "@max" })).toContain("already");
  expect(world.offers).toHaveLength(1);
  expect(receipts).toEqual([]);
  expect(await call("max", "take", { item: "cash 4" })).toContain("You take cash 4");
  expect(receipts).toEqual([["dev", "max", "cash"]]);
});

it("lets a model see a failed attempt before speaking about it without failing the next round", async () => {
  let round = 1;
  const { tools, world, log } = cafe(undefined, () => round);
  const actions = tools("dev");
  const run = async (verb: string, params: object) => {
    const tool = actions.find(t => t.name === verb);
    if (!tool) throw Error("No " + verb);
    return (await tool.execute("call", params)).content.map(c => c.text ?? "").join("");
  };
  const message = { text: "I have it." };
  const [, result] = await Promise.all([run("take", { item: "umbrella" }), run("say", message)]);
  expect(result).toBe(REVIEW_SPEECH);
  expect(log).toEqual([]);
  expect(world.record.some(e => e.kind === "say" || JSON.stringify(e).includes(message.text))).toBe(false);
  expect(world.record.filter(e => e.kind === "reconsider")).toMatchObject([{ agent: "dev", round: 1 }]);
  expect(isTerminalRound([
    { role: "assistant", content: "", tool_calls: [
      { id: "first", type: "function", function: { name: "use", arguments: "{}" } },
      { id: "second", type: "function", function: { name: "say", arguments: "{}" } },
    ] },
    { role: "tool", tool_call_id: "first", content: "You start to eat at the table." },
    { role: "tool", tool_call_id: "second", content: result },
  ])).toBe(false);
  round++;
  expect(await run("say", { text: "Can't find it!" })).toContain("Said aloud.");
  expect(world.record.filter(e => e.kind === "say")).toMatchObject([{ text: "Can't find it!" }]);
  // Speech before a refusal is an observation, not evidence of knowing its outcome.
  round++;
  await run("say", { text: "Let me check." });
  await run("hand", { item: "umbrella", to: "@gus" });
  expect(world.record.filter(e => e.kind === "say")).toHaveLength(2);
});

it("allows speech after a successful action from one response", async () => {
  const set = cafe(undefined, () => 4).tools("dev");
  const hand = set.find(t => t.name === "hand"), say = set.find(t => t.name === "say");
  if (!hand || !say) throw Error("Missing tool");
  await hand.execute("1", { item: "cash 2", to: "@max" });
  const result = await say.execute("2", { text: "Here." });
  expect(result.content[0]?.text).toMatch(/^Said aloud/);
});

it("separates unknown sources, a missing phone and a reachable empty source", async () => {
  const { world, call, woken } = cafe();
  const start = world.record.length;
  const before = woken.length;
  expect(await call("dev", "read", { from: "kitchen" })).toContain("here");
  expect(await call("max", "read", { from: "phone" })).toContain("no phone");
  expect(await call("dev", "read", { from: "phone" })).toBe("Nothing in phone.");
  expect(await call("dev", "read", { from: "Internet" })).toBe("Nothing in internet.");
  const checks = world.record.slice(start).filter(r => r.kind === "verb");
  expect(checks.map(r => [r.ok, r.readStatus])).toEqual([
    [false, "unavailable"], [false, "unavailable"], [true, "empty"], [true, "empty"]]);
  expect(turnOutcome(checks.slice(0, 1), "")).toBe("refused");
  expect(turnOutcome(checks.slice(2), "")).toBe("empty-read");
  expect(woken).toHaveLength(before);
  await call("dev", "wait");
  expect(turnOutcome(world.record.slice(start).filter(r => r.agent === "dev"), "")).toBe("wait");
  await call("dev", "take", { item: "nothing" });
  expect(turnOutcome([...checks.slice(2), ...world.record.slice(-1)], "")).toBe("refused");
});

it("preserves the distinction between a read source and a person in compact schemas", () => {
  const tool = (name: string) => ({ type: "function" as const, function: { name, description: "source", parameters: {
    type: "object", properties: { from: { type: "string" } },
  } } });
  const [read, take] = compactTools([tool("read"), tool("take")]);
  for (const word of ["here", "signs", "phone", "network"]) expect(JSON.stringify(read)).toContain(word);
  expect(JSON.stringify(take)).not.toContain("recent speech");
});

it("keeps a fresh offer reachable through follow-up rounds, then releases it on acceptance or a new decision", async () => {
  const { call, world } = cafe();
  for (const id of ["max", "dev"]) await call(id, "go", { to: "counter" });
  world.log("wake", { agent: "dev" });
  expect(await call("dev", "hand", { item: "phone", to: "@max" })).toContain("hold out");
  expect(world.targets("dev").unavailable).toEqual(["go", "leave"]);
  expect(await call("dev", "hand", { item: "phone", to: "table" })).toContain("holding out");
  expect(await call("dev", "go", { to: "terrace" })).toContain("holding out");
  expect(await call("dev", "leave")).toContain("holding out");
  expect(await call("dev", "say", { text: "Here." })).toContain("Said aloud");
  expect(await call("max", "take", { item: "phone" })).toContain("You take");
  expect(world.targets("dev").unavailable).toBeUndefined();
  expect(await call("dev", "hand", { item: "cash 4", to: "@max" })).toContain("hold out");
  expect(await call("dev", "hand", { item: "cash 9", to: "here" })).toContain("holding out");
  expect(await call("dev", "hand", { item: "cash 8", to: "here" })).toContain("You leave");
  expect(world.offers).toHaveLength(1);
  world.log("decided", { agent: "dev" });
  world.log("wake", { agent: "dev" });
  expect(world.targets("dev").unavailable).toBeUndefined();
  expect(await call("dev", "hand", { item: "cash 4", to: "table" })).toContain("You leave");
  expect(world.offers).toHaveLength(0);
});
