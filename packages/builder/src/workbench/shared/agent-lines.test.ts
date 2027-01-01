import { describe, expect, it } from "vitest";
import { setReplayTick } from "./replay-tick.ts";
import { conversation, deedOf, noteDeed, noteMindLine, onLines, openedLine, recentDeeds } from "./agent-lines.ts";

describe("agent lines", () => {
  it("names what each act tells of", () => {
    expect(deedOf("walks to Sphere Café", false)).toBe("went");
    expect(deedOf("stays put", false)).toBe("waited");
    expect(deedOf("reads the room: Max: hi", false)).toBe("read");
    expect(deedOf("drinks the espresso", false)).toBe("used");
    expect(deedOf("drinks from the mate thermos", false)).toBe("used");
    expect(deedOf("orders a flat white at the counter", false)).toBe("used");
    expect(deedOf("boards the U5", true)).toBe("went");
    expect(deedOf("puts on the apron", false)).toBe("used");
    expect(deedOf("sighs", false)).toBe("did");
    expect(deedOf("I wait for a response from Lieke.", false)).toBe("waited");
    expect(deedOf("says: \u201cMorning, Lieke!\u201d at the table", false)).toBeNull();
  });

  it("keeps each agent's recent lines and decisions, newest last and capped", () => {
    let heard = 0;
    const off = onLines(() => { heard++; });
    noteDeed("p", "max", "went", "walks to Sphere Café", { time: "07:00", body: "mechanical" });
    noteDeed("p", "max", "said", "Morning.", { time: "07:01", where: "Sphere Café" });
    noteDeed("p", "gus", "said", "Black.", { time: "07:01" });
    off();
    expect(heard).toBe(3);
    expect(recentDeeds("p", "max").map((line) => line.deed)).toEqual(["went", "said"]);
    expect(recentDeeds("p", "max")[1]).toMatchObject({ text: "Morning.", time: "07:01", where: "Sphere Café" });
    for (let i = 0; i < 30; i++) noteDeed("p", "dev", "did", "Thing " + i);
    expect(recentDeeds("p", "dev").map((line) => line.text)).toEqual(Array.from({ length: 24 }, (_, i) => "Thing " + (i + 6)));
    expect(recentDeeds("other", "max")).toEqual([]);
  });

  it("keeps the words delivered to a listener, even if silent, separately from the full place transcript", () => {
    const cafe = { kind: "say", time: "07:01", where: "Sphere Café", beat: 2 };
    noteMindLine("c", { ...cafe, agent: "max", text: "Morning, Crema." });
    noteMindLine("c", { ...cafe, agent: "crema", text: "Grinder at 98 percent." });
    expect(conversation("c", "max").map(l => l.text)).toEqual(["Morning, Crema."]);
    noteMindLine("c", { kind: "heard", agent: "gus", as: "a woman", text: "Grinder…", band: "partial", tick: 7, time: "07:02" }, 10);
    noteMindLine("c", { kind: "heard", agent: "max", as: "a voice", text: "someone talking", band: "gist" });
    expect(conversation("c", "gus")).toMatchObject([{ heard: { as: "a woman", band: "partial" }, text: "Grinder…", tick: 7 }]);
    expect(conversation("c", "gus")[0]?.beat).toBeUndefined();
    try {
      setReplayTick("c", 6);
      expect(conversation("c", "gus")).toEqual([]);
      setReplayTick("c", 7);
      expect(conversation("c", "gus").map(line => line.text)).toEqual(["Grinder…"]);
    } finally { setReplayTick("c", undefined); }
    expect(recentDeeds("c", "gus")).toEqual([]);
    expect(conversation("c", "max").map(l => l.text)).toEqual(["Morning, Crema.", "someone talking"]);
    expect(conversation("c", "crema").map(l => l.text)).toEqual(["Grinder at 98 percent."]);
  });

  it("retains the earlier rule and distinguishes narration after a change in control", () => {
    const actor = { agent: "anneke", kind: "act" };
    noteMindLine("change", { ...actor, body: "mechanical", text: "puts on a coat" });
    noteMindLine("change", { ...actor, body: "llm", text: "texts Wim" });
    noteMindLine("change", { ...actor, kind: "voice", text: "She walks." });
    expect(recentDeeds("change", "anneke")).toMatchObject([{ body: "mechanical" }, { body: "llm" }, { deed: "narrated" }]);
    expect(conversation("change", "anneke")).toMatchObject([{ deed: "narrated" }]);
  });

  it("opens the profile at the line a clicked speech bubble showed", () => {
    const page = new EventTarget();
    const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", { value: page, configurable: true });
    try {
      noteDeed("o", "max", "said", "Clicked line.");
      page.dispatchEvent(new CustomEvent("noopolis-speech-open", { detail: { agent: "max", text: "Clicked line." } }));
      expect(openedLine()).toEqual({ agent: "max", text: "Clicked line." });
    } finally {
      if (saved) Object.defineProperty(globalThis, "window", saved);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });
});
