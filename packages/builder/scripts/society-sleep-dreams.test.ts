import { describe, expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule } from "./society-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { createSleepSystem, deriveHabitProfile } from "./society-sleep.ts";
import { extractDayResidue, generateJungianDream, parseDreamReply } from "./society-dreams.ts";
import { homeRoomThings, matchHomeProp } from "./society-home-rooms.ts";
import { isTerminalRound } from "./society-models.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";
import { clearMindHomeSpots, mindHomeRoom, mindSleepOverride, noteMindSleep } from "../src/worlds/contract/index.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);

describe("circadian sleep physiology, arousal, habits, and Jungian dreaming", () => {
  const agents: AgentMindSpec[] = [
    {
      id: "mara", name: "Mara Quiroga", role: "Primary school teacher", age: 32,
      body: "llm", rules: "deterministic", voice: false, home: "home-couple",
      story: "Lives with Julián. Drinks mate every morning.",
      meals: [{ kind: "breakfast", start: 7 * 60 + 45, end: 8 * 60 + 15 }],
      parts: [
        { name: "Persona", voice: "Steady, holds the household together." },
        { name: "Shadow", voice: "Suspects Julián is hiding a money problem." },
      ],
    },
    {
      id: "julian", name: "Julián Ferreyra", role: "Sound engineer", age: 34,
      body: "llm", rules: "deterministic", voice: false, home: "home-couple",
      story: "Freelance sound engineer who stays up late mixing.",
      parts: [
        { name: "Persona", voice: "Easygoing and deflective." },
        { name: "Shadow", voice: "Ashamed of borrowing rent from his brother Seba." },
      ],
    },
    {
      id: "alma", name: "Alma Ruiz", role: "Third grader", age: 8,
      body: "llm", rules: "deterministic", voice: false, home: "home-vega",
    },
    {
      id: "rosa", name: "Rosa Paz", role: "Retired seamstress", age: 72,
      body: "llm", rules: "deterministic", voice: false, home: "home-rosa",
    },
  ];

  it("derives distinct chronotypes (lark, owl, child, senior) and beverage/habit profiles", () => {
    const mara = deriveHabitProfile(agents[0]!, "seed-1");
    const julian = deriveHabitProfile(agents[1]!, "seed-1");
    const alma = deriveHabitProfile(agents[2]!, "seed-1");
    const rosa = deriveHabitProfile(agents[3]!, "seed-1");
    expect(mara.chronotype).toBe("lark");
    expect(mara.beverage).toBe("mate");
    expect(mara.alarmMin).toBeDefined();
    expect(julian.chronotype).toBe("owl");
    expect(julian.wakeEndMin).toBeGreaterThan(mara.wakeEndMin);
    expect(alma.chronotype).toBe("child");
    expect(alma.targetCycles).toBe(6);
    expect(rosa.chronotype).toBe("senior");
    expect(rosa.wakeStartMin).toBeLessThan(julian.wakeStartMin);
  });

  it("progresses through 90m NREM/REM cycles, triggers REM dreams, respects arousal thresholds, and wakes on alarms", () => {
    const events: string[] = [];
    const remTriggers: string[] = [];
    const where: Record<string, Whereabouts> = {
      mara: { place: "home-couple", moving: false, sleeping: true },
      julian: { place: "home-couple", moving: false, sleeping: true },
      alma: { place: "home-vega", moving: false, sleeping: true },
      rosa: { place: "home-rosa", moving: false, sleeping: true },
    };
    const sleep = createSleepSystem({
      agents, seed: "sleep-test",
      onSleepChange: (id, asleep, reason) => events.push(id + ":" + (asleep ? "sleep" : "wake") + ":" + reason),
      onRemDream: (id, day) => remTriggers.push(id + "@" + day),
    });

    // Start at 01:00 (minute 60): everyone at home is asleep.
    sleep.step(60, (id) => where[id]!);
    expect(sleep.isAsleep("mara")).toBe(true);
    expect(sleep.isAsleep("julian")).toBe(true);

    // Advance minute-by-minute across 5 hours (01:00 -> 06:00): REM dreams fire once per sleeper after >=2 cycles.
    for (let m = 61; m <= 360; m += 5) sleep.step(m, (id) => where[id]!);
    expect(remTriggers).toContain("mara@0");
    expect(remTriggers).toContain("julian@0");

    // Stage-gated arousal: put Julián in deep sleep and test soft talk (0.45) vs direct call (0.80).
    const julianState = sleep.stateOf("julian")!;
    julianState.stage = "deep";
    expect(sleep.arouse("julian", "soft talk", 0.45, 360)).toBe(false);
    expect(sleep.isAsleep("julian")).toBe(true);
    // Phone buzz (0.45) wakes REM/light sleeper, NOT deep sleeper!
    expect(sleep.arouse("julian", "phone buzzed", 0.45, 360)).toBe(false);
    julianState.stage = "rem";
    expect(sleep.arouse("julian", "phone buzzed", 0.45, 360)).toBe(true);
    expect(sleep.isAsleep("julian")).toBe(false);
    expect(events.some((e) => e.startsWith("julian:wake:phone buzzed"))).toBe(true);

    // Mara wakes cleanly on her alarm clock.
    const alarm = sleep.profileOf("mara")!.alarmMin!;
    for (let m = 365; m <= alarm + 2; m += 1) sleep.step(m, (id) => where[id]!);
    expect(sleep.isAsleep("mara")).toBe(false);
    expect(events.some((e) => e.startsWith("mara:wake:your alarm clock went off"))).toBe(true);
  });

  it("synthesizes nocturnal Jungian archetype dreams, wakes abruptly on intense nightmares, and delivers waking residue", async () => {
    const residue = extractDayResidue([
      { kind: "say", agent: "julian", text: "Yeah, I paid the landlord already, don't worry." },
      { kind: "encounter", agent: "julian", with: "rosa", where: "stairs" },
    ], "julian", (id) => id === "rosa" ? "Rosa Paz" : id);
    expect(residue.length).toBe(2);

    const parsed = parseDreamReply(
      "```json\n{\"dream\":\"The apartment hallway kept stretching while envelopes slipped under the door with Seba's handwriting.\",\"interpretation\":\"Shadow guilt over the hidden rent loan.\",\"archetypes\":[\"Shadow\",\"Persona\"],\"intensity\":0.86,\"mood\":\"anxious\"}\n```",
      ["Shadow"],
    );
    expect(parsed?.intensity).toBe(0.86);
    expect(parsed?.archetypes).toEqual(["Shadow", "Persona"]);

    const dream = await generateJungianDream(agents[1]!, residue, ["Borrowed rent money from Seba."], async () => JSON.stringify({
      dream: "My mixing desk turned into a pile of rent receipts soaking in cold mate.",
      interpretation: "Shadow surfacing repressed financial shame.",
      archetypes: ["Shadow"],
      intensity: 0.85,
      mood: "dread",
    }));
    expect(dream?.dream).toContain("rent receipts");

    const sleep = createSleepSystem({ agents: [agents[1]!], seed: "dream-test" });
    sleep.step(120, () => ({ place: "home-couple", moving: false, sleeping: true }));
    expect(sleep.isAsleep("julian")).toBe(true);
    const delivered = sleep.deliverDream("julian", dream!, 300);
    expect(delivered.remembered).toBe(true);
    expect(sleep.isAsleep("julian")).toBe(false); // Intense nightmare >= 0.8 wakes him abruptly!
    const wakingText = sleep.describe("julian", 300);
    expect(wakingText).toContain("woke abruptly from an intense dream");
    expect(wakingText).toContain("rent receipts");
  });

  it("scopes home props to physical rooms, wires bed->sleep and kettle->caffeine, and paces shop/room walks", async () => {
    expect(homeRoomThings("kitchen").some((t) => t.startsWith("kettle:"))).toBe(true);
    expect(homeRoomThings("bedroom").some((t) => t.startsWith("kettle:"))).toBe(false);
    expect(matchHomeProp("bedroom", "kettle", "make mate")).toEqual({
      ok: false, text: "The kettle is in the kitchen. Walk to kitchen first.",
    });

    // Terminal round stops instant multi-aisle / multi-room teleports inside 1 tick.
    expect(isTerminalRound([
      { role: "assistant", content: "", tool_calls: [{ id: "1", type: "function", function: { name: "go", arguments: "{\"to\":\"aisle 1\"}" } }] },
      { role: "tool", tool_call_id: "1", content: "You walk to aisle 1. Shelves here: Marolio noodles ($58)." },
    ])).toBe(true);
    expect(isTerminalRound([
      { role: "assistant", content: "", tool_calls: [{ id: "2", type: "function", function: { name: "go", arguments: "{\"to\":\"kitchen\"}" } }] },
      { role: "tool", tool_call_id: "2", content: "You walk into the kitchen. Nobody else is in here." },
    ])).toBe(true);

    // Live verb integration: Mara uses kettle (caffeine) in kitchen, walks to bedroom, uses bed (sleep) -> sleep system flips!
    const view: WorldView = {
      time: "23:10", minute: 23 * 60 + 10, day: 0,
      places: [{ id: "home-couple", name: "Quiroga-Ferreyra Flat", kind: "home" }],
      where: () => ({ place: "home-couple", moving: false }),
    };
    const sleep = createSleepSystem({ agents: [agents[0]!], seed: "prop-test" });
    sleep.step(23 * 60 + 10, () => ({ place: "home-couple", moving: false }));
    const world = createWorld({
      seed: "prop-test", agents: [agents[0]!],
      places: [worldPlace({ id: "home-couple", name: "Quiroga-Ferreyra Flat", kind: "home" })],
      view, wake: () => {}, isAsleep: sleep.isAsleep,
    });
    world.settle(new Map());
    world.of("mara").spot = "kitchen";
    const tools = verbTools({
      mind, world, transport: { roomMessages: async () => ({ messages: [] }), send: async () => {} },
      networks: [], phoneRoom: (a, b) => a + b, goPlace: () => {}, board: () => {}, leave: () => {},
      acted: () => {}, said: () => {}, wake: () => {},
      onSleep: (id, nap) => sleep.goToSleep(id, nap),
      onCaffeine: (id) => sleep.noteCaffeine(id),
    }, "mara");
    const call = async (verb: string, params: object) =>
      (await tools.find((t) => t.name === verb)!.execute("c", params)).content.map((p) => p.text ?? "").join("");

    const wakeKitchen = wakeParts(world.wakeInput("mara", { reach: [], posts: [], messages: 0 }));
    expect(wakeKitchen.things.some((t) => t.startsWith("kettle:"))).toBe(true);
    const initialCaffeine = sleep.stateOf("mara")!.caffeineUntilMin;
    expect(await call("use", { thing: "kettle", action: "make mate" })).toContain("make mate");
    expect(await call("hand", { item: "mate", to: "@julian" })).toContain("pour cup first");
    expect(world.of("mara").items.some(i => i.label === "cup of mate")).toBe(false);
    expect(await call("use", { thing: "kettle", action: "pour cup" })).toContain("pour cup");
    expect(sleep.stateOf("mara")!.caffeineUntilMin).toBe(initialCaffeine);
    expect(await call("use", { thing: "cup of mate", action: "drink" })).toContain("drink");
    expect(sleep.stateOf("mara")!.caffeineUntilMin).toBeGreaterThan(23 * 60 + 10);

    await call("go", { to: "bedroom" });
    expect(await call("use", { thing: "bed", action: "sleep" })).toContain("still walking");
    expect(sleep.isAsleep("mara")).toBe(false);
    view.simTimeSec = world.seconds() + 10;
    expect(await call("use", { thing: "bed", action: "sleep" })).toContain("fall asleep");
    expect(sleep.isAsleep("mara")).toBe(true);
    expect(world.sleeping("mara")).toBe(true);

    // 3D sleep override anchors waking bodies in bedroom and clears on full reset.
    clearMindHomeSpots();
    noteMindSleep("mara", true, "home-couple");
    expect(mindSleepOverride("mara")).toBe(true);
    noteMindSleep("mara", false, "home-couple");
    expect(mindSleepOverride("mara")).toBe(false);
    expect(mindHomeRoom("mara", "home-couple")).toBe("bedroom");
    clearMindHomeSpots();
    expect(mindSleepOverride("mara")).toBeUndefined();
  });
});

it("makes a described instrument playable in the right home and room only", () => {
  const context = "Beside the balcony door, the cello case.";
  expect(matchHomeProp("living room", "cello case", "play", { context })).toMatchObject({ ok: true, durationSec: 180 });
  expect(matchHomeProp("kitchen", "cello", "play", { context })).toMatchObject({ ok: false });
  expect(homeRoomThings("living room", { context: "Bookcase" }).join(" ")).not.toContain("cello");
});

it("includes only sent or actually presented texts in the dreamer's residue", () => {
  const sent = { kind: "phone", agent: "j", to: "m", text: "Left my keys outside.", messageId: "m1" };
  const shown = { kind: "phone-presented", agent: "m", from: "j", text: sent.text, messageId: "m1" };
  const name = (id: string) => id;
  expect(extractDayResidue([sent], "m", name)).toEqual([]);
  expect(extractDayResidue([sent, shown], "j", name)).toEqual(["Text: " + sent.text]);
  expect(extractDayResidue([sent, shown], "m", name)).toEqual(["Text: " + sent.text]);
  expect(extractDayResidue([sent, shown], "m", name, 1)).toEqual(["Text: " + sent.text]);
  expect(extractDayResidue([sent, shown], "other", name)).toEqual([]);
});
