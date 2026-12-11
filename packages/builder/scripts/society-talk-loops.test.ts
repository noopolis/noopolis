// The Covid couple's loop: a small model that keeps following the same calm voice and keeps going back to one question.
// Room talk must remember the day, turn such lines down and let the held-back parts lead.
import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import { HELD_BACK, STREAK, voiceChoice, type Council } from "./society-council.ts";
import { HEARD, roomTalk, type LineTrace } from "./society-talk.ts";

const settle = async (): Promise<void> => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };
const JUNG = ["Persona", "Ego", "Shadow", "Self", "Anima"].map((name) => ({ name, voice: name + " wants its way." }));
const person = (id: string, name: string): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "flat", parts: JUNG });

/** The couple in one flat; each hears the last HEARD lines, as in the mind run. `reply` answers the person's final ask. */
async function couple(reply: (name: string, prompt: string, system: string) => string, beats: number) {
  const agents = [person("mara", "Mara"), person("julian", "Julián")];
  const where: Record<string, Whereabouts> = { mara: { place: "flat", moving: false }, julian: { place: "flat", moving: false } };
  const room: { who: string; text: string }[] = [];
  const councils: Council[] = [], traces: LineTrace[] = [], finals: string[] = [];
  const talk = roomTalk({
    agents, cast: () => "",
    view: { time: "10:00", minute: 600, places: [{ id: "flat", name: "The flat", kind: "home" }], where: (id) => where[id] ?? { moving: false } },
    heard: () => room.slice(-HEARD).map((line) => (agents.find((a) => a.id === line.who)?.name ?? "") + ": “" + line.text + "”"),
    say: (who, text) => { room.push({ who, text }); },
    speak: (agent) => async (system, prompt) => {
      if (!system.includes("FOLLOW")) return "Do what " + (/^You are (\w+)/.exec(system)?.[1] ?? "") + " wants.";
      finals.push(prompt + "\n" + system);
      return reply(agent.name, prompt, system);
    },
    said: (_who, _place, _text, trace) => traces.push(trace),
    deliberated: (council) => councils.push(council),
    failed: (error) => { throw error; },
  });
  for (let beat = 0; beat < beats; beat += 1) { talk(beat); await settle(); }
  return { room, councils, traces, finals };
}

// Lines that share no word, so only the voice rule decides who leads.
const THINGS = ["Kettle", "Window", "Mixer", "Balcony", "Pigeons", "Laundry"], STATES = ["sunny", "quiet", "broken", "cold"];
const fresh = (n: number): string => (THINGS[n % 6] ?? "") + n + " " + (STATES[n % 4] ?? "") + n + " today" + n + ".";

describe("a couple's talk over a day", () => {
  it("lets no part lead more than STREAK lines in a row, and a held-back Shadow break through", async () => {
    let n = 0;
    const { councils } = await couple(() => "FOLLOW: Self\nSAY: " + fresh(n++), 2 * (2 * HELD_BACK + 4) * 2 + 4);
    const mara = councils.filter((council) => council.agent === "mara").map((council) => council.winner);
    expect(mara.length).toBeGreaterThan(HELD_BACK + 2);
    for (let i = STREAK; i < mara.length; i += 1) expect(mara.slice(i - STREAK, i + 1).every((part) => part === mara[i])).toBe(false);
    expect(mara).toContain("Shadow");
    expect(councils.some((council) => /^Shadow was held back for \d+ lines and broke through$/.test(council.note ?? ""))).toBe(true);
  });

  it("tells a held-back part to lead, so the model only writes its line", () => {
    const won = Array.from({ length: HELD_BACK }, (_, i) => (i % 2 ? "Self" : "Ego"));
    expect(voiceChoice(["Persona", "Ego", "Shadow", "Self"], won)).toEqual({ open: ["Persona"], held: "Persona", note: "Persona was held back for 8 lines and broke through" });
    expect(voiceChoice(["Ego", "Self"], ["Self", "Self"])).toEqual({ open: ["Ego"], note: "Self had led 2 lines in a row" });
    expect(voiceChoice(["Ego", "Self"], ["Ego", "Self"])).toEqual({ open: ["Ego", "Self"] });
  });

  it("remembers the whole day: a line said before the last HEARD lines is still no reply", async () => {
    let n = 0;
    const first = "The kettle is on and the yerba is fresh, Julián.";
    const { room } = await couple(() => {
      n += 1;
      return "FOLLOW: Ego\nSAY: " + (n === 1 ? first : n === HEARD + 4 ? first : fresh(n));
    }, 2 * (HEARD + 6) + 4);
    expect(room.length).toBeGreaterThan(HEARD + 4);
    expect(room.filter((line) => line.text === first)).toHaveLength(1);
  });

  it("tells each speaker what the talk already went over today", async () => {
    let n = 0;
    const { finals } = await couple(() => "FOLLOW: Ego\nSAY: " + ["The rent is due Wednesday.", "Nico has the rent money.", "Lunch at one, milanesas."][n++ % 3] + " " + fresh(n), 8);
    expect(finals.at(-1)).toContain("Already talked about today: rent.");
  });

  it("keeps everything behind each line said: every prompt, the raw replies, the parts and the turned-down tries", async () => {
    let n = 0;
    const { room, traces } = await couple(() => {
      n += 1;
      return n === 2 ? "FOLLOW: Ego\nSAY: Did you see the phone, Mara?" : "FOLLOW: Ego\nSAY: " + (n === 1 ? "Did you see the phone?" : fresh(n));
    }, 6);
    expect(traces.map((trace) => trace.said)).toEqual(room.map((line) => line.text));
    const reply = traces[1];
    expect(reply?.asks.map((entry) => entry.who)).toEqual([...JUNG.map((part) => part.name), "Julián"]);
    expect(reply?.asks.at(-1)?.reply).toBe("FOLLOW: Ego\nSAY: " + reply?.said);
    expect(reply?.turnedDown).toEqual([{ text: "Did you see the phone, Mara?", why: "it opens like a recent line (\"did you see...\")" }]);
    expect(reply?.pushes.map((push) => push.part)).toEqual(JUNG.map((part) => part.name));
  });
});
