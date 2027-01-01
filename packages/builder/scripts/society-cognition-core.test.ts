import { describe, expect, test } from "vitest";
import { loadMindModule } from "./mind-payload.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import {
  addProspectiveIntention, hybridCoalaRecall, listTypedMemories, parseCoalaEntry,
  upsertProceduralRule, upsertSemanticBelief, upsertTheoryOfMind,
} from "./society-coala-memory.ts";
import { createCognitionBridge, type CognitionFeedEntry, type CognitionWorld } from "./society-cognition-bridge.ts";
import { createInteroceptionSystem } from "./society-interoception.ts";
import { listMemories, memoryLedgerText } from "./society-memory.ts";
import { resolveMindConfig } from "./society-mind-config.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { societyModule } from "./society-payload.ts";
import { createSurpriseSystem, type SurpriseObservation } from "./society-surprise.ts";

const seed = "replay";
const stationary = () => ({ moving: false });
const awake = () => false;
const bodies = () => createInteroceptionSystem({ seed, agents: [{ id: "a" }, { id: "b" }] });

test("fidelity defaults respect parts and explicit switches", () => {
  expect(resolveMindConfig({ preset: "lite" }, true)).toEqual({
    sleep: true, dreams: false, habits: false, homeProps: true, epistemicShops: true,
    interoception: false, pantry: false, surprise: false, coalaMemory: false,
    concordiaComponents: false, theoryOfMind: false, deliberation: "s1", psyche: "none",
  });
  const everyday = resolveMindConfig();
  expect(everyday).toEqual(resolveMindConfig({ preset: "everyday" }));
  expect(everyday).toMatchObject({ psyche: "none", deliberation: "adaptive" });
  expect(Object.values(everyday)).not.toContain(false);
  expect(resolveMindConfig({ preset: "deep" })).toEqual({ ...everyday, psyche: "bdi" });
  expect(resolveMindConfig({}, true).psyche).toBe("jungian");
  expect(resolveMindConfig({ preset: "deep" }, true).psyche).toBe("jungian");
  expect(resolveMindConfig({ psyche: "ifs", deliberation: "s2", overrides: { pantry: false } }, true))
    .toEqual({ ...everyday, psyche: "ifs", deliberation: "s2", pantry: false });
});

describe("body budget", () => {
  test("elapsed minutes drive deficits and meals relieve them", () => {
    const body = bodies();
    body.step(480, stationary, awake);
    expect(body.describe("a")).toBe("");
    const initial = body.stateOf("a");
    body.step(730, stationary, awake);
    expect(body.describe("a")).toMatch(/hungry.*thirsty/);
    const hungry = body.stateOf("a");
    expect(hungry?.hunger).toBeCloseTo((initial?.hunger ?? 0) + 0.55);
    body.step(730, stationary, awake);
    expect(body.stateOf("a")).toEqual(hungry);
    body.noteEat("a");
    body.noteDrink("a", true);
    expect(body.describe("a")).toBe("");
    expect(body.stateOf("a")?.lastMealMin).toBe(730);
    expect(body.stateOf("a")?.arousal).toBeGreaterThan(0.35);
    expect(body.stateOf("a")?.valence).toBeGreaterThan(hungry?.valence ?? 0);
    expect(body.describe("b")).toContain("hungry");
  });

  test("stress, dreams and surprise change affect, then sleep restores it", () => {
    const body = bodies();
    body.step(0, stationary, awake);
    body.noteSocialTone("a", -0.5, 0.5);
    expect(body.describe("a")).toContain("tense");
    body.noteSurprise("a", 1);
    expect(body.stateOf("a")?.arousal).toBeCloseTo(0.9);
    expect(body.stateOf("a")?.stress).toBeCloseTo(0.88);
    body.noteDreamMood("a", "dread", 1);
    expect(body.stateOf("a")).toMatchObject({ stress: 1, valence: -1 });
    body.step(400, stationary, (id) => id === "a");
    expect(body.stateOf("a")?.fatigue).toBe(0);
    expect(body.stateOf("a")?.stress).toBeLessThan(0.11);
    expect(body.describe("a")).toBe("");
    expect(body.stateOf("b")).toMatchObject({ hunger: 1, hydration: 1 });
  });
});

test("household stocks replay, stay private and change only for matching goods", () => {
  const homes = ["a", "b"];
  const pantry = createPantrySystem({ seed, homes });
  const other = pantry.stockOf("b");
  expect(pantry.stockOf("a")).toEqual(createPantrySystem({ seed, homes }).stockOf("a"));
  for (const home of homes) {
    const low = Object.values(pantry.stockOf(home) ?? {}).filter((count) => count <= 1);
    expect([1, 2]).toContain(low.length);
    expect(pantry.describe(home, "kitchen")).toMatch(/out of|low on/);
    expect(pantry.describe(home, "hall")).toBe("");
  }
  const before = pantry.stockOf("a");
  pantry.restock("a", ["Yerba Mate", "Café", "fruit", "vegetables", "soap"]);
  for (const action of ["make mate", "make coffee", "get snack", "cook"]) {
    expect(pantry.consume("a", action)).toBe(true);
  }
  expect(pantry.stockOf("a")).toEqual(before);
  for (let i = 0; i < 10; i++) pantry.consume("a", "flour");
  expect(pantry.consume("a", "flour")).toBe(false);
  expect(pantry.describe("a", "kitchen")).toMatch(/out of [^.]*flour/);
  pantry.restock("a", ["Wheat flour 1kg", "flour"]);
  expect(pantry.describe("a", "kitchen")).not.toContain("flour");
  expect(pantry.stockOf("b")).toEqual(other);
});

describe("prediction error", () => {
  const cases: [string, SurpriseObservation][] = [
    ["social", { speech: "Don't tell anyone!" }], ["social", { tone: -1 }],
    ["social", { texts: ["Call me"] }], ["epistemic", { blockedAction: "enter" }],
    ["epistemic", { outOfStock: ["flour"] }], ["bodily", { stress: 0.95 }],
    ["bodily", { health: "cough" }], ["bodily", { nightmareWake: true }],
    ["prospective", { overduePromise: "visit" }], ["prospective", { blockedPlan: "travel" }],
    ["novelty", { passing: ["Lee"] }], ["novelty", { alerts: ["closure"] }],
  ];
  test.each(cases)("%s habituates to %j independently per observer", (category, obs) => {
    const { evaluate } = createSurpriseSystem({ seed });
    const first = evaluate("a", obs);
    expect(first.category).toBe(category);
    expect(first.reasons.length).toBeGreaterThan(0);
    expect(first.score).toBeGreaterThan(0.3);
    expect(first.score).toBeLessThanOrEqual(1);
    expect(evaluate("a", obs).score).toBeLessThan(first.score);
    expect(evaluate("b", obs)).toEqual(createSurpriseSystem({ seed }).evaluate("b", obs));
  });

  test("only compare shelves and peers seen in the same room", () => {
    const { evaluate } = createSurpriseSystem({ seed });
    const scene = { place: "shop", room: "aisle", peers: [], shelves: ["milk"] };
    expect(evaluate("a", scene).score).toBe(0);
    expect(evaluate("a", { ...scene, room: "checkout", shelves: [] }).score).toBe(0);
    expect(evaluate("a", { place: "shop", room: "aisle" }).score).toBe(0);
    expect(evaluate("a", { ...scene, shelves: [] }).category).toBe("epistemic");
    expect(evaluate("a", { ...scene, peers: ["Lee"] }).category).toBe("novelty");
    expect(evaluate("a", { ...scene, place: "another shop" }).score).toBe(0);
    expect(evaluate("a", { ...scene, room: "dairy" }).reasons).toEqual(["Moved: milk"]);
  });
});

describe("cognition bridge", () => {
  const bridge = async (brief: string) => {
    const mind = societyModule({ ...await loadMindModule() });
    const logs: { kind: string; fields: Record<string, unknown> }[] = [];
    const me: ReturnType<CognitionWorld["of"]> = { items: [], heard: [] };
    const at = { id: "shop", name: "Shop", kind: "shop" };
    const world: CognitionWorld = {
      of: () => me, placeOf: () => at, roomOf: () => undefined, sleeping: () => false, passingNear: () => [], nameOf: (id) => id,
      log: (kind, fields) => { logs.push({ kind, fields }); },
    };
    const spec: AgentMindSpec = { id: "a", name: "Lucía", body: "llm", rules: "deterministic", voice: false, home: "flat", brief };
    const cognition = createCognitionBridge({
      mind, agents: [spec], homes: ["flat"], seed, view: { minute: 540, time: "09:00", places: [], where: () => ({ moving: false }) },
      world: () => world, askS2: () => null, track: (work) => work, mindConfig: { deliberation: "s1", overrides: { coalaMemory: false } },
    });
    const wake = async (...heardLines: string[]) => {
      logs.length = 0;
      await cognition.prepareWake(spec, { sleepText: "", healthText: "", situation: "", presentNames: [], heardLines });
      return logs.find((entry) => entry.kind === "surprise")?.fields;
    };
    return { cognition, logs, me, at, wake };
  };

  test("a moved shelf surprises on the first visit and logs belief revision after surprise", async () => {
    const mind = societyModule({ ...await loadMindModule() });
    const logs: { kind: string; fields: Record<string, unknown> }[] = [];
    const world: CognitionWorld = {
      of: () => ({ items: [], heard: [] }), placeOf: () => ({ id: "shop", name: "Shop", kind: "shop" }), roomOf: () => "aisle 2",
      sleeping: () => false, passingNear: () => [], nameOf: (id) => id, log: (kind, fields) => { logs.push({ kind, fields }); },
    };
    const spec: AgentMindSpec = { id: "a", name: "Lucía", body: "llm", rules: "deterministic", voice: false, home: "flat", brief: "Buy flour." };
    const feed: CognitionFeedEntry[] = [];
    const cognition = createCognitionBridge({
      onCognition: (id, entry) => { expect(id).toBe("a"); feed.push(entry); },
      mind, agents: [spec], homes: ["flat"], seed, view: { minute: 540, time: "09:00", places: [], where: () => ({ moving: false }) },
      world: () => world, askS2: () => null, track: (work) => work, mindConfig: { deliberation: "s1", overrides: { coalaMemory: true } },
    });
    cognition.onShopSense("a", "Shop", "aisle 2", ["Pureza 0000 flour"], [], [{ label: "Pureza 0000 flour", category: "flour", from: "aisle 1" }]);
    cognition.onShopSense("a", "Shop", "dairy", ["milk"], [], []);
    expect(logs).toEqual([]);
    await cognition.prepareWake(spec, { sleepText: "", healthText: "", situation: "", presentNames: [], heardLines: [] });
    const kinds = logs.map((e) => e.kind);
    expect(kinds.indexOf("surprise")).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf("belief_update")).toBeGreaterThan(kinds.indexOf("surprise"));
    const surprise = logs.find((e) => e.kind === "surprise")?.fields;
    expect(surprise).toMatchObject({ category: "epistemic", reasons: ["Moved: Pureza 0000 flour (now in aisle 2, moved from aisle 1)"] });
    expect(surprise?.["score"]).toBeGreaterThanOrEqual(0.55);
    cognition.onDream("a", "calm", 0.4);
    expect(feed.map(entry => entry.kind)).toEqual(["surprise", "belief", "dream"]);
    expect(feed[0]?.score).toEqual(surprise?.["score"]);
  });

  test("an empty shelf surprises only someone with a reason to want the item", async () => {
    const { cognition, wake } = await bridge("Buy flour for fresh bread.");
    const sense = (...empty: string[]) => { cognition.onShopSense("a", "Shop", "aisle 2", [], empty, []); };
    sense("alcohol gel", "fresh fish");
    expect(await wake()).toBeUndefined();
    sense("alcohol gel", "Pureza 0000 flour");
    expect(await wake()).toMatchObject({ reasons: ["Missing: Pureza 0000 flour"] });
    sense("alcohol gel");
    expect(await wake("Nico: Any alcohol left?")).toMatchObject({ category: "epistemic", reasons: ["Missing: alcohol gel"] });
  });

  test("unpacking preserves separately marked purchases unless the holder explicitly includes them", async () => {
    const { cognition, me, logs, at } = await bridge("");
    Object.assign(at, { id: "flat", name: "Flat", kind: "home" });
    const milk = { label: "whole milk", kind: "goods", count: 1 };
    const parcel = { ...milk, delivery: { agent: "p", name: "Pat Lee" } };
    const own = { ...milk, delivery: { agent: "a", name: "Alex" } };
    me.items = [parcel, milk, own];
    cognition.onUse("a", "table", "unpack groceries", "one");
    expect(me.items).toEqual([parcel]);
    expect(logs.find(e => e.kind === "unpacked")?.fields).toMatchObject({
      goods: [{ label: milk.label, count: 1 }, { label: milk.label, count: 1, forAgent: "a" }],
    });
    cognition.onUse("a", "table", "unpack groceries", "two");
    expect(me.items).toEqual([parcel]);
    cognition.onUse("a", "table", "unpack all groceries", "three");
    expect(me.items).toEqual([]);
    expect(logs.filter(e => e.kind === "unpacked").map(e => e.fields)).toMatchObject([
      { taskId: "one" }, { taskId: "three", goods: [{ label: milk.label, count: 1, forAgent: "p" }] },
    ]);
  });

  test("unpacking two cartons credits twelve eggs once without changing the count of packages moved", async () => {
    const { cognition, logs, me, at } = await bridge("");
    const label = "half-dozen eggs";
    Object.assign(at, { id: "flat", name: "Flat", kind: "home" });
    me.items = [{ label, kind: "goods", count: 2 }];
    cognition.onUse("a", "table", "unpack groceries", "first");
    cognition.onUse("a", "table", "unpack groceries", "again");
    expect(me.items).toEqual([]);
    expect(logs).toMatchObject([
      { kind: "pantry", fields: { action: "pantry-restocked", item: "eggs", sourceLabel: label, added: 12, taskId: "first" } },
      { kind: "unpacked", fields: { taskId: "first", tracksStock: true, goods: [{ label, count: 2 }] } },
    ]);
  });

  test("groceries stay in hand at the door and reach the pantry when unpacked", async () => {
    const { cognition, logs, me, at } = await bridge("");
    const phone = { label: "phone", kind: "tool", count: 1 };
    const other = { label: "wrapped mints", kind: "goods", count: 1 };
    me.items = [phone, other, { label: "Pureza 0000 flour", kind: "goods", count: 2 }];
    Object.assign(at, { id: "flat", name: "Flat", kind: "home" });
    cognition.onArrive("a", "flat", "Flat");
    expect(me.items).toHaveLength(3);
    expect(logs).toEqual([]);
    cognition.onUse("a", "table", "unpack groceries", "task-1");
    expect(me.items).toEqual([phone, other]);
    expect(logs).toEqual([
      { kind: "pantry", fields: expect.objectContaining({ action: "pantry-restocked", item: "flour", added: 2, taskId: "task-1", agent: "a", sourceLabel: "Pureza 0000 flour" }) },
      { kind: "unpacked", fields: { agent: "a", place: "flat", taskId: "task-1", tracksStock: true, goods: [{ label: "Pureza 0000 flour", count: 2 }] } },
    ]);
    cognition.onUse("a", "table", "unpack groceries");
    expect(logs).toHaveLength(2);
  });
});

describe("CoALA over Mneme", () => {
  test("revision tombstones the old registration and keeps kinds independent", async () => {
    const mind = societyModule({ ...await loadMindModule() });
    const id = "coala-test";
    await upsertSemanticBelief(mind, id, "flour", "In aisle one");
    const [old] = await listMemories(mind, id);
    expect(old?.text).toBe("[semantic:flour] In aisle one");
    await upsertSemanticBelief(mind, id, "flour", "In aisle two");
    const events = (await memoryLedgerText(mind, id)).trim().split("\n")
      .map((line) => JSON.parse(line) as { type: string; parentEventIds?: string[] });
    expect(events).toContainEqual(expect.objectContaining({
      type: "memory.forgotten", parentEventIds: expect.arrayContaining([old?.id]),
    }));
    await upsertProceduralRule(mind, id, "flour", "Sift first");
    await upsertTheoryOfMind(mind, id, "Lee", "Prefers quiet");
    await addProspectiveIntention(mind, id, "09:00", "Call");
    await addProspectiveIntention(mind, id, "09:00", "Leave");
    const typed = await listTypedMemories(mind, id);
    expect(typed.map((entry) => entry.text)).toEqual(["Leave", "Call", "Prefers quiet", "Sift first", "In aisle two"]);
    expect(typed.map((entry) => entry.kind)).toEqual(["prospective", "prospective", "tom", "procedural", "semantic"]);
    expect(hybridCoalaRecall(typed, "", { time: "09:00" })).toEqual(["Leave", "Call"]);
  });

  test("person and clock triggers bypass ranking while respecting privacy", () => {
    const entries = [
      { id: "1", text: "[prospective:Lee] Return book" },
      { id: "2", text: "[tom:Lee] Likes cycling" },
      { id: "3", text: "[prospective:12:30] Leave" },
      { id: "4", text: "[tom:Lee] Private", secret: true },
    ];
    expect(hybridCoalaRecall(entries, "", { time: "12:31", presentPeople: ["Leena"] })).toEqual([]);
    expect(hybridCoalaRecall(entries, "", { time: "12:30", presentPeople: ["lee"], limit: 1 }))
      .toEqual(["Return book", "Likes cycling", "Leave"]);
    expect(parseCoalaEntry({ id: "5", text: "Plain" }).kind).toBe("episodic");
  });

  test("concept matches, length normalization and episodic decay influence ranking", () => {
    const texts = ["rent", "fever", "milk", "bed", "trust"];
    const entries = texts.map((text) => ({ id: text, text }));
    expect(["money", "doctor", "grocery", "dream", "secret"].map((cue) => hybridCoalaRecall(entries, cue)[0]))
      .toEqual(texts);
    const memories = ["cat outside beyond garden wall", "cat ran", "cat slept"].map((text) => ({ id: text, text }));
    expect(hybridCoalaRecall(memories, "cat")).toEqual(["cat ran", "cat slept", "cat outside beyond garden wall"]);
  });
});

test("stakes survive familiarity and walking together suppresses arrival surprise", () => {
  const { evaluate } = createSurpriseSystem({ seed });
  const observe = (obs: SurpriseObservation) => evaluate("a", { place: "store", ...obs });
  observe({ peers: [] });
  expect(observe({ peers: ["Jo"], recentCompanions: ["Jo"] }).reasons).toEqual([]);
  expect(observe({ texts: ["ok", "thanks"] }).score).toBe(0);
  for (let i = 0; i < 3; i++) {
    expect(observe({ texts: ["Can you get milk?"] }).score).toBeGreaterThanOrEqual(0.46);
    expect(observe({ speech: "Mom, I'm scared." }).score).toBeGreaterThanOrEqual(0.5);
    expect(observe({ blockedAction: "door shut" }).score).toBeGreaterThanOrEqual(0.48);
  }
});

test("eggs and pasta restock independently from milk and flour", () => {
  const pantry = createPantrySystem({ homes: ["flat"], seed });
  const before = pantry.stockOf("flat")!;
  pantry.restock("flat", ["eggs", "noodles"]);
  const after = pantry.stockOf("flat")!;
  expect(after).toMatchObject({ flour: before.flour, milk: before.milk });
  expect(after.eggs).toBeGreaterThan(before.eggs);
  expect(after.pasta).toBeGreaterThan(before.pasta);
});

test("adaptive reflection sees only the last six actions, including who walked along", async () => {
  const mind = societyModule({ ...await loadMindModule() });
  const spec: AgentMindSpec = { id: "a", name: "Alex", body: "llm", rules: "deterministic", voice: false, home: "flat" };
  const world: CognitionWorld = {
    of: () => ({ items: [], heard: [] }), placeOf: () => undefined, roomOf: () => undefined,
    sleeping: () => false, passingNear: () => [], nameOf: id => id, log: () => {},
  };
  let prompt = "";
  const cognition = createCognitionBridge({
    mind, agents: [spec], homes: ["flat"], seed, view: { minute: 540, time: "09:00", places: [], where: () => ({ moving: false }) },
    world: () => world, track: work => work, mindConfig: { overrides: { coalaMemory: false } },
    askS2: () => async (_, text) => { prompt = text; return '{"thought":"I should check the bag."}'; },
  });
  const felt = cognition.needs("a");
  expect(felt?.hunger).toBeGreaterThan(0.1);
  cognition.onUse("a", "table", "eat", "t");
  expect(cognition.needs("a")?.hunger).toBeLessThan(felt?.hunger ?? 0);
  expect(felt?.hunger).toBeGreaterThan(0.1);
  expect(cognition.needs("nobody")).toBeUndefined();
  for (const text of ["old action", "walks to shop with Sam", "gets milk", "pays $140", "goes home", "hands over bag", "washes hands"]) {
    cognition.remember("a", text);
  }
  cognition.onBlocked("a", "door shut");
  await cognition.prepareWake(spec, { sleepText: "", healthText: "", situation: "", presentNames: [], heardLines: [] });
  expect(prompt).toContain("walks to shop with Sam");
  expect(prompt).toContain("washes hands");
  expect(prompt).not.toContain("old action");
});

test("kitchen portions are reserved once, released on interruption and consumed only on completion", () => {
  const pantry = createPantrySystem({ homes: ["home"], seed });
  const coffee = pantry.stockOf("home")?.coffee;
  while (pantry.consume("home", "tea")) { /* exhaust the tea */ }
  expect(pantry.stockOf("home")?.coffee).toBe(coffee);
  expect(pantry.reserve("home", "make tea", "missing")).toContain("No free portion");
  pantry.restock("home", ["tea"]);
  expect(pantry.reserve("home", "make tea", "first")).toBeUndefined();
  expect(pantry.reserve("home", "make tea", "another")).toContain("No free portion");
  expect(pantry.stockOf("home")?.tea).toBe(1);
  pantry.settle("first", false);
  expect(pantry.reserve("home", "make tea", "second")).toBeUndefined();
  pantry.settle("second", true);
  pantry.settle("second", true);
  expect(pantry.stockOf("home")?.tea).toBe(0);
  expect(pantry.reserve("home", "cook", "cooking")).toBeUndefined();
  expect(pantry.contents("home")).toContain("prepared 0");
  pantry.settle("cooking", true);
  expect(pantry.contents("home")).toContain("prepared 1");
  const before = pantry.stockOf("home");
  expect(pantry.reserve("home", "eat", "meal")).toBeUndefined();
  pantry.settle("meal", true);
  expect(pantry.contents("home")).toContain("prepared 0");
  expect(pantry.stockOf("home")).toEqual(before);
});
