import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import type { MoltnetMessage } from "./society-payload.ts";
import { roomTalk, spokenLine } from "./society-talk.ts";

const agent = (id: string, name: string, voice = true): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice, home: "home" });
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Ada and Bo at the office, Cy still walking there, Di there without a voice; seven beats of talk. */
async function office(speak: (system: string, prompt: string) => Promise<string>, ada: Partial<AgentMindSpec> = {}) {
  const agents = [{ ...agent("ada", "Ada"), ...ada }, agent("bo", "Bo"), agent("cy", "Cy"), agent("di", "Di", false)];
  const where: Record<string, Whereabouts> = { ada: { place: "office", moving: false }, bo: { place: "office", moving: false }, cy: { to: "office", moving: true }, di: { place: "office", moving: false } };
  const room: MoltnetMessage[] = [];
  const said: string[] = [];
  const talk = roomTalk({
    agents, cast: () => "Di (Editor, sitting at the desk)",
    view: { time: "09:00", minute: 540, places: [{ id: "office", name: "The Office", kind: "work" }, { id: "press", name: "The Press Room", kind: "work" }], where: (id) => where[id] ?? { moving: false } },
    // Everyone in the office hears every line: the hearing rule itself is covered in @noopolis/model.
    heard: () => room.map((message) => (agents.find((a) => a.id === message.from?.id)?.name ?? "") + ": \u201c" + message.parts.map((part) => part.text).join("") + "\u201d"),
    say: (who, text) => { room.push({ from: { id: who }, parts: [{ text }] }); },
    speak: () => speak,
    said: (who, place, text) => said.push(who + "@" + place + ": " + text),
    failed: (error) => { throw error; },
  });
  for (let beat = 0; beat < 7; beat += 1) { talk(beat); await settle(); await settle(); }
  return { said, room };
}

describe("room talk", () => {
  it("has voiced agents in one place take turns, each line answering what was said", async () => {
    const prompts: string[] = [];
    const { said, room } = await office(async (system, prompt) => {
      prompts.push(prompt);
      const me = /You are (\w+)/.exec(system)?.[1] ?? "";
      const last = /^(\w+): /m.exec(prompt.split("\n").at(-2) ?? "");
      return me + ": \"" + (last ? ["", "Hi", "Sure", "Right"][prompts.length - 1] + " " + last[1] + ", " + ["one", "two", "three", "four"][prompts.length - 1] : "Morning all") + "\"\nextra";
    });
    expect(said).toEqual(["ada@office: Morning all", "bo@office: Hi Ada, two", "ada@office: Sure Bo, three", "bo@office: Right Ada, four"]);
    expect(prompts[0]).toMatch(/\n\nAda:$/);
    expect(prompts[1]).toContain("What was said so far:\nAda: Morning all\nBo:");
    expect(room.map((message) => message.from?.id)).toEqual(["ada", "bo", "ada", "bo"]);
  });

  it("speaks each line in the speaker's own voice from its profile", async () => {
    const systems: string[] = [], prompts: string[] = [];
    const noir = "# Noir narrator\n\nClipped noir style, one sharp image per line.";
    await office(async (system, prompt) => { systems.push(system); prompts.push(prompt); return "Rain again. " + systems.length; }, { soul: noir });
    const [ada, bo] = systems;
    expect(ada).toMatch(/^You are Ada\./);
    expect(prompts[0]).toContain("Di (Editor, sitting at the desk)");
    expect(ada).toContain("Speak in your own voice:\n" + noir);
    expect(bo).toMatch(/^You are Bo\./);
    expect(bo).not.toContain("voice");
  });

  it("puts the speaker's job, duties and schedule before the talk, and steers drift back to the work", async () => {
    const systems: string[] = [], prompts: string[] = [];
    const brief = "Hold every filing to the paper's evidence standard.";
    const day = [{ at: 510, to: "office" }, { at: 570, to: "press" }];
    await office(async (system, prompt) => { systems.push(system); prompts.push(prompt); return "Line " + systems.length; }, { role: "Review editor", duties: brief, day });
    const [opening, reply] = systems;
    expect(opening).toMatch(/^You are Ada, Review editor\. Hold every filing/);
    expect(prompts[0]).toContain("Your schedule has you at The Office since 08:30. Next on your schedule, at 09:30: The Press Room.");
    expect(opening).toContain("mostly about what you are doing here and now: your job and duties if you work here, else what brought you here");
    expect(prompts[0]).toContain("Open with what you are here for right now.");
    expect(opening).not.toContain("about your day");
    expect(reply).toContain("If the talk drifted off into fancy, bring it back to what you are here for.");
    expect(systems[0]).toBe(systems[2]);
  });

  it("names what the room already went over, so the next line moves to another part of the work", async () => {
    const systems: string[] = [], prompts: string[] = [];
    const lines = ["The espresso grinder jams again.", "Espresso grinder needs a clean.", "Clean the espresso grinder after the rush.", "Fine."];
    await office(async (system, prompt) => { systems.push(system); prompts.push(prompt); return lines[systems.length - 1] ?? "Done " + systems.length; });
    expect(prompts[0]).not.toContain("Already talked about");
    expect(prompts[3]).toContain("Already talked about here today: espresso, grinder. Bring up something else you are here for");
    expect(systems[0]).toBe(systems[2]);
  });

  it("drops a line that only repeats one already said", async () => {
    const { said } = await office(async () => "Hello there! How can I help?");
    expect(said).toEqual(["ada@office: Hello there! How can I help?"]);
  });

  it("drops a line that talks about the machinery instead of the city", async () => {
    const { said, room } = await office(async () => "As an agent in this simulation, I stay put.");
    expect(said).toEqual([]);
    expect(room).toEqual([]);
  });

  it("keeps only the spoken line", () => {
    expect(spokenLine("**Ada**: \"Hi Bo.\"\nNotes", "Ada")).toBe("Hi Bo.");
    expect(spokenLine("\n“See you at lunch”", "Ada")).toBe("See you at lunch");
    expect(spokenLine("Ada, did you see the rent?", "Ada")).toBe("Did you see the rent?");
    expect(spokenLine("Bo, did you see the rent?", "Ada")).toBe("Bo, did you see the rent?");
    const long = "Great day too, Mina. I'm busy planning today's activities for the class project and discussing our upcoming exams. How about you? What is your plan for the rest of the week at school";
    expect(spokenLine(long, "Ada")).toBe("Great day too, Mina. I'm busy planning today's activities for the class project and discussing our upcoming exams. How about you?");
    expect(spokenLine("word ".repeat(50), "Ada")).toMatch(/^(word ){31}word\.\.\.$/);
  });
});

it("keeps sleepers out of room chat, including replies that finish after bedtime", async () => {
  const logged: string[] = [], events: string[] = [];
  let sleeping = true, asks = 0;
  const talk = roomTalk({
    agents: [agent("ada", "Ada"), agent("bo", "Bo")], cast: () => "", heard: () => [],
    view: { time: "23:30", minute: 1410, places: [], where: id => ({ place: "home", moving: false, sleeping: sleeping && id === "ada" }) },
    speak: () => async () => { asks++; await settle(); return "Did you water the basil?"; },
    say: id => { logged.push(id); }, said: id => events.push(id), failed: error => { throw error; },
  });
  talk(0);
  await settle();
  await settle();
  expect(asks).toBe(0);
  sleeping = false;
  talk(10);
  sleeping = true;
  await settle();
  await settle();
  expect(asks).toBe(1);
  expect([logged, events]).toEqual([[], []]);
  sleeping = false;
  talk(20);
  await settle();
  await settle();
  expect(events).toHaveLength(1);
});
