import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import { advice, deliberate, readDecision } from "./society-council.ts";
import { activityPhrase, dayStamp } from "./society-focus.ts";
import { spokenLine, stripThinking } from "./society-talk-line.ts";
import { roomTalk } from "./society-talk.ts";

const settle = async (): Promise<void> => { for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };

describe("Qwen3 thinking stripping, memory-backed Jungian councils, and fair room scheduling", () => {
  it("strips closed and truncated <think> blocks from spoken lines, advice, and council decisions", () => {
    expect(stripThinking("<think>Let me think about this...</think>\nPass the kettle, please.")).toBe("Pass the kettle, please.");
    expect(stripThinking("<think>Truncated before closing tag")).toBe("");
    expect(spokenLine("<think>internal thoughts</think>\nNico: We only have six bags of flour left.", "Nico")).toBe("We only have six bags of flour left.");
    expect(spokenLine("SELF: **Homemade** pizza dough tonight! 🍕✨ *(wiping counter)*", "Diego Ruiz")).toBe("Homemade pizza dough tonight!");
    expect(advice("<think>hmm</think>Warn Lucía to step back from the till.", "Self")).toBe("Warn Lucía to step back from the till.");
    expect(advice("Answer: Check if the radio is still on.", "Persona")).toBe("Check if the radio is still on.");
    expect(readDecision("<think>weighing voices</think>\nFOLLOW: Shadow\nSAY: My throat feels rough today.", "Nico", ["Persona", "Shadow"])).toEqual({
      winner: "Shadow",
      said: "My throat feels rough today.",
    });
  });

  it("injects recalled Mneme memories and bodily health state into Jungian deliberation", async () => {
    const prompts: string[] = [];
    await deliberate({
      speaker: { name: "Nico Costa", role: "Cashier", parts: [{ name: "Shadow", voice: "Afraid of infecting regulars." }] },
      others: "Lucía Vega (Translator)",
      where: "Día supermarket",
      time: "09:40",
      heard: [],
      memories: ["Woke up with a dry tickle in his throat.", "Always sets aside milk for Rosa Paz."],
      health: "You have a dry cough and a fever around 38.1°C.",
      ask: async (_system, prompt) => {
        prompts.push(prompt);
        return "FOLLOW: Shadow\nSAY: Please step back a little, Lucía, my throat feels rough.";
      },
    });
    expect(prompts.every((p) => p.includes("What you remember:\n- Woke up with a dry tickle"))).toBe(true);
    expect(prompts.every((p) => p.includes("How you feel right now: You have a dry cough"))).toBe(true);
  });

  it("serializes rooms in round-robin order when maxConcurrent is 1 and honours urgency priority", async () => {
    const parts = [{ name: "Ego", voice: "Practical." }];
    const mk = (id: string, name: string, home: string): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home, parts });
    const agents = [mk("a1", "Mara", "flat1"), mk("a2", "Julián", "flat1"), mk("b1", "Nico", "shop"), mk("b2", "Lucía", "shop")];
    const where: Record<string, Whereabouts> = {
      a1: { place: "flat1", moving: false }, a2: { place: "flat1", moving: false },
      b1: { place: "shop", moving: false }, b2: { place: "shop", moving: false },
    };
    const spokenPlaces: string[] = [];
    let inFlight = 0, peak = 0, seq = 0;
    const talk = roomTalk({
      agents,
      view: { time: "09:40", minute: 580, places: [{ id: "flat1", name: "Flat", kind: "home" }, { id: "shop", name: "Día", kind: "shop" }], where: (id) => where[id] ?? { moving: false } },
      cast: () => "",
      heard: () => [],
      maxConcurrent: 1,
      priority: (place) => (place === "shop" ? 1 : 0),
      say: () => undefined,
      speak: () => async (_sys, _prompt, part) => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 2));
        inFlight -= 1;
        if (part && !part.endsWith("decides")) return "Ask about the delivery today.";
        return "FOLLOW: Ego\nSAY: Fresh line number " + (++seq) + " about bread and milk.";
      },
      said: (_who, place) => spokenPlaces.push(place),
      failed: (error) => { throw error; },
    });

    for (let beat = 0; beat < 8; beat += 1) { talk(beat); await settle(); }
    expect(peak).toBe(1);
    expect(spokenPlaces[0]).toBe("shop");
    expect(spokenPlaces).toContain("flat1");
  });

  it("formats multi-day lockdown stamps and passes live home activities into room talk", async () => {
    expect(dayStamp(0, "09:30", "2020-03-25")).toBe("Day 1 (Wed 25 Mar), 09:30");
    expect(dayStamp(2, "19:50", "2020-03-25")).toBe("Day 3 (Fri 27 Mar), 19:50");
    expect(activityPhrase("tv")).toBe("watching TV on the sofa");
    expect(activityPhrase("read")).toBe("reading a book");

    const prompts: string[] = [];
    const parts = [{ name: "Ego", voice: "Practical." }];
    const mk = (id: string, name: string): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "flat", parts });
    const agents = [mk("mara", "Mara"), mk("julian", "Julián")];
    const where: Record<string, Whereabouts> = {
      mara: { place: "flat", moving: false, activity: "read" },
      julian: { place: "flat", moving: false, activity: "tv" },
    };
    const talk = roomTalk({
      agents, roomOf: () => "living room",
      view: { time: "19:50", minute: 1190, day: 1, places: [{ id: "flat", name: "The flat", kind: "home" }], where: (id) => where[id] ?? { moving: false } },
      startDate: "2020-03-25",
      cast: () => "With you: Julián (watching TV on the sofa).",
      heard: () => [],
      say: () => undefined,
      speak: () => async (_sys, prompt) => {
        prompts.push(prompt);
        return "FOLLOW: Ego\nSAY: Turn the TV news down a bit while I finish this chapter.";
      },
      said: () => undefined,
      failed: (error) => { throw error; },
    });
    talk(0);
    await settle();
    expect(prompts.some((p) => p.includes("Day 2 (Thu 26 Mar), 19:50"))).toBe(true);
    expect(prompts.some((p) => p.includes("Right now you are reading a book."))).toBe(true);
  });
});

it("does not pair mechanical speakers behind walls even with the same activity", async () => {
  const talk = roomTalk({
    agents: ["ana", "leo"].map(id => ({ id, name: id, body: "mechanical", rules: "deterministic", voice: true, home: "flat" })),
    view: { time: "10:00", minute: 600, day: 0, places: [{ id: "flat", name: "Home", kind: "home" }],
      where: () => ({ place: "flat", moving: false, activity: "read" }) },
    roomOf: id => id === "ana" ? "bedroom" : "kitchen",
    localModel: false, cast: () => "", heard: () => [], say: () => undefined, said: () => undefined,
    speak: () => async () => { throw Error("a separate room cannot join this conversation"); },
    failed: error => { throw error; },
  });
  talk(0);
  await new Promise(resolve => setTimeout(resolve, 0));
});
