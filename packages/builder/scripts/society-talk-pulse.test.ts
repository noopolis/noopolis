import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import { placeNews } from "./society-focus.ts";
import { QUIET, REST, talkPulse } from "./society-talk-pulse.ts";
import { HEARD, roomTalk } from "./society-talk.ts";
import type { WorldEntry } from "./society-world.ts";

const agent = (id: string, name: string): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: true, home: "home" });
const settle = async (): Promise<void> => { for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };
const people = (...names: string[]) => names.map((name) => ({ id: name.toLowerCase(), name }));

describe("a room's pulse", () => {
  it("names who came in and who left, but not who was there when the run began", () => {
    const pulse = talkPulse();
    pulse.observe(new Map([["cafe", people("Max", "Crema")]]), 420);
    expect(pulse.news("cafe")).toEqual([]);
    pulse.observe(new Map([["cafe", people("Max", "Crema", "Gus")]]), 448);
    pulse.observe(new Map([["cafe", people("Max", "Gus")]]), 450);
    expect(pulse.news("cafe")).toEqual(["Gus came in", "Crema left"]);
    pulse.answered("cafe");
    expect(pulse.news("cafe")).toEqual([]);
  });

  it("rests until something happens, or until a quiet spell passes and the clock is the news", () => {
    const pulse = talkPulse();
    pulse.observe(new Map([["cafe", people("Max", "Gus")]]), 460);
    pulse.rest("cafe", 460);
    expect(pulse.resting("cafe", 460 + QUIET - 1, 12)).toBe(true);
    expect(pulse.resting("cafe", 460 + QUIET, 12)).toBe(false);
    expect(pulse.news("cafe")).toEqual(["it has been quiet here since 07:40; it is 07:50 now"]);
    expect(pulse.heard("cafe", 12, HEARD)).toBe(0);
    expect(pulse.heard("cafe", 14, HEARD)).toBe(2);
    pulse.rest("cafe", 480);
    pulse.observe(new Map([["cafe", people("Max", "Gus", "Dev")]]), 481);
    expect(pulse.resting("cafe", 481, 20)).toBe(false);
    expect(pulse.news("cafe")).toEqual(["Dev came in"]);
  });

  it("reads orders made, ready and served at the place from the world record", () => {
    const record: WorldEntry[] = [
      { minute: 440, time: "07:20", tick: 1, kind: "served", agent: "max", place: "cafe", item: "espresso" },
      { minute: 452, time: "07:32", tick: 2, kind: "used", agent: "crema", thing: "espresso machine", action: "make filter coffee" },
      { minute: 453, time: "07:33", tick: 3, kind: "ready", agent: "crema", place: "cafe", item: "filter coffee" },
      { minute: 454, time: "07:34", tick: 4, kind: "served", agent: "max", place: "bar", item: "beer" },
      { minute: 455, time: "07:35", tick: 5, kind: "served", agent: "max", place: "cafe", item: "filter coffee" },
    ];
    const name = (id: string): string => id[0]!.toUpperCase() + id.slice(1);
    expect(placeNews(record, "cafe", 445, name, () => "cafe")).toEqual([
      "Crema used the espresso machine: make filter coffee", "Crema's filter coffee is ready", "Max served a filter coffee",
    ]);
  });
});

describe("room talk that loops", () => {
  it("goes quiet instead of asking again, and starts over from an arrival without the loop", async () => {
    const agents = [agent("max", "Max"), agent("gus", "Gus"), agent("dev", "Dev")];
    const where: Record<string, Whereabouts> = { max: { place: "cafe", moving: false }, gus: { place: "cafe", moving: false }, dev: { moving: true, to: "cafe" } };
    const room: string[] = [], asks: { system: string; prompt: string }[] = [];
    let minute = 450;
    const talk = roomTalk({
      agents, cast: () => "", view: { time: "07:30", get minute() { return minute; }, places: [{ id: "cafe", name: "The Café", kind: "shop" }], where: (id) => where[id] ?? { moving: false } },
      heard: () => room.slice(-HEARD),
      say: (who, text) => { room.push(who + ": " + text); },
      // The first line lands; after it the model only ever says it again.
      speak: () => async (system, prompt) => { asks.push({ system, prompt }); return "The flat white is five euros, same as yesterday."; },
      said: () => undefined, failed: (error) => { throw error; },
    });
    let beat = 0;
    const play = async (beats: number): Promise<void> => { for (const end = beat + beats; beat < end; beat += 1) { talk(beat); await settle(); } };
    await play(2 * (REST + 2));
    expect(room).toHaveLength(1);
    expect(asks).toHaveLength(REST + 1);
    await play(20);
    expect(asks, "a resting room asks the model nothing").toHaveLength(REST + 1);
    where["dev"] = { place: "cafe", moving: false };
    minute += 1;
    await play(2);
    const woke = asks[REST + 1];
    expect(woke?.system).toContain("Just now here: Dev came in. Start from that.");
    expect(woke?.prompt, "the loop before the rest is not heard again").not.toContain("five euros");
  });
});
