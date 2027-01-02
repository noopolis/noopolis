import { describe, expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { receiveTexts, sendText } from "./society-phone.ts";
import type { MoltnetMessage } from "./society-payload.ts";
import { sceneCast } from "./society-scene.ts";
import { physicalContext, recentExperience, speechFeedback, nextVisit, visitPlan } from "./society-continuity.ts";
import { conversationCue, groundedSituation } from "./society-turn-evidence.ts";
import { handoffTools } from "./society-handoff.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

function errand(signs: string[] = [], entryItems: string[] = [], spots: string[] = []) {
  const spec: AgentMindSpec = {
    id: "p", name: "Alex", home: "flat", body: "llm", rules: "deterministic", voice: false,
    day: [{ at: 570, to: "market" }, { at: 580, to: "flat" }, { at: 585, to: "neighbor" }, { at: 595, to: "flat" }],
  };
  const places = [
    worldPlace({ id: "flat", kind: "home", name: "Home", bundles: [{ bundle: "room-with-rules", params: { signs, entryItems, spots } }] }),
    worldPlace({ id: "market", kind: "shop", name: "Market" }),
    worldPlace({ id: "neighbor", kind: "home", name: "Upstairs" }),
  ];
  const view: WorldView = { places, minute: 560, time: "09:20", tick: 0, where: () => ({ place: "flat", moving: false }) };
  const world = createWorld({ seed: "plans", agents: [spec, { ...spec, id: "q", name: "Pat" }], places, view, wake() {} });
  world.settle(new Map());
  const event = (minute: number, kind: string, place: string, agent = spec.id) => {
    Object.assign(view, { minute: 540 + minute, tick: (minute - 20) * 60, time: "09:" + minute });
    world.log(kind, { agent, place });
  };
  return { event, world, view, spec };
}

describe("personal itinerary", () => {
  it("recognizes an early return once, preserving a later errand and a second return", () => {
    const { event, world, view, spec } = errand();
    expect(visitPlan(world, spec, view).reached.size).toBe(0);
    event(20, "go", "market"); event(22, "arrive", "market");
    event(24, "go", "flat"); event(26, "arrive", "flat");
    expect([...visitPlan(world, spec, view).reached]).toEqual([[570, "09:22"], [580, "09:26"]]);
    const parts = wakeParts(world.wakeInput("p", { posts: [], messages: 0, reach: [] }));
    world.activeTasks.set("q", { agent: "q", prop: "kettle", place: "flat", room: world.roomOf("p") ?? "", action: "make coffee",
      taskId: "t", startedSec: 566 * 60, durationSec: 75 });
    const context = groundedSituation(parts, world, spec, view);
    for (const text of [context, parts.news.join(" ")]) {
      expect(text).toContain("09:30 Market (already reached at 09:22)");
      expect(text).toContain("09:45 Upstairs (planned)");
      expect(text).toContain("09:55 Home (planned)");
      expect(text).not.toContain("Your planned day has not started");
    }
  });
  it("counts a ride that sets out on foot to the stop and ends where the rider asked to get off", () => {
    const { event, world, view, spec } = errand();
    event(24, "board", "flat"); event(27, "arrive", "vehicle:bus/1");
    expect(visitPlan(world, spec, view).reached.size).toBe(0);
    world.record.push({ ...world.record.at(-1)!, kind: "leave", place: undefined, to: "market" });
    event(29, "arrive", "market");
    expect(visitPlan(world, spec, view).reached.get(570)).toBe("09:29");
    expect(nextVisit(world, spec, view)?.at).toBe(585);
  });
  it("does not claim an arrival from somebody else's trip or from a reroute", () => {
    const { event, world, view, spec } = errand();
    event(21, "go", "market", "q"); event(23, "arrive", "market", "q");
    event(24, "go", "market"); event(25, "go", "neighbor"); event(26, "arrive", "neighbor");
    expect(visitPlan(world, spec, view).reached.has(570)).toBe(false);
    expect(visitPlan(world, spec, view).reached.get(585)).toBe("09:26");
    event(27, "session", "flat");
    expect(visitPlan(world, spec, view).reached.size).toBe(0);
  });
  it("updates an offer only when the matching recipient takes it", () => {
    const { world, view } = errand();
    world.log("hand", { agent: "p", to: "q", item: "bag", transferId: "first" });
    world.log("take", { agent: "q", from: "p", item: "bag", transferId: "other" });
    expect(recentExperience(world, "p", view.minute)).toContain("not taken");
    world.log("take", { agent: "q", from: "p", item: "bag", transferId: "first" });
    expect(recentExperience(world, "p", view.minute)).toContain("Pat took bag from you");
  });
});

it("retains contrary replies in order without attributing plans to a bystander or exposing a line early", () => {
  const { world, view, event } = errand();
  world.speak("q", "No, I'll go instead.", "normal", "p");
  event(22, "notice", "flat");
  expect(recentExperience(world, "p", view.minute)).not.toContain("instead");
  world.speak("q", "Still get the flour please.", "normal", "p");
  world.speak("q", "Remember the private call.", "normal");
  world.speak("q", "Don't say this.", "normal", "p");
  const lines = world.of("p").heard;
  for (const line of lines) line.read = true;
  const partial = lines.at(-1);
  if (partial) partial.band = "partial";
  event(24, "notice", "flat");
  const past = recentExperience(world, "p", view.minute);
  expect(past).toMatch(/09:20 Pat said to you .*instead.*09:22 Pat said to you .*flour/);
  expect(past).not.toMatch(/private|say this/);
  expect(recentExperience(world, "p", view.minute + 61)).not.toContain("flour");
});

it("distinguishes a nearby offer from an imagined item or an offer in a different room", () => {
  const { world, spec, view } = errand();
  const context = () => groundedSituation(wakeParts(world.wakeInput("p", { posts: [], messages: 0, reach: [] })), world, spec, view);
  world.of("q").spot = "bedroom";
  world.of("p").spot = "kitchen";
  const item = { id: "paper", kind: "goods", label: "paper", count: 1 } as const;
  world.addItem("q", item);
  world.offers.push({ from: "q", to: "p", item, place: "flat", minute: 560 });
  expect(context()).toContain("Nothing is laid out");
  expect(context()).toContain("no phone");
  world.of("q").spot = "kitchen";
  expect(context()).toContain("Within reach to take now: paper.");
  world.log("verb", { agent: "p", verb: "take", ok: false, params: { item: "tape" }, result: "Nothing here." });
  expect(recentExperience(world, "p", view.minute)).toContain("couldn't get tape");
});

it("keeps table work grounded in the tools, groceries and materials available", () => {
  const { world } = errand(["On the table are cardboard and the shopping list."]);
  const tasks = createTasks(world);
  world.of("p").spot = "kitchen";
  const actions = () => world.targets("p").dependent?.["use.action"]?.options.table;
  const use = (action: string) => useThing(world, "p", "table", action, () => {});
  expect(actions()).toContain("write list");
  expect(actions()).not.toContain("wipe groceries");
  expect(actions()).not.toContain("cut cardboard");
  expect(use("cut cardboard")).toContain("no cardboard");
  world.addItem("p", { id: "box", label: "cardboard box", count: 1, kind: "tool" });
  expect(use("cut cardboard")).toContain("need the scissors");
  expect(use("wipe groceries")).toContain("aren't carrying");
  world.addItem("p", { id: "scissors", label: "scissors", count: 1, kind: "tool" });
  world.addItem("p", { id: "milk", label: "milk", count: 1, kind: "goods" });
  expect(actions()).toContain("wipe groceries");
  expect(actions()).toContain("cut cardboard");
  expect(use("cut cardboard")).toContain("You cut cardboard");
  tasks.start({ agent: "p", taskId: "cut", action: "cut cardboard", place: "flat", prop: "table", room: "kitchen", startedSec: 0, durationSec: 90 });
  world.of("p").items = [];
  tasks.advance(10);
  expect(world.record.at(-1)).toMatchObject({ kind: "task_end", reason: "no longer holding scissors", status: "interrupted" });
  const plain = errand().world;
  plain.of("p").spot = "kitchen";
  expect(plain.targets("p").dependent?.["use.action"]?.options.table).not.toContain("write list");
  expect(useThing(plain, "p", "table", "cut cardboard", () => {})).toContain("no cardboard");
});

it("allows brief responses only as an option after clear, recent direct conversation", () => {
  const line = { called: true, band: "clear", minute: 400, text: "I am nearly ready." } as const;
  expect(conversationCue([line], 401)).toContain("single word");
  expect(conversationCue([{ ...line, text: "Where is it?" }], 400)).toContain("missing detail");
  expect(conversationCue([line], 403)).toBe("");
  expect(conversationCue([{ ...line, called: false }], 400)).toBe("");
  expect(conversationCue([{ ...line, band: "partial" }], 400)).toBe("");
});

it("hides people and hot drinks behind a wall without muting a call across it", () => {
  const { spec, world, view } = errand();
  const cast = [spec, { ...spec, id: "q", name: "Pat" }];
  world.of("p").spot = "bedroom";
  world.of("q").spot = "kitchen";
  world.homeProps.record("flat", "kettle", "make mate", "Pat", world.homeMinute());
  expect(sceneCast(world, cast, "p")).not.toContain("Pat");
  expect(physicalContext(world, "p", view)).not.toMatch(/Pat|hot mate/);
  const hearing = world.speak("q", "Alex, are you up?", "shout", "p");
  expect(hearing.heardBy).toContain("p");
  world.of("p").spot = "kitchen";
  expect(sceneCast(world, cast, "p")).toContain("Pat");
  expect(physicalContext(world, "p", view)).toContain("pour cup first");
  world.homeProps.record("flat", "kettle", "boil water", "Pat", world.homeMinute());
  expect(physicalContext(world, "p", view)).toContain("There is hot water in the kettle.");
});

it("can remember a stair greeting and a later meeting at a shop after returning home", () => {
  const { world, view } = errand();
  const notes = world.of("p").heard;
  const seen = { read: true, band: "clear", minute: 561, who: "Pat", speaker: "Pat", called: true, place: "passing:stairs" } as const;
  notes.push({ ...seen, line: "1", text: "I am behind you." },
    { ...seen, minute: 564, place: "market", line: "2", text: "Here we are." },
    { ...seen, minute: 565, place: "market", line: "3", text: "Bye." },
    { ...seen, line: "4", text: "unread", read: false }, { ...seen, line: "5", text: "partial", band: "partial" },
    { ...seen, line: "6", text: "indistinct", speaker: null }, { ...seen, line: "7", text: "noise", band: "gist" });
  const contact = recentExperience(world, "p", view.minute + 16);
  expect(contact).toMatch(/09:21 you heard Pat on the stairs .*behind you.*09:25 you heard Pat at Market .*Bye/);
  expect(contact).not.toMatch(/unread|partial|Here we are|indistinct|noise/);
  expect(recentExperience(world, "p", view.minute + 66)).toBe("");
});

it("retains one's receipt and actions through the next errand without turning a promise into a delivery", () => {
  const { world, view, event } = errand();
  world.log("bank", { agent: "p", action: "pay basket in cash", item: "2x bread, reserved milk (for Pat)", sum: 32, place: "market" });
  world.log("bank", { agent: "q", action: "pay basket in cash", item: "private", sum: 77, place: "market" });
  event(26, "arrive", "flat");
  world.log("task_end", { agent: "p", place: "flat", action: "wipe groceries", status: "completed" });
  world.log("leave-item", { agent: "p", item: "bread", place: "flat", spot: "doorway" });
  world.log("unpacked", { agent: "p", place: "flat", goods: [{ label: "bread", count: 1 }] });
  for (let i = 0; i < 8; i++) world.log("poured", { agent: "p", item: "coffee", place: "flat" });
  const after = recentExperience(world, "p", view.minute + 92);
  expect(after).toMatch(/paid \$32 for 2x bread, reserved milk \(for Pat\).*finished wipe groceries.*left bread.*put away bread/);
  expect(after).not.toMatch(/private|coffee|took milk/);
  expect(recentExperience(world, "p", view.minute + 181)).toBe("");
  event(27, "session", "flat");
  expect(recentExperience(world, "p", view.minute)).toBe("");
});

it("presents new messages once, after the sending tick, and keeps repeated words distinct", async () => {
  const { world, view } = errand();
  world.addItem("q", { id: "ph", kind: "tool", label: "phone", count: 1 });
  const messages: MoltnetMessage[] = [];
  const transport = { roomMessages: async () => ({ messages }) };
  const learned: string[] = [];
  const inbox = () => receiveTexts(world, transport, "q", { via: "prompt", onNew: (from, to, text) => learned.push([from, to, text].join("-")) });
  for (const tick of [0, 3]) {
    view.tick = tick;
    await sendText(world, "p", "q", "I'm here", async () => {
      messages.push({ from: { id: "p" }, parts: [{ text: "I'm here" }] });
      expect(await inbox()).toEqual([]);
    });
    expect(await inbox()).toEqual([]);
    expect(await receiveTexts(world, transport, "q", { via: "read" })).toEqual([]);
    expect(learned).toHaveLength(tick === 0 ? 0 : 1);
    view.tick = tick + 1;
    expect((await inbox()).join(" ")).toContain("“I'm here” (text only, no attachments)");
    expect(await inbox()).toEqual([]);
  }
  const sent = world.record.filter(e => e.kind === "phone").map(e => e.messageId);
  expect(new Set(sent).size).toBe(2);
  expect(world.record.filter(e => e.kind === "phone-presented").map(e => e.messageId)).toEqual(sent);
  expect(world.record.find(e => e.kind === "phone-presented")?.sender).toContain("Alex (@");
  expect(learned).toEqual(["p-q-I'm here", "p-q-I'm here"]);
  expect(recentExperience(world, "q", view.minute + 2)).toContain("saw text from Alex");
});

it("keeps a single physical entrance item within reach in its room, across pickups and new visits", () => {
  const { world } = errand(["A picture of scissors."], ["cloth shopping tote", "spray bottle"]);
  const atDoor = (id: string) => world.targets(id).fields["take.item"];
  const verbs = (id: string) => handoffTools({ world, acted() {}, wake() {} }, id, (fields, key) => String(Reflect.get(fields, key) ?? ""));
  expect(world.roomOf("q")).toBe("living room");
  world.of("p").spot = "kitchen";
  world.of("q").spot = "living room";
  expect(atDoor("p")).toEqual(["none"]);
  expect(verbs("p").take({ item: "tote" })).toMatch(/Nothing/);
  expect(atDoor("q")).toEqual(["cloth shopping tote", "spray bottle"]);
  expect(verbs("q").take({ item: "tote" })).toContain("take the cloth shopping tote");
  expect(world.record.find(e => e.kind === "take")).toMatchObject({ openingItem: "entry/flat/0", count: 1 });
  const key = world.of("q").items[0]?.id;
  world.settle(new Map([["q", "flat"], ["p", "market"]]));
  expect(world.of("p").spot).toBe("doorway");
  expect(atDoor("p")).toEqual(["spray bottle"]);
  expect(verbs("p").take({ item: "tote" })).toMatch(/Nothing/);
  Object.assign(world.of("p"), { spot: "outside", outside: true });
  expect(world.roomOf("p")).toBe("outside");
  expect(atDoor("p")).toEqual(["none"]);
  expect(verbs("p").take({ item: "spray bottle" })).toMatch(/Nothing/);
  expect(world.inSight("p", "q")).toBe(false);
  expect(verbs("q").hand({ item: "tote", to: "door" })).toContain("doorway");
  Object.assign(world.of("p"), { spot: "doorway", outside: false });
  expect(verbs("p").take({ item: "tote" })).toContain("take the cloth shopping tote");
  expect(world.of("p").items[0]?.id).toBe(key);
  expect(world.of("q").items).toEqual([]);
  expect(world.record.filter(e => e.kind === "take").at(-1)?.openingItem).toBeUndefined();
  expect(atDoor("p")).toEqual(["spray bottle"]);
});

it("never confirms an unseen listener or private reception to the speaker", () => {
  const { world } = errand();
  world.of("p").spot = "kitchen";
  world.of("q").spot = "bedroom";
  for (const volume of ["normal", "whisper", "shout"] as const) {
    expect(speechFeedback(world, "p", volume)).not.toContain("Pat");
  }
  world.of("q").spot = "kitchen";
  expect(speechFeedback(world, "p", "normal")).toContain("Within earshot: Pat.");
});

it("puts an item on a visible desk once and lets others find and take it in the right room", () => {
  const { world, spec, view } = errand();
  const ops = (id: string) => handoffTools({ world, acted() {}, wake() {} }, id, (params, key) => String(Reflect.get(params, key) ?? ""));
  const item = { id: "a-book", label: "drawing book", kind: "tool", count: 1 } as const;
  world.addItem("p", item);
  world.of("p").spot = "kitchen";
  world.of("q").spot = "living room";
  expect(world.targets("p").fields["hand.to"]).toContain("fridge");
  expect(world.targets("p").fields["hand.to"]).not.toContain("desk");
  expect(ops("p").hand({ to: "desk", item: "book" })).toContain("living room");
  for (const to of ["pantry", "in the fridge"]) expect(ops("p").hand({ to, item: "book" })).toContain("unpack groceries");
  expect(world.left).toEqual([]);
  world.of("p").spot = "sofa";
  expect(world.targets("p").fields["hand.to"]).toContain("desk");
  expect(world.targets("p").fields["hand.to"]).not.toContain("sewing table");
  expect(ops("p").hand({ to: "sewing table", item: "book" })).toContain("no sewing table");
  expect(ops("p").hand({ to: "@pat", item: "book" })).toContain("hold out");
  expect(ops("p").hand({ to: "on the desk", item: "book" })).toContain("on the desk");
  expect(world.of("p").items).toEqual([]);
  expect(world.offers).toEqual([]);
  expect(world.left).toMatchObject([{ item, spot: "desk" }]);
  expect(recentExperience(world, spec.id, view.minute)).toContain("left drawing book at Home (desk)");
  world.of("q").spot = "bedroom";
  expect(ops("q").take({ item: "book" })).toContain("Nothing");
  world.of("q").spot = "living room";
  const seen = world.wakeInput("q", { posts: [], messages: 0, reach: [] });
  expect(seen.things.join(" ")).toContain("drawing book on the desk (take)");
  expect(ops("q").take({ item: "book" })).toContain("You take");
  expect(world.of("q").items).toEqual([item]);
  expect(world.left).toEqual([]);
  expect(ops("p").take({ item: "book" })).toContain("Nothing");
  expect(world.record.find(e => e.kind === "take")).toMatchObject({
    spot: "desk", transferId: world.record.find(e => e.kind === "leave-item")?.transferId,
  });
});

it("shares a studio for speech, sight and attention but keeps work and transfers within arm’s reach", () => {
  const { world, view } = errand([], [], ["open room"]);
  const hand = handoffTools({ world, acted() {}, wake() {} }, "p", (fields, key) => String(Reflect.get(fields, key) ?? "")).hand;
  world.of("p").spot = "kitchen";
  world.of("q").spot = "bedroom";
  expect(world.roomOf("p")).toBe("open room");
  expect(world.roomOf("q")).toBe("open room");
  expect(world.inSight("p", "q")).toBe(true);
  expect(world.nextTo("p", "q")).toBe(false);
  expect(world.wakeInput("p", { posts: [], messages: 0, reach: [] }).spots).not.toContain("open room");
  expect(world.targets("p").fields["use.thing"]).toContain("kettle");
  expect(world.targets("q").fields["use.thing"]).not.toContain("kettle");
  expect(physicalContext(world, "p", view)).toMatch(/one open room.*In talking range: Pat/);
  expect(world.speak("p", "Tea?", "normal", "q").heardDetails).toMatchObject([{ band: "clear" }]);
  expect(world.record.find(e => e.kind === "say")).toMatchObject({ room: "open room", zone: "kitchen" });
  world.addItem("p", { id: "tea", label: "tea", count: 1, kind: "goods" });
  expect(hand({ to: "@pat", item: "tea" })).toContain("Nobody is close enough");
  world.of("q").spot = "kitchen";
  expect(hand({ to: "@pat", item: "tea" })).toContain("You hold out tea");
  world.of("q").spot = "bathroom";
  expect(world.roomOf("q")).toBe("bathroom");
  expect(world.inSight("p", "q")).toBe(false);
  expect(world.nextTo("p", "q")).toBe(false);
  expect(world.speak("p", "Hello?", "normal", "q").heardDetails.some(d => d.band === "clear")).toBe(false);
});

it("retains an updated errand through a polite closing without exposing unheard or unrelated speech", () => {
  const { world, view, event } = errand();
  Object.assign(view, { where: () => ({ place: "market", moving: false }) });
  const heard = { read: true, band: "clear", minute: 561, who: "Pat", speaker: "Pat", called: true, place: "neighbor" } as const;
  world.of("p").heard.push(
    { ...heard, line: "1", text: "I'm fine for milk and bread. Just eggs." },
    { ...heard, line: "2", text: "Thank you." },
    { ...heard, line: "3", text: "Different request.", read: false },
    { ...heard, line: "4", text: "Distant voice.", band: "partial" },
    { ...heard, line: "5", text: "Private aside.", called: false },
  );
  event(26, "notice", "market");
  world.log("phone-presented", { agent: "p", from: "q", text: "Get oat milk instead.", via: "prompt" });
  for (let i = 0; i < 8; i++) event(27 + i, "arrive", "market");
  const past = recentExperience(world, "p", view.minute);
  expect(past).toContain("I'm fine for milk and bread. Just eggs.");
  expect(past).toContain("Thank you.");
  expect(past).toContain("saw text from Pat “Get oat milk instead.” (text only, no attachments)");
  expect(past).not.toMatch(/Different request|Distant voice|Private aside/);
  expect(recentExperience(world, "p", view.minute + 181)).not.toMatch(/milk|Thank you/);
});

it("keeps itemized prices private to the buyer and falls back for an inconsistent or legacy receipt", () => {
  const { world, view } = errand();
  const fields = { action: "pay basket in cash", item: "bread and lentils", sum: 240, place: "market",
    goods: [{ label: "bread", count: 1, unitPrice: 60, note: "for Pat" }, { label: "lentils", count: 2, unitPrice: 90 }] };
  world.log("bank", { ...fields, agent: "p" });
  expect(recentExperience(world, "p", view.minute + 32)).toContain("paid $240 for bread (for Pat) $60, 2x lentils $90 each");
  expect(recentExperience(world, "q", view.minute + 32)).not.toContain("lentils");
  world.log("bank", { ...fields, agent: "q", sum: 100 });
  expect(recentExperience(world, "q", view.minute + 32)).toContain("paid $100 for bread and lentils");
  expect(recentExperience(world, "q", view.minute + 32)).not.toContain("$90");
});

it("distinguishes two cash deposits and a direct offer, and never takes a different amount", () => {
  const { world } = errand();
  const verbs = (id: string) => handoffTools({ world, acted() {}, wake() {} }, id, (fields, key) => String(Reflect.get(fields, key) ?? ""));
  for (const id of ["p", "q"]) world.of(id).spot = "doorway";
  world.of("p").items = [{ id: "purse", kind: "money", label: "cash", count: 600 }];
  const heard = { read: true, band: "clear", minute: 560, who: "Pat", speaker: "Pat", called: true, place: "flat" } as const;
  world.of("p").heard.push({ ...heard, line: "a", text: "It was $147, plus 260 pesos. Not $608." },
    { ...heard, line: "b", text: "I have $41.", read: false }, { ...heard, line: "c", band: "partial", text: "$53" });
  const options = world.targets("p").fields["hand.item"];
  expect(options).toEqual(expect.arrayContaining(["cash 1", "cash 20", "cash 147", "cash 260", "cash 600"]));
  for (const n of [41, 53, 608]) expect(options).not.toContain("cash " + n);
  for (const n of [147, 260]) expect(verbs("p").hand({ item: "cash " + n, to: "door" })).toContain("leave cash");
  expect(verbs("p").hand({ item: "cash 10", to: "@pat" })).toContain("hold out");
  expect(world.targets("q").fields["take.item"]).toEqual(expect.arrayContaining(["cash 147", "cash 260", "cash 10"]));
  expect(verbs("q").take({ item: "cash 200" })).toContain("Nothing");
  expect(verbs("q").take({ item: "cash 260" })).toContain("cash 260");
  expect(world.left.map(d => d.item.count)).toEqual([147]);
  expect(world.offers).toHaveLength(1);
  expect(verbs("q").take({ item: "cash 10" })).toContain("take cash 10");
  expect(world.of("q").items.find(i => i.kind === "money")?.count).toBe(270);
  expect(world.of("p").items.find(i => i.kind === "money")?.count).toBe(183);
});
