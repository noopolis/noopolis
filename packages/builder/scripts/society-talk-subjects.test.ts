// The Brewed Awakening loop: a robot whose goal and chalkboard name one drink keeps bringing it up, each time in new
// words, so no repeat rule catches it. Room talk must spend the subject and steer the staff to the rest of the work.
import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import { roomTalk } from "./society-talk.ts";
import { mentions, spentSubjects } from "./society-talk-repeats.ts";

const V7 = "olive-oil flat white v7";
const settle = async (): Promise<void> => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };
const staff = (id: string, name: string): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: true, home: "cafe" });

const PRAISE = [
  "Gus, the olive-oil flat white v7 is pure silk today.", "Nobody has tried v7 yet, which hurts my sensors.",
  "My tasting log says v7 beats v6 on body.", "Ask Gus about v7 when he sits down.", "The olive oil in v7 wants a gentler steam.",
  "Pour count for v7 stands at zero.", "Chalkboard still sells v7 better than I do.", "One sip of v7 would change his morning.",
  "Seventh version, Max, and v7 is my finest.", "Tell me v7 is not a masterpiece.", "Golden ratio holds in every v7 cup.",
  "Gus will cave on v7 before noon.", "Steam wand is primed for v7 again.", "Is v7 too bold for a Tuesday?",
];
const WORK = [
  "Table two needs a wipe before the rush.", "Filter urn is half full, I will brew more.", "Milk delivery comes at ten, keep space.",
  "Grab the clean cups from the back shelf.", "Card reader is out of paper rolls.", "Window seats fill first, watch them.",
  "Sugar jar by the door is empty.", "Grinder burrs sound rough this morning.", "Napkin holder on four fell over.",
  "Lids for takeaway are running low.", "Floor by the counter is wet, careful.", "Spoons from the dishwasher are still hot.",
  "Dev ordered his espresso at eight.", "Till count matches the morning float.",
];

/** Crema and Max at the counter for `beats` beats; the model praises the v7 unless the prompt sets it aside. */
async function counter(beats: number) {
  const agents = [staff("crema", "Crema"), staff("max", "Max")];
  const where: Record<string, Whereabouts> = { crema: { place: "cafe", moving: false }, max: { place: "cafe", moving: false } };
  const room: { who: string; text: string }[] = [], systems: string[] = [], prompts: string[] = [];
  let praise = 0, work = 0;
  const talk = roomTalk({
    agents, cast: () => "You can see: Chalkboard: today's experiment is the " + V7 + ". Here: espresso machine (make espresso, make " + V7 + ").",
    view: { time: "08:30", minute: 510, places: [{ id: "cafe", name: "Brewed Awakening", kind: "work" }], where: (id) => where[id] ?? { moving: false } },
    heard: () => room.slice(-6).map((line) => (line.who === "crema" ? "Crema" : "Max") + ": “" + line.text + "”"),
    say: (who, text) => { room.push({ who, text }); },
    speak: () => async (system, prompt) => {
      systems.push(system); prompts.push(prompt);
      return prompt.includes("Leave " + V7 + " be") ? WORK[work++ % WORK.length] ?? "" : PRAISE[praise++ % PRAISE.length] ?? "";
    },
    subjects: () => ["espresso", "filter coffee", V7],
    said: () => undefined,
    failed: (error) => { throw error; },
  });
  for (let beat = 0; beat < beats; beat += 1) { talk(beat); await settle(); }
  return { lines: room.map((line) => line.text), systems, prompts };
}

describe("named subjects in room talk", () => {
  it("brings a menu item up again only while the last lines have not worn it out", async () => {
    const { lines, prompts } = await counter(48);
    expect(lines.length).toBeGreaterThanOrEqual(12);
    for (let i = 0; i + 6 <= lines.length; i += 1) expect(lines.slice(i, i + 6).filter((line) => mentions(line, V7)).length).toBeLessThanOrEqual(2);
    expect(lines.filter((line) => mentions(line, V7)).length).toBeGreaterThanOrEqual(3);
    expect(prompts.some((prompt) => prompt.includes("Bring up something else you are here for: espresso, filter coffee"))).toBe(true);
  });

  it("knows a subject by its numbered name or most of its words, and lets news bring it back", () => {
    expect(mentions("Try the v7, Gus.", V7)).toBe(true);
    expect(mentions("Olive oil flat white, anyone?", V7)).toBe(true);
    expect(mentions("Next: coffee or olive oil?", V7)).toBe(true);
    expect(mentions("A filter coffee, or the oil can?", V7)).toBe(false);
    expect(mentions("Filter coffee is up.", "filter coffee")).toBe(true);
    expect(mentions("Coffee is up.", "filter coffee")).toBe(false);
    const said = [{ who: "crema", text: "v7 is ready to pour." }, { who: "max", text: "Nobody wants v7." }];
    expect(spentSubjects(said, [V7, "espresso"])).toEqual([V7]);
    expect(spentSubjects(said, [V7], ["Max served a " + V7])).toEqual([]);
  });
});
