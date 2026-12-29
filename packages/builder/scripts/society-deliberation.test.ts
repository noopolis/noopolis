import { describe, expect, it } from "vitest";
import type { WakeParts } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import { createAutonomy } from "./society-autonomy.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { assembleMindComponents, createPlanStore, DEFAULT_MIND_COMPONENTS, LINE_CAP, type MindComponentContext } from "./society-components.ts";
import { hasThoughtLeak, parseDeliberationReply, runSystem2Deliberation, shouldRunSystem2, type DeliberationGateInput } from "./society-deliberation.ts";
import { deriveCognitiveStyle, getPsychePlugin, type CognitiveStyle, type PsycheLens } from "./society-psyche.ts";
import { societyModule } from "./society-payload.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const person = (id: string, name: string, extra: Partial<AgentMindSpec> = {}): AgentMindSpec =>
  ({ id, name, body: "llm", rules: "deterministic", voice: false, home: "flat", ...extra });
const mara = person("mara", "Mara", { role: "Primary school teacher", age: 32, story: "Careful with money.", parts: [{ name: "Shadow", voice: "Suspects a money problem." }] });
const julian = person("julian", "Julián", { role: "Sound engineer", age: 34, story: "Stays up late mixing. Anxious about the rent." });
const alma = person("alma", "Alma", { role: "Third grader", age: 8 });
const LENSES: PsycheLens[] = ["none", "jungian", "bdi", "ifs", "big5"];
const SEEDS = Array.from({ length: 20 }, (_none, at) => "seed-" + at);

describe("cognitive style", () => {
  it("replays for a seed, stays within 0..1 and varies a little between seeds", () => {
    expect(deriveCognitiveStyle(mara, "a")).toEqual(deriveCognitiveStyle(mara, "a"));
    expect(new Set(SEEDS.map((seed) => deriveCognitiveStyle(mara, seed).reflectionBias)).size).toBeGreaterThan(5);
    for (const seed of SEEDS) for (const spec of [mara, julian, alma]) {
      const { ocean, ...own } = deriveCognitiveStyle(spec, seed);
      for (const value of [...Object.values(own), ...Object.values(ocean)]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it("sets a child, a teacher and an anxious night owl apart whatever the seed", () => {
    for (const seed of SEEDS) {
      const child = deriveCognitiveStyle(alma, seed), teacher = deriveCognitiveStyle(mara, seed), owl = deriveCognitiveStyle(julian, seed);
      expect(child.impulsivity).toBeGreaterThan(teacher.impulsivity);
      expect(child.reflectionBias).toBeLessThan(teacher.reflectionBias);
      expect(owl.ocean.neuroticism).toBeGreaterThan(teacher.ocean.neuroticism);
      expect(teacher.ocean.conscientiousness).toBeGreaterThan(child.ocean.conscientiousness);
    }
  });
});

describe("psyche lenses", () => {
  const style = deriveCognitiveStyle(mara, "s");

  it("frames each lens differently, without theory words in what the person reads", () => {
    for (const lens of LENSES) {
      const plugin = getPsychePlugin(lens);
      expect(plugin.id).toBe(lens);
      expect(plugin.dreamFraming(mara)).not.toBe("");
      expect(plugin.systemHint(mara, style).length).toBeLessThan(300);
      expect(plugin.systemHint(mara, style) + plugin.deliberateInstruction(mara, style)).not.toMatch(/system 2|\bbdi\b|jung|archetype|shadow|exile|ocean|neurotic/i);
    }
    expect(new Set(LENSES.map((lens) => getPsychePlugin(lens).deliberateInstruction(mara, style))).size).toBe(LENSES.length);
    expect(getPsychePlugin("none").systemHint(mara, style)).toBe("");
  });

  it("has the bdi lens question assumptions, weigh evidence and compare two options", () => {
    const text = getPsychePlugin("bdi").deliberateInstruction(mara, style);
    for (const step of [/first principles/, /only assuming/, /evidence goes against/, /two concrete things/, /consequence/]) expect(text).toMatch(step);
  });

  it("frames dreams by lens", () => {
    expect(getPsychePlugin("jungian").dreamFraming(mara)).toContain("Shadow (Suspects a money problem.)");
    expect(getPsychePlugin("ifs").dreamFraming(mara)).toMatch(/guarded.*younger/);
    expect(getPsychePlugin("bdi").dreamFraming(mara)).toMatch(/unsolved.*belief/);
    expect(getPsychePlugin("big5").dreamFraming(mara)).toBe(getPsychePlugin("none").dreamFraming(mara));
  });

  it("names only the traits that stand out", () => {
    const middling: CognitiveStyle = { ...style, ocean: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, neuroticism: 0.5 } };
    expect(getPsychePlugin("big5").systemHint(mara, middling)).toBe("");
    expect(getPsychePlugin("big5").systemHint(mara, { ...middling, ocean: { ...middling.ocean, neuroticism: 0.9, extraversion: 0.1 } }))
      .toBe("By temperament you are quieter and glad of time alone; quick to worry. This is a leaning, not a rule.");
  });
});

describe("mind components", () => {
  const all: MindComponentContext = {
    agentId: "mara", nowMin: 600, placeKind: "home", room: "kitchen",
    bodyText: "You are hungry.", sleepText: "You slept badly.", pantryText: "The fridge holds milk and eggs.",
    surpriseScore: 0.6, surpriseReasons: ["Julián is home at noon", "Julián is home at noon"],
    prospectiveCues: ["call Mom"], activePlan: { goal: "mark the homework", steps: ["read", "grade"], updatedMin: 540 },
    tomNotes: ["Julián is avoiding the subject of rent"], deliberationStance: "Ask gently, once.",
    features: { interoception: true, pantry: true, surprise: true, concordiaComponents: true, theoryOfMind: true },
  };

  it("writes one line per piece, in order", () => {
    expect(DEFAULT_MIND_COMPONENTS.map((component) => component.id)).toEqual(["bodyBudget", "pantry", "surprise", "prospective", "activePlan", "theoryOfMind", "stance"]);
    expect(assembleMindComponents(all)).toEqual([
      "You are hungry. You slept badly.",
      "The fridge holds milk and eggs.",
      "Not what you expected: Julián is home at noon.",
      "You meant to do this now: call Mom.",
      "Your plan: mark the homework. Next: read; grade.",
      "Your impression, which may be wrong: Julián is avoiding the subject of rent.",
      "Privately settled (act on it now, never quote it): Ask gently, once.",
    ]);
  });

  it("leaves out what is turned off, elsewhere, expected or empty", () => {
    expect(assembleMindComponents({ ...all, features: {} })).toEqual(["Privately settled (act on it now, never quote it): Ask gently, once."]);
    expect(assembleMindComponents({ agentId: "mara", nowMin: 0, features: all.features })).toEqual([]);
    const lines = assembleMindComponents({ ...all, room: "bedroom", surpriseScore: 0.34 }).join("\n");
    expect(lines).not.toMatch(/fridge|expected/);
    expect(assembleMindComponents({ ...all, placeKind: "shop" }).join("\n")).not.toContain("fridge");
  });

  it("drops repeated lines and never exceeds the cap, keeping the stance", () => {
    const same = { id: "copy", enabled: () => true, render: () => "you are  hungry. You slept badly" };
    expect(assembleMindComponents(all, [...DEFAULT_MIND_COMPONENTS, same])).toHaveLength(7);
    const long: MindComponentContext = { ...all, bodyText: "tired ".repeat(200), pantryText: "beans ".repeat(200) };
    for (const line of assembleMindComponents(long)) expect(line.length).toBeLessThanOrEqual(LINE_CAP);
    for (const cap of [0, 10, 60, 150, 400]) expect(assembleMindComponents(long, undefined, cap).join("\n").length).toBeLessThanOrEqual(cap);
    expect(assembleMindComponents(long, undefined, 150).at(-1)).toContain("Ask gently, once.");
  });
});

describe("a private decision in the wake", () => {
  const settled = "Privately settled (act on it now, never quote it): Ask gently, once.";
  const setup = async () => {
    const mind = societyModule({ ...await loadMindModule() });
    const view: WorldView = { minute: 600, time: "10:00", places: [{ id: "flat", name: "Flat", kind: "home" }], where: () => ({ place: "flat", moving: false }) };
    const world = createWorld({ agents: [mara], view, seed: "s", places: [worldPlace({ id: "flat", name: "Flat", kind: "home" })], wake: () => undefined });
    const { formatDeltaWake } = createAutonomy({ mind, world, view, transport: { roomMessages: () => Promise.resolve({ messages: [] }) }, agents: [mara], seed: "s", track: (work) => work });
    const parts = (news: string[]): WakeParts => ({ time: "10:00", where: "You are in Flat.", rules: [], people: [], things: [], holding: [], reach: [], news, exits: ["shop"] });
    return (news: string[]) => formatDeltaWake(mara, parts(news), "", true).split("\n");
  };

  it("closes both full and delta wakes on its own line, outside the news", async () => {
    const wake = await setup();
    const news = ["You are hungry.", settled, "Julián said: “Hi.”"];
    expect(wake(news).slice(-3)).toEqual(["New: You are hungry. Julián said: “Hi.”", "Exits: shop.", settled]);
    expect(wake(news)).toEqual(["10:00.", "You are hungry.", "Julián said: “Hi.”", settled]);
    expect(wake([settled])).toEqual(["10:00.", settled]);
  });
});

describe("plan store", () => {
  const spec = person("mara", "Mara", { day: [{ at: 480, to: "north-school/room-1" }, { at: 1020, to: "flat" }], meals: [{ kind: "lunch", start: 780, end: 820 }] });

  it("seeds the rest of the day once, on any day of the run", () => {
    const store = createPlanStore();
    expect(store.seedFromSpec(spec, 2 * 1440 + 420)?.steps).toEqual(["go to north school at 08:00", "have lunch at 13:00", "head home at 17:00"]);
    store.set("mara", "rest", ["lie down", "lie down", " "], 500);
    expect(store.seedFromSpec(spec, 600)).toEqual({ goal: "rest", steps: ["lie down"], updatedMin: 500 });
    expect(store.seedFromSpec(alma, 600)).toBeUndefined();
    expect(store.get("alma")).toBeUndefined();
  });

  it("drops the step that was done and ends with the last one", () => {
    const store = createPlanStore();
    store.set("mara", "sort out the rent", ["call the landlord", "talk to Nico about rent"], 500);
    expect(store.advance("mara", "watered the plants")?.steps).toHaveLength(2);
    expect(store.advance("mara", "Talked, a long talk with Nico about the rent")?.steps).toEqual(["call the landlord"]);
    expect(store.advance("mara", "had to call the landlord")).toBeUndefined();
    expect(store.get("mara")).toBeUndefined();
    expect(store.advance("nobody", "anything")).toBeUndefined();
  });
});

describe("the gate between fast and slow thinking", () => {
  const plain: CognitiveStyle = { reflectionBias: 0.5, impulsivity: 0.4, stressSensitivity: 0.4, ocean: deriveCognitiveStyle(mara, "s").ocean };
  const calm: DeliberationGateInput = {
    mode: "adaptive", surpriseScore: 0.1, stress: 0.2, hasConflict: false, hasDueProspective: false, style: plain, nowSec: 10_000, lastS2Sec: 0, seed: "s", agentId: "mara",
  };

  it("never thinks slowly in s1, and does so every minute at most in s2", () => {
    expect(shouldRunSystem2({ ...calm, mode: "s1", surpriseScore: 1, stress: 1, hasConflict: true })).toEqual({ run: false, trigger: "mode:s1", threshold: 1 });
    expect(shouldRunSystem2({ ...calm, mode: "s2", lastS2Sec: 9_940 })).toEqual({ run: true, trigger: "mode:s2", threshold: 0 });
    expect(shouldRunSystem2({ ...calm, mode: "s2", lastS2Sec: 9_941 }).run).toBe(false);
  });

  it("stays fast on a routine turn and slows down for a reason", () => {
    expect(shouldRunSystem2(calm)).toMatchObject({ run: false, trigger: "routine" });
    expect(shouldRunSystem2({ ...calm, surpriseScore: 0.5 })).toMatchObject({ run: true, trigger: "surprise" });
    expect(shouldRunSystem2({ ...calm, hasConflict: true })).toMatchObject({ run: true, trigger: "conflict" });
    expect(shouldRunSystem2({ ...calm, hasDueProspective: true })).toMatchObject({ run: true, trigger: "prospective" });
    expect(shouldRunSystem2({ ...calm, stress: 0.72 })).toMatchObject({ run: true, trigger: "stress" });
  });

  it("waits out the cooldown unless the surprise is acute", () => {
    const recent = { ...calm, hasConflict: true, lastS2Sec: 9_881 };
    expect(shouldRunSystem2({ ...recent, surpriseScore: 0.71 })).toMatchObject({ run: false, trigger: "cooldown" });
    expect(shouldRunSystem2({ ...recent, surpriseScore: 0.72 })).toMatchObject({ run: true, trigger: "surprise:acute" });
    expect(shouldRunSystem2({ ...recent, lastS2Sec: 9_880 }).run).toBe(true);
  });

  it("takes less surprise to stop a reflective person than an impulsive one", () => {
    const reflective = { ...calm, surpriseScore: 0.42, style: { ...plain, reflectionBias: 0.85, impulsivity: 0.2 } };
    const impulsive = { ...calm, surpriseScore: 0.42, style: { ...plain, reflectionBias: 0.2, impulsivity: 0.85 } };
    expect(shouldRunSystem2(reflective).run).toBe(true);
    expect(shouldRunSystem2(impulsive).run).toBe(false);
    expect(shouldRunSystem2(reflective).threshold).toBeCloseTo(0.368);
    expect(shouldRunSystem2(impulsive).threshold).toBeCloseTo(0.628);
  });

  it("gives only a reflective person a rare quiet reflection", () => {
    const pulses = (reflectionBias: number): number => Array.from({ length: 1000 }, (_none, at) =>
      shouldRunSystem2({ ...calm, style: { ...plain, reflectionBias }, nowSec: 10_000 + at * 600 })).filter((gate) => gate.trigger === "solitude").length;
    expect(pulses(0.5)).toBe(0);
    expect(pulses(0.8)).toBeGreaterThan(20);
    expect(pulses(0.8)).toBeLessThan(120);
  });
});

describe("private reflection", () => {
  const full = {
    thought: "He is home early and won't say why.", stance: "Ask once, then let it rest.",
    planUpdate: { goal: "find out about the rent", steps: ["make mate", "ask Julián"] },
    beliefUpdate: { topic: "rent", belief: "It may not be paid." }, prospective: { trigger: "when Julián is alone", note: "ask about Nico's call" },
    tomUpdate: { person: "Julián", belief: "He is embarrassed." }, proceduralUpdate: { habit: "money talk", rule: "never in front of guests" },
  };

  it("asks once with the person, the lens and the moment, and reads every update", async () => {
    const asked: string[][] = [];
    const style = deriveCognitiveStyle(mara, "s");
    const result = await runSystem2Deliberation({
      spec: mara, lens: "bdi", style, situation: "12:10, in the kitchen with Julián.", recentHeard: ["Julián: “Nothing, just tired.”"],
      memories: ["Nico called twice."], surpriseReasons: ["Julián is home at noon"], activePlan: { goal: "mark homework", steps: ["grade"], updatedMin: 0 },
    }, async (system, prompt) => { asked.push([system, prompt]); return "```json\n" + JSON.stringify(full) + "\n```"; });
    expect(result).toEqual(full);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.[0]).toContain(getPsychePlugin("bdi").deliberateInstruction(mara, style));
    expect(asked[0]?.[0]).toContain("stance: one concrete physical or spoken move right now (check a shelf, step back, walk to a room, ask, or stay quiet), under 20 words — never a line to quote verbatim.");
    for (const part of ["in the kitchen", "just tired", "Nico called twice", "home at noon", "mark homework (grade)"]) expect(asked[0]?.[1]).toContain(part);
  });

  it("reads JSON with words around it, a cut-off reply and plain text", () => {
    expect(parseDeliberationReply("<think>hm</think>Here it is:\n" + JSON.stringify(full) + "\nDone.")).toEqual(full);
    expect(parseDeliberationReply("{\"thought\": \"I should \\\"wait\\\".\", \"stance\": \"Say no")).toEqual({ thought: "I should \"wait\"." });
    expect(parseDeliberationReply("I'd better  call Mom\nfirst.")).toEqual({ thought: "I'd better call Mom first." });
    for (const bad of ["", "{}", "[1]", "{\"stance\": \"Wait.\"}", "{\"thought", "As an AI model, I cannot think."]) expect(parseDeliberationReply(bad)).toBeNull();
  });

  it("leaves out updates that are incomplete, off-world or full of theory", () => {
    expect(parseDeliberationReply(JSON.stringify({
      thought: "Fine.", stance: "Let System 2 decide.", planUpdate: { goal: 3, steps: [1, ""] }, beliefUpdate: { topic: "rent" },
      prospective: null, tomUpdate: { person: "Nico", belief: "He is an NPC." }, proceduralUpdate: "none",
    }))).toEqual({ thought: "Fine." });
    expect(parseDeliberationReply(JSON.stringify({ thought: "word ".repeat(400) }))?.thought.length).toBeLessThanOrEqual(600);
  });

  it("cuts a long thought at a whole sentence, else at a whole word", () => {
    const thoughtOf = (thought: string) => parseDeliberationReply(JSON.stringify({ thought }))?.thought ?? "";
    expect(thoughtOf("I should call Mom. ".repeat(40))).toMatch(/^(?:I should call Mom\. )+I should call Mom\.$/);
    expect(thoughtOf("word ".repeat(400))).toMatch(/^(?:word )+word…$/);
    expect(thoughtOf("a".repeat(700))).toHaveLength(600);
  });

  it("thinks in the person's own voice, read past the profile's heading", async () => {
    const systemOf = async (soul?: string): Promise<string> => {
      let asked = "";
      await runSystem2Deliberation({
        spec: { ...mara, ...(soul && { soul }) }, lens: "none", style: deriveCognitiveStyle(mara, "s"), situation: "Home.", recentHeard: [], memories: [], surpriseReasons: [],
      }, async (system) => { asked = system; return "Fine."; });
      return asked;
    };
    expect(await systemOf("# Mara\n\nDry, tidy and a little tired.\nCounts coins.")).toContain("\nInner voice: Dry, tidy and a little tired.\n");
    expect(await systemOf("Blunt.")).toContain("\nInner voice: Blunt.\n");
    expect(await systemOf()).not.toContain("Inner voice");
  });
});

describe("thought leaks", () => {
  it("catches theory words in speech and lets ordinary talk through", () => {
    for (const line of ["My System 2 says no.", "That was a prediction error.", "My allostatic load is high.", "In BDI terms, I want lunch.", "It's Internal Family Systems.",
      "My firefighter part took over.", "That's my shadow archetype.", "It's in my semantic memory.", "I have a prospective intention.", "Here is my belief update."]) expect(hasThoughtLeak(line), line).toBe(true);
    for (const line of ["I feel stressed", "I think she's hiding something", "Part of me wants to stay.", "The firefighter came by.", "The sound system is broken.",
      "I made an error.", "Sit in the shadow.", "I changed my mind."]) expect(hasThoughtLeak(line), line).toBe(false);
  });
});
