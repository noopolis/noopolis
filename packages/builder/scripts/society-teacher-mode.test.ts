import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { deliberate } from "./society-council.ts";
import { loadMindModule } from "./mind-payload.ts";
import { lineRecords } from "./society-lines.ts";
import { addMemory, listMemories, resetMemoryBanks } from "./society-memory.ts";
import { societyModule } from "./society-payload.ts";
import { createTalkBridge, inFlight } from "./society-talk-bridge.ts";
import { LONGEST, LONGEST_TEACHER, spokenLine } from "./society-talk-line.ts";
import { HEARD, HEARD_TEACHER, roomTalk } from "./society-talk.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const settle = async (): Promise<void> => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };

describe("teacher-mode conversation scaling and midnight dream consolidation", () => {
  it("preserves rich multi-sentence responses while stripping <think> and stage directions in teacher mode vs. compact caps in local mode", () => {
    const story = "<think>Mara recalls the 2016 Book Fair and wants to connect warmly with Julián.</think>\n"
      + "*(sets down the mate cup)* I was just remembering that rainy afternoon at the 2016 Book Fair when we ducked under the poetry tent and shared a soggy empanada. "
      + "*glances toward the balcony* My mother called this morning from Mar del Plata too, and her asthma sounded better after the rain cleared. "
      + "Once I finish grading Alma's drawing assignment, maybe we can actually cook those milanesas together tonight. [smiles softly]";

    const compact = spokenLine(story, "Mara");
    expect(compact.length).toBeLessThanOrEqual(LONGEST);
    expect(compact).not.toContain("milanesas");
    expect(compact).not.toContain("sets down");

    const rich = spokenLine(story, "Mara", { rich: true });
    expect(rich.length).toBeGreaterThan(LONGEST);
    expect(rich.length).toBeLessThanOrEqual(LONGEST_TEACHER);
    expect(rich).toContain("2016 Book Fair");
    expect(rich).toContain("Mar del Plata");
    expect(rich).toContain("milanesas together tonight.");
    expect(rich).not.toContain("<think>");
    expect(rich).not.toContain("sets down");
    expect(rich).not.toContain("glances toward");
    expect(rich).not.toContain("smiles softly");
  });

  it("expands conversation context to HEARD_TEACHER (16) for teacher models while keeping HEARD (6) for local models", async () => {
    const history = Array.from({ length: 14 }, (_, i) => (i % 2 === 0 ? "Mara" : "Julián") + ": Line " + (i + 1) + " about turn" + (i + 1) + ".");
    const mk = (id: string, name: string): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: true, home: "flat" });
    const agents = [mk("mara", "Mara"), mk("julian", "Julián")];
    const where: Record<string, Whereabouts> = { mara: { place: "flat", moving: false }, julian: { place: "flat", moving: false } };

    const capturePrompt = async (localModel: boolean) => {
      const seen: { system: string; prompt: string }[] = [];
      const said: string[] = [];
      const talk = roomTalk({
        agents,
        localModel,
        view: { time: "18:30", minute: 1110, places: [{ id: "flat", name: "The flat", kind: "home" }], where: (id) => where[id] ?? { moving: false } },
        cast: () => "",
        heard: () => history,
        say: (_who, text) => { said.push(text); },
        speak: () => async (system, prompt) => {
          seen.push({ system, prompt });
          return "<think>craft full response</think>\nI heard everything you said earlier about the groceries and the mixer. "
            + "My afternoon class ran ten minutes over because Alma wanted to show everyone her balcony sketch. "
            + "Let me put the kettle on now and we can sort out the shopping list for tomorrow morning.";
        },
        said: () => undefined,
        failed: (error) => { throw error; },
      });
      talk(0);
      await settle();
      return { seen: seen[0]!, said: said[0]! };
    };

    const local = await capturePrompt(true);
    const teacher = await capturePrompt(false);

    const heardLines = (prompt: string): string[] =>
      (/What was said so far:\n([\s\S]*?)\n[^:\n]+:$/.exec(prompt)?.[1] ?? "").split("\n").filter(Boolean);

    expect(HEARD).toBe(6);
    expect(HEARD_TEACHER).toBe(16);
    expect(heardLines(local.seen.prompt)).toHaveLength(HEARD);
    expect(local.seen.prompt).not.toContain("Line 1 ");
    expect(local.seen.system).toContain("under 20 words");
    expect(local.said.length).toBeLessThanOrEqual(LONGEST);

    expect(heardLines(teacher.seen.prompt)).toHaveLength(14);
    expect(teacher.seen.prompt).toContain("Line 1 ");
    expect(teacher.seen.prompt).toContain("Line 14 ");
    expect(teacher.seen.system).toContain("quick reaction");
    expect(teacher.seen.system).toContain("4-5 sentences");
    expect(teacher.said.length).toBeGreaterThan(LONGEST);
    expect(teacher.said).toContain("shopping list for tomorrow morning.");
  });

  it("lifts Jungian council brevity caps in teacher mode while keeping local mode concise", async () => {
    const parts = [{ name: "Persona", voice: "Warm and composed." }, { name: "Shadow", voice: "Anxious about the overdue rent." }];
    const richReply = "FOLLOW: Shadow\nSAY: *(rubs temples)* I kept telling myself we would catch up once the studio invoices cleared, "
      + "but Nico called twice before noon and I cannot pretend it is just about football anymore. "
      + "I borrowed part of the rent from him last Tuesday because I did not want you lying awake worrying about both Beatriz and the landlord.";

    const runCouncil = async (localModel: boolean) => {
      const systems: string[] = [];
      const result = await deliberate({
        speaker: { name: "Julián", role: "Sound engineer", parts },
        others: "Mara (Teacher)",
        where: "The flat",
        time: "20:15",
        heard: ["Mara: Why did Nico call twice?"],
        memories: ["Borrowed rent from Nico on Tuesday.", "Mara's mother Beatriz has mild asthma."],
        localModel,
        ask: async (system, _prompt, part) => {
          systems.push(system);
          if (part === "Persona") return "Reassure Mara calmly and change the subject to dinner.";
          if (part === "Shadow") return "Admit the truth about borrowing the rent from Nico and explain why you hid it.";
          return richReply;
        },
      });
      return { systems, result };
    };

    const local = await runCouncil(true);
    const teacher = await runCouncil(false);

    expect(local.systems.at(-1)).toContain("under 25 words");
    expect(local.result.said.length).toBeLessThanOrEqual(LONGEST + 3);
    expect(local.result.said).not.toContain("both Beatriz and the landlord.");

    expect(teacher.systems.at(-1)).toContain("Usually 1-2 sentences, sometimes just a few words; up to 4-5 sentences when telling a story or sharing a memory.");
    expect(teacher.result.winner).toBe("Shadow");
    expect(teacher.result.said.length).toBeGreaterThan(LONGEST);
    expect(teacher.result.said).toContain("both Beatriz and the landlord.");
    expect(teacher.result.said).not.toContain("rubs temples");
  });

  it("triggers midnight day-rollover onNewDay hook and consolidates nightly reflection memories into Mneme", async () => {
    resetMemoryBanks();
    const clock = { day: 0, minute: 1200, time: "20:00" };
    const at: Whereabouts = { place: "flat", moving: false };
    const flat = worldPlace({ id: "flat", name: "The flat", kind: "home" });
    const view: WorldView = {
      get time() { return clock.time; },
      get minute() { return clock.minute; },
      get day() { return clock.day; },
      places: [flat],
      where: () => at,
    };
    const agents: AgentMindSpec[] = [
      { id: "tm-mara", name: "Mara", role: "Teacher", body: "mechanical", rules: "deterministic", voice: true, home: "flat" },
      { id: "tm-julian", name: "Julián", role: "Sound engineer", body: "mechanical", rules: "deterministic", voice: true, home: "flat" },
    ];
    for (let i = 0; i < 8; i += 1) await addMemory(mind, "tm-mara", `Lockdown memory ${i + 1} about flat routine and groceries.`);
    const world = createWorld({ seed: "teacher-midnight", agents, places: [flat], view, wake: () => undefined });
    const flight = inFlight();
    const newDays: [number, number][] = [];
    const dreamPrompts: { agent: string; system: string; prompt: string }[] = [];
    const talkPrompts: string[] = [];

    const bridge = createTalkBridge({
      mind,
      seed: "teacher-midnight",
      agents,
      world,
      view,
      records: lineRecords(),
      startDate: "2020-03-25",
      localModel: false,
      track: flight.track,
      cast: () => "",
      transcript: () => undefined,
      speak: (spec) => async (system, prompt, part) => {
        if (part === "dream") {
          dreamPrompts.push({ agent: spec.id, system, prompt });
          return "<think>summarize day</think>Today Julián and I talked through the groceries and the pharmacy errand before curfew, and I want to check on Nico tomorrow.";
        }
        talkPrompts.push(prompt);
        return "We should make a proper list for the pharmacy tomorrow morning before the line stretches down the block. I also want to check whether my mother received her prescription in Mar del Plata.";
      },
      onSay: () => undefined,
      onCouncil: () => undefined,
      onInner: () => undefined,
      onAct: () => undefined,
      onNewDay: (day, prev) => { newDays.push([day, prev]); },
      onFailed: (error) => { throw error; },
    });

    // Day 1: one teacher-mode conversation turn (verifies expanded memory recall > 4)
    bridge.step(0);
    await flight.idle();
    expect(newDays).toEqual([]);
    expect(dreamPrompts).toEqual([]);
    expect((talkPrompts[0]?.match(/Lockdown memory \d/g) ?? []).length).toBeGreaterThan(4);

    // Log both observer-only (seeded/infected) and personally observable (prodrome) health events before midnight.
    world.log("health", { event: "seeded", agent: "tm-mara", text: "Mara started lockdown already carrying COVID-19 (asymptomatic)" });
    world.log("health", { event: "infected", agent: "tm-julian", text: "Julián caught COVID-19 from Mara at The flat" });
    world.log("health", { event: "prodrome", agent: "tm-mara", text: "Mara notices a scratchy throat and fatigue (37.5°C)" });

    // Roll clock across midnight into Day 2 -> triggers onNewDay(1, 0) and nightly Mneme consolidation
    // Otherwise another conversation can start on the new day and supply fresh events.
    at.sleeping = true;
    clock.day = 1;
    clock.minute = 15;
    clock.time = "00:15";
    bridge.step(1);
    await flight.idle();

    expect(newDays).toEqual([[1, 0]]);
    expect(dreamPrompts.map((entry) => entry.agent).sort()).toEqual(["tm-julian", "tm-mara"]);
    expect(dreamPrompts[0]?.system).toContain("something funny or kind");
    expect(dreamPrompts[0]?.prompt).toContain("Day 1 (Wed 25 Mar)");
    expect(dreamPrompts[0]?.prompt).toContain("pharmacy tomorrow morning");
    // Observer-only seeded/infected events must NEVER leak into midnight reflections, while observable prodrome does.
    expect(dreamPrompts.every((entry) => !entry.prompt.includes("carrying COVID-19") && !entry.prompt.includes("caught COVID-19"))).toBe(true);
    const maraDream = dreamPrompts.find((entry) => entry.agent === "tm-mara");
    expect(maraDream?.prompt).toContain("scratchy throat");

    const maraMems = (await listMemories(mind, "tm-mara")).map((m) => m.text);
    expect(maraMems.some((text) => text.startsWith("Nightly reflection (Day 1 (Wed 25 Mar)):") && text.includes("check on Nico tomorrow"))).toBe(true);

    // Advancing to Day 3 without new events fires onNewDay(2, 1) without duplicating Day 1's reflection
    const beforeDay3 = dreamPrompts.length;
    clock.day = 2;
    clock.minute = 5;
    clock.time = "00:05";
    bridge.step(2);
    await flight.idle();
    expect(newDays).toEqual([[1, 0], [2, 1]]);
    expect(dreamPrompts).toHaveLength(beforeDay3);
  });

  it("caps teacher-mode concurrent room deliberations to 4 across 5 occupied rooms", async () => {
    const places = ["flat-a", "flat-b", "flat-c", "flat-d", "flat-e"].map((id) => worldPlace({ id, name: id, kind: "home" }));
    const agents: AgentMindSpec[] = places.flatMap((place, idx) => [
      { id: "c" + idx + "a", name: "Host" + idx, body: "mechanical", rules: "deterministic", voice: true, home: place.id },
      { id: "c" + idx + "b", name: "Guest" + idx, body: "mechanical", rules: "deterministic", voice: true, home: place.id },
    ]);
    const view: WorldView = {
      time: "12:00", minute: 720, day: 0, places,
      where: (id) => ({ place: agents.find((a) => a.id === id)?.home ?? "flat-a", moving: false }),
    };
    const world = createWorld({ seed: "cap-4", agents, places, view, wake: () => undefined });
    const flight = inFlight();
    let inFlightCount = 0, peak = 0, seq = 0;
    const bridge = createTalkBridge({
      mind, seed: "cap-4", agents, world, view, records: lineRecords(), localModel: false, track: flight.track,
      cast: () => "", transcript: () => undefined,
      speak: () => async () => {
        inFlightCount += 1;
        peak = Math.max(peak, inFlightCount);
        await new Promise((resolve) => setTimeout(resolve, 10));
        inFlightCount -= 1;
        return "Fresh midday update number " + (++seq) + " from the kitchen table.";
      },
      onSay: () => undefined, onCouncil: () => undefined, onInner: () => undefined, onAct: () => undefined,
      onFailed: (error) => { throw error; },
    });
    bridge.step(0);
    await flight.idle();
    expect(peak).toBe(4);
  });
});
