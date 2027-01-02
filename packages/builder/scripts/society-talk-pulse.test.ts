import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts } from "./society-bodies.ts";
import { placeNews } from "./society-focus.ts";
import { hasInterruptiveNews, PACE_AMBIENT, PACE_QUIET, PACE_SOCIAL, QUIET, REST, talkPaceMinutes, talkPulse } from "./society-talk-pulse.ts";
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

  it("reports an open offer as such until the other person takes the item", () => {
    const record: WorldEntry[] = [
      { minute: 451, time: "07:31", tick: 1, kind: "hand", agent: "Ana", place: "cafe", item: "tea", to: "Bo" },
      { minute: 452, time: "07:32", tick: 2, kind: "take", agent: "Bo", place: "cafe", item: "book" },
      { minute: 453, time: "07:33", tick: 3, kind: "take", agent: "Bo", place: "cafe", item: "tea", from: "Ana" },
    ];
    const news = (n: number) => placeNews(record.slice(0, n), "cafe", 450, id => id, () => "cafe");
    expect(news(2)).toEqual(["Ana offered tea to Bo"]);
    expect(news(3)).toEqual(["Ana offered tea to Bo", "Bo took tea from Ana"]);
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

  it("wakes from rest cleanly across midnight wrap, keeps trailing context in teacher mode, and resolves wrapped placeNews", () => {
    const pulse = talkPulse();
    pulse.observe(new Map([["flat", people("Mara", "Julián")]]), 1435);
    pulse.rest("flat", 1435);
    expect(pulse.resting("flat", 1444, 12)).toBe(true);
    expect(pulse.resting("flat", 1445, 12)).toBe(false);
    expect(pulse.news("flat")).toEqual(["it has been quiet here since 23:55; it is 00:05 now"]);
    expect(pulse.heard("flat", 12, 16, 2)).toBe(2);
    expect(pulse.heard("flat", 13, 16, 2)).toBe(3);

    // Day-wrapped clock without monotonic day offset also wakes cleanly.
    pulse.rest("flat", 1435);
    expect(pulse.resting("flat", 4, 12)).toBe(true);
    expect(pulse.resting("flat", 5, 12)).toBe(false);

    const midnightRecord: WorldEntry[] = [
      { minute: 1430, time: "23:50", tick: 1, kind: "activity", agent: "mara", place: "flat", text: "Mara started reading" },
      { minute: 1438, time: "23:58", tick: 2, kind: "health", event: "cough", agent: "mara", place: "flat", text: "Mara coughs dryly" },
      { minute: 2, time: "00:02", tick: 3, kind: "health", event: "call_107", agent: "julian", place: "flat", text: "Julián called 107" },
    ];
    const name = (id: string): string => id[0]!.toUpperCase() + id.slice(1);
    expect(placeNews(midnightRecord, "flat", 1435, name, () => "flat", 1445)).toEqual(["Mara coughs dryly", "Julián called 107"]);
    expect(placeNews(midnightRecord.slice(0, 2), "flat", 1442, name, () => "flat", 1445)).toEqual([]);
  });

  it("paces teacher rooms by activity tier unless interruptive news arrives", async () => {
    expect(talkPaceMinutes(["eat", "cook"])).toBe(PACE_SOCIAL);
    expect(talkPaceMinutes(["tv", "read"])).toBe(PACE_AMBIENT);
    expect(talkPaceMinutes(["read", "work"])).toBe(PACE_QUIET);
    expect(talkPaceMinutes([undefined, "read"])).toBe(PACE_SOCIAL);
    expect(hasInterruptiveNews(["Mara started reading a book"])).toBe(false);
    expect(hasInterruptiveNews(["Elena came in"])).toBe(true);

    const agents = [agent("mara", "Mara"), agent("julian", "Julián")];
    const where: Record<string, Whereabouts> = {
      mara: { place: "flat", moving: false, activity: "read" },
      julian: { place: "flat", moving: false, activity: "work" },
    };
    const clock = { day: 0, minute: 600 };
    const spokenAt: number[] = [];
    const replies = [
      "Finishing this chapter before noon.",
      "The balcony basil needs water soon.",
      "Pass the salt for these empanadas.",
      "Here you go, careful, the pan is hot.",
      "That garlic smell came out amazing.",
      "Best batch all week, honestly.",
      "Let us save two for dinner later.",
      "Deal, I will hide them in the back.",
    ];
    let seq = 0;
    const talk = roomTalk({
      agents, localModel: false, cast: () => "", roomOf: () => "kitchen",
      view: { time: "10:00", get day() { return clock.day; }, get minute() { return clock.minute; }, places: [{ id: "flat", name: "Flat", kind: "home" }], where: (id) => where[id] ?? { moving: false } },
      heard: () => [],
      say: () => { spokenAt.push(clock.minute); },
      speak: () => async () => replies[seq++] ?? "Quiet update " + seq + ".",
      said: () => undefined,
      failed: (error) => { throw error; },
    });
    // Beat 0 at 10:00 opens; quiet solo block holds off until 10:15 (+15 sim-min).
    for (let i = 0; i < 20; i += 1) {
      clock.minute = 600 + i;
      talk(i);
      await settle();
    }
    expect(spokenAt).toEqual([600, 615]);
    // Switching to social `eat` runs natural 2-line back-and-forth exchanges every sim-minute (~30s/line), without PAUSE stacking.
    where["mara"] = { place: "flat", moving: false, activity: "eat" };
    where["julian"] = { place: "flat", moving: false, activity: "eat" };
    for (let i = 20; i < 23; i += 1) {
      clock.minute = 600 + i;
      talk(i);
      await settle();
    }
    expect(spokenAt).toEqual([600, 615, 620, 620, 621, 621, 622, 622]);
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
    expect(woke?.prompt).toContain("Just now here: Dev came in. Start from that.");
    expect(woke?.prompt, "the loop before the rest is not heard again").not.toContain("five euros");
    expect(woke?.system).toBe(asks[1]?.system);
  });
});
