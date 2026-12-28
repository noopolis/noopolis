import { describe, expect, test } from "vitest";
import { loadMindModule } from "./mind-payload.ts";
import {
  addProspectiveIntention, hybridCoalaRecall, listTypedMemories, parseCoalaEntry,
  upsertProceduralRule, upsertSemanticBelief, upsertTheoryOfMind,
} from "./society-coala-memory.ts";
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
