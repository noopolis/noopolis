import { describe, expect, it } from "vitest";
import { conversation, deedOf, noteDeed, onLines, openedLine, recentDeeds } from "./agent-lines.ts";

describe("agent lines", () => {
  it("names what each act tells of", () => {
    expect(deedOf("walks to Sphere Café", false)).toBe("went");
    expect(deedOf("stays put", false)).toBe("waited");
    expect(deedOf("reads the room: Max: hi", false)).toBe("read");
    expect(deedOf("drinks the espresso", false)).toBe("used");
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
    noteDeed("p", "max", "went", "walks to Sphere Café", "07:00");
    noteDeed("p", "max", "said", "Morning.", "07:01", "Sphere Café");
    noteDeed("p", "gus", "said", "Black.", "07:01");
    off();
    expect(heard).toBe(3);
    expect(recentDeeds("p", "max").map((line) => line.deed)).toEqual(["went", "said"]);
    expect(recentDeeds("p", "max")[1]).toMatchObject({ text: "Morning.", time: "07:01", where: "Sphere Café" });
    for (let i = 0; i < 30; i++) noteDeed("p", "dev", "did", "Thing " + i);
    expect(recentDeeds("p", "dev").map((line) => line.text)).toEqual(Array.from({ length: 24 }, (_, i) => "Thing " + (i + 6)));
    expect(recentDeeds("other", "max")).toEqual([]);
  });

  it("gathers the conversation an agent's lines were in, with what others said where it spoke", () => {
    noteDeed("c", "max", "said", "Morning, Crema.", "07:01", "Sphere Café");
    noteDeed("c", "crema", "said", "Grinder at 98 percent.", "07:01", "Sphere Café");
    noteDeed("c", "gus", "said", "Alone at home.", "07:02", "Ledger flat");
    noteDeed("c", "max", "said", "Narrated, said nowhere in particular.", "07:03");
    expect(conversation("c", "max").map((line) => line.agent + ": " + line.text))
      .toEqual(["max: Morning, Crema.", "crema: Grinder at 98 percent.", "max: Narrated, said nowhere in particular."]);
    expect(conversation("c", "gus").map((line) => line.text)).toEqual(["Alone at home."]);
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
