import { describe, expect, it } from "vitest";
import { deedOf, noteDeed, onLines, recentLines } from "./agent-lines.ts";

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
  });

  it("keeps each agent's recent lines and decisions apart, newest last and capped", () => {
    let heard = 0;
    const off = onLines(() => { heard++; });
    noteDeed("p", "max", "went", "walks to Sphere Café", "07:00");
    noteDeed("p", "max", "said", "Morning.", "07:01", "Sphere Café");
    noteDeed("p", "gus", "said", "Black.", "07:01");
    off();
    expect(heard).toBe(3);
    expect(recentLines("p", "max").map((line) => line.text)).toEqual(["Morning."]);
    expect(recentLines("p", "max", false).map((line) => line.deed)).toEqual(["went", "said"]);
    expect(recentLines("p", "max")[0]).toMatchObject({ time: "07:01", where: "Sphere Café" });
    for (let i = 0; i < 30; i++) noteDeed("p", "dev", "said", "Line " + i);
    expect(recentLines("p", "dev").map((line) => line.text)).toEqual(Array.from({ length: 24 }, (_, i) => "Line " + (i + 6)));
    expect(recentLines("other", "max")).toEqual([]);
  });
});
