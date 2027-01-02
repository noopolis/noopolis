import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import { closestPart, councilSystem, deliberate, HELD_BACK_TEACHER, readDecision, voiceChoice, type Council, type CouncilStep } from "./society-council.ts";
import { HEARD, repeats, roomTalk, PATIENCE, type TalkOptions } from "./society-talk.ts";
import { talkOf } from "./society-talk-line.ts";

const settle = async (): Promise<void> => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };
const parts = [{ name: "Persona", voice: "Keeps it light." }, { name: "Shadow", voice: "Holds the rent secret." }];
const person = (id: string, name: string, withParts = true): AgentMindSpec =>
  ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "flat", ...(withParts && { parts }) });

/** Mara and Julián in one flat for `beats` beats; every line said reaches both, and each hears the last HEARD lines, as in
 * the mind run. */
async function flat(reply: (speaker: string, system: string, prompt: string, part?: string) => string, beats = 9, models = true, inner?: TalkOptions["inner"]) {
  const agents = [person("mara", "Mara"), person("julian", "Julián")];
  const where: Record<string, Whereabouts> = { mara: { place: "flat", moving: false }, julian: { place: "flat", moving: false } };
  const room: { who: string; text: string }[] = [];
  const councils: Council[] = [];
  const asked: string[] = [];
  const talk = roomTalk({
    agents, cast: () => "",
    view: { time: "10:00", minute: 600, places: [{ id: "flat", name: "The flat", kind: "home" }], where: (id) => where[id] ?? { moving: false } },
    heard: () => room.slice(-HEARD).map((line) => (agents.find((a) => a.id === line.who)?.name ?? "") + ": “" + line.text + "”"),
    say: (who, text) => { room.push({ who, text }); },
    speak: (agent) => (models ? async (system, prompt, part) => { asked.push(agent.id); return reply(agent.name, system, prompt, part); } : null),
    said: () => undefined,
    deliberated: (council) => councils.push(council),
    ...(inner && { inner }),
    failed: (error) => { throw error; },
  });
  for (let beat = 0; beat < beats; beat += 1) { talk(beat); await settle(); }
  return { room, councils, asked };
}

describe("inner council", () => {
  it("lets each part push, hearing the parts before it, then says the line the person settles on", async () => {
    const systems: string[] = [], prompts: string[] = [], steps: CouncilStep[] = [];
    const result = await deliberate({
      step: (step) => steps.push(step),
      speaker: { name: "Julián", role: "Sound engineer", parts }, others: "Mara (Teacher)", where: "The flat", cast: "Mara (Teacher, sitting at the table)", time: "10:00",
      heard: ["Mara: “Why did Nico call twice?”"],
      ask: async (system, prompt, part) => {
        systems.push(system); prompts.push(prompt);
        if (part === "Persona") return "Persona: Make a joke about Nico's football team.";
        if (part === "Shadow") return "Tell her about the rent before she finds out.";
        return "Shadow\nSAY: \"Mara, I borrowed the rent from Nico. I should have told you.\"";
      },
    });
    expect(result).toMatchObject({
      pushes: [{ part: "Persona", text: "Make a joke about Nico's football team." }, { part: "Shadow", text: "Tell her about the rent before she finds out." }],
      winner: "Shadow", said: "Mara, I borrowed the rent from Nico. I should have told you.",
    });
    // Every reply asked of the model is kept with its prompt, for the observer.
    expect(result.asks.map((entry) => entry.who)).toEqual(["Persona", "Shadow", "Julián"]);
    expect(result.asks[2]).toEqual({ who: "Julián", system: systems[2], prompt: prompts[2], reply: "Shadow\nSAY: \"Mara, I borrowed the rent from Nico. I should have told you.\"" });
    // The observer sees the council as it happens: who thinks now, then what it said, then the person deciding.
    expect(steps).toEqual([
      { part: "Persona" }, { part: "Persona", text: "Make a joke about Nico's football team." },
      { part: "Shadow" }, { part: "Shadow", text: "Tell her about the rent before she finds out." }, { part: "Julián", decide: true },
    ]);
    // Every call in a council shares the exact same immutable system prompt for server-side prefix caching.
    expect(new Set(systems).size).toBe(1);
    expect(prompts.every((prompt) => prompt.includes("Mara (Teacher, sitting at the table)"))).toBe(true);
    expect(systems[0]).toContain("nobody but Julián's other inner voices ever hears it");
    expect(prompts[1]).toContain("Your inner voices:\nPersona: Make a joke");
    expect(prompts[2]).toContain("Mara: “Why did Nico call twice?”");
  });

  it("gives every voice the person's duties and schedule, and keeps them on the matter at hand", async () => {
    const systems: string[] = [], prompts: string[] = [];
    await deliberate({
      speaker: { name: "Spike", role: "Review editor", duties: "Read the filing and its sources.", parts }, others: "Brass (Editor-in-chief)", where: "Clank & Slop", time: "09:31",
      doing: "Your schedule has you at Clank & Slop since 09:28.", heard: [],
      ask: async (system, prompt) => { systems.push(system); prompts.push(prompt); return "Ask Brass about the lineup."; },
    });
    expect(systems.every((system) => system.includes("Review editor. Read the filing and its sources."))).toBe(true);
    expect(prompts.every((prompt) => prompt.includes("Your schedule has you at Clank & Slop since 09:28."))).toBe(true);
    expect(systems.every((system) => system.includes("Keep mostly to the matter at hand"))).toBe(true);
    expect(systems.some((system) => system.includes("the flat"))).toBe(false);
  });

  it("reads whom the person followed, or finds the closest push when it does not say", () => {
    expect(readDecision("FOLLOW: the Self\nSAY: Let's talk.", "Mara", ["Shadow", "Self"])).toEqual({ winner: "Self", said: "Let's talk." });
    expect(readDecision("Let's just eat.", "Mara", ["Shadow"])).toEqual({ winner: "", said: "Let's just eat." });
    expect(closestPart("Ask him about the money now", [{ part: "Ego", text: "Plan the class." }, { part: "Animus", text: "Ask him straight about the money." }])).toBe("Animus");
  });

  it("uses HELD_BACK_TEACHER (16), softened breakthrough prompt, and natural rhythm verbs in teacher mode", async () => {
    const won8 = Array.from({ length: 8 }, (_, i) => (i % 2 ? "Self" : "Ego"));
    expect(voiceChoice(["Persona", "Ego", "Shadow", "Self"], won8, HELD_BACK_TEACHER).held).toBeUndefined();
    const won16 = Array.from({ length: HELD_BACK_TEACHER }, (_, i) => (i % 2 ? "Self" : "Ego"));
    expect(voiceChoice(["Persona", "Ego", "Shadow", "Self"], won16, HELD_BACK_TEACHER)).toMatchObject({ open: ["Persona"], held: "Persona" });

    const sys = councilSystem({ name: "Mara", role: "Teacher" }, true);
    expect(sys).toContain("Usually 1-2 sentences, sometimes just a few words; up to 4-5 sentences when telling a story or sharing a memory.");
    expect(sys).toContain("Remember, Tease, Thank, Comfort, Say little");

    const prompts: string[] = [];
    await deliberate({
      speaker: { name: "Julián", role: "Sound engineer", parts }, others: "Mara (Teacher)", where: "The flat", time: "20:00",
      heard: ["Mara: Pass the mate, please."], won: Array(HELD_BACK_TEACHER).fill("Persona"), localModel: false,
      ask: async (_system, prompt, part) => {
        prompts.push(prompt);
        if (part === "Julián decides") return "FOLLOW: Shadow\nSAY: Sure, here you go \u2014 I just hope the studio pays soon.";
        return "Push angle for " + (part ?? "voice") + ".";
      },
    });
    expect(prompts.at(-1)).toContain("Let your Shadow colour this line: a slip, a hint, a change of tone, or say it outright if asked directly.");
    expect(prompts.at(-1)).toContain("Answer the last thing said. Stay with it, add a detail, tease, share a memory, or let it shift naturally.");
  });
});

describe("talk between two inner minds", () => {
  it("takes turns: each person waits for the other's reply and answers it, its council private", async () => {
    let n = 0;
    const { room, councils } = await flat((name, _system, prompt) => {
      if (!prompt.includes("FOLLOW:")) return "Say something kind.";
      n += 1;
      return "FOLLOW: Persona\nSAY: " + ["Morning, the kettle is on", "Coffee or mate today", "Mate, obviously, thanks", "Class starts soon, keep quiet", "Fine, fixing the mixer meanwhile"][n - 1] + ", " + name + ".";
    });
    expect(room.map((line) => line.who)).toEqual(["mara", "julian", "mara", "julian", "mara"]);
    // Only the lines are heard: no push ever reaches the room.
    expect(room.every((line) => !line.text.includes("kind"))).toBe(true);
    // Mara followed Persona twice in a row, so her third line follows another part.
    expect(councils.map((council) => [council.agent, council.winner, council.pushes.length])).toEqual(room.map((line, index) => [line.who, index === 4 ? "Shadow" : "Persona", 2]));
    expect(councils[1]?.heard).toEqual(["Mara: Morning, the kettle is on, Mara."]);
  });

  it("never lets a person repeat itself while the other has not answered", async () => {
    // Julián's model keeps confessing; Mara's model fails to answer at first.
    let maraTries = 0;
    const { room } = await flat((name, _system, prompt) => {
      if (!prompt.includes("FOLLOW:")) return "Push.";
      if (name === "Julián") return "SAY: I have to tell you something about the rent money, Mara.";
      maraTries += 1;
      return maraTries < 3 ? "SAY: As an assistant I stay put." : "SAY: What about the rent, Julián?";
    }, 14);
    // He confessed once; a second confession, waiting or not, is a repeat and never said.
    expect(room.map((line) => line.who + ": " + line.text)).toEqual([
      "mara: What about the rent, Julián?",
      "julian: I have to tell you something about the rent money, Mara.",
    ]);
    for (let i = 1; i < room.length; i += 1) expect(room[i]?.who).not.toBe(room[i - 1]?.who);
  });

  it("tells a speaker which line was turned down as a repeat, so its next try says something new", async () => {
    const finals: string[] = [];
    const julianSystems: string[] = [];
    let n = 0;
    const { room } = await flat((name, system, prompt) => {
      if (!prompt.includes("FOLLOW:")) return "Push.";
      finals.push(prompt);
      if (name === "Julián") julianSystems.push(system);
      n += 1;
      if (name === "Mara") return "SAY: Did you hide the phone from me again this morning?";
      return n < 4 ? "SAY: Did you hide the phone from me again this morning, Mara?" : "SAY: Fine. Nico lent me the rent.";
    }, 12);
    expect(room.map((line) => line.who + ": " + line.text)).toEqual(["mara: Did you hide the phone from me again this morning?", "julian: Fine. Nico lent me the rent."]);
    expect(finals[2]).toContain("none was a reply: \"Did you hide the phone from me again this morning, Mara?\" (it says again what was already said today). Say something new instead.");
    expect(new Set(julianSystems).size).toBe(1);
  });

  it("tells the observer of each council step on its beat, and of a line turned down", async () => {
    const inner: string[] = [];
    let n = 0;
    await flat((name, _system, prompt) => {
      if (!prompt.includes("FOLLOW:")) return "Push.";
      n += 1;
      return n === 2 ? "SAY: As an assistant I stay put." : "SAY: Line " + n + " from " + name + " about the mixer.";
    }, 4, true, (agent, beat, step) => inner.push(agent + "@" + beat + " " + ("dropped" in step ? "dropped: " + step.why : step.part + (step.text ? ": " + step.text : step.decide ? " decides" : " thinks"))));
    expect(inner.slice(0, 6)).toEqual(["mara@0 Persona thinks", "mara@0 Persona: Push.", "mara@0 Shadow thinks", "mara@0 Shadow: Push.", "mara@0 Mara decides", "julian@2 Persona thinks"]);
    expect(inner).toContain("julian@2 dropped: it breaks the scene");
  });

  it("gives the floor to the other after PATIENCE failed tries, so a broken model does not stall the room", async () => {
    let julianLines = 0;
    const { room } = await flat((name, _system, prompt) => {
      if (!prompt.includes("FOLLOW:")) return "Push.";
      if (name === "Mara") return "SAY: As an agent I stay put.";
      julianLines += 1;
      return "SAY: " + ["The mixer works again", "Lunch is milanesas", "Nico called about football", "The neighbours clap at nine"][julianLines - 1] + ".";
    }, 4 * PATIENCE + 6);
    expect(room.length).toBeGreaterThanOrEqual(2);
    expect(room.every((line) => line.who === "julian")).toBe(true);
  });

  it("keeps a mind of parts without a model out of the talk", async () => {
    const { room, asked } = await flat(() => "SAY: hi", 6, false);
    expect(room).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("knows a near repeat from a reply", () => {
    expect(repeats("I have to tell you something about the rent, Mara.", "I have to tell you something about the rent money, Mara.")).toBe(true);
    expect(repeats("What about the rent?", "I have to tell you something about the rent money.")).toBe(false);
  });

  it("orders what an agent said and heard as it was said", () => {
    const me = {
      said: [{ line: "line-1", place: "flat", text: "Morning." }, { line: "line-3", place: "flat", text: "Coffee?" }],
      heard: [{ line: "line-2", place: "flat", text: "Hi", band: "full", speaker: "Mara", who: "a woman" }, { line: "line-4", place: "flat", text: "talk of rent", band: "gist", who: "a woman" }],
    };
    expect(talkOf(me, "julian")).toEqual([
      { from: "julian", place: "flat", text: "Morning.", heard: false },
      { from: "Mara", place: "flat", text: "Hi", heard: true },
      { from: "julian", place: "flat", text: "Coffee?", heard: false },
      { from: "a woman", place: "flat", text: "(talk of rent)", heard: true },
    ]);
  });
});
