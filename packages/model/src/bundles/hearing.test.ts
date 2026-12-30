import { describe, expect, it } from "vitest";
import { bandOf, bodyHearing, crowdQuiet, hear, keptShare, maskWords, mergedGist, reachOf, spotDistance, type Listener, type Utterance } from "./hearing.ts";

const line = (over: Partial<Utterance> = {}): Utterance => ({ id: "l1", text: "One flat white please, to take away", volume: "normal", speaker: "Dev", at: { spot: "counter", outside: false }, ...over });
const listener = (over: Partial<Listener> = {}): Listener => ({ id: "gus", name: "Gus", at: { spot: "counter", outside: false }, hearing: bodyHearing(), knows: () => false, ...over });

describe("hearing", () => {
  it("measures spots: same 1 m, other 4 m, an open wall to the terrace 8 m more", () => {
    expect(spotDistance({ spot: "counter", outside: false }, { spot: "counter", outside: false })).toBe(1);
    expect(spotDistance({ spot: "counter", outside: false }, { spot: "table 1", outside: false })).toBe(4);
    expect(spotDistance({ spot: "counter", outside: false }, { spot: "terrace 1", outside: true })).toBe(12);
  });

  it("picks the band from distance over reach", () => {
    expect(reachOf("normal", 1, 1)).toBe(10);
    expect(bandOf(1, 10)).toBe("clear");
    expect(bandOf(8, 10)).toBe("partial");
    expect(bandOf(12, 10)).toBe("gist");
    expect(bandOf(25, 10)).toBe("nothing");
  });

  it("shortens everyone's range in a crowd, never below 0.3", () => {
    expect(crowdQuiet(1, 0)).toBe(1);
    expect(crowdQuiet(1, 2)).toBeCloseTo(0.81);
    expect(crowdQuiet(0.5, 20)).toBe(0.3);
  });

  it("hears every word next to the speaker and only the gist on the terrace", () => {
    expect(hear(line(), listener(), 1, "run")).toEqual({ band: "clear", text: "One flat white please, to take away", speaker: "Dev", who: "Dev" });
    expect(hear(line(), listener({ at: { spot: "terrace 1", outside: true } }), 1, "run")).toEqual({ band: "gist", text: "someone talking at the counter", speaker: null, who: "someone" });
    expect(hear(line({ volume: "whisper" }), listener({ at: { spot: "terrace 1", outside: true } }), 1, "run")).toBeNull();
  });

  it("masks a partial line the same way for the same run, line and listener", () => {
    const far = listener({ at: { spot: "table 1", outside: false } });
    const once = hear(line(), far, 0.6, "run");
    expect(once?.band).toBe("partial");
    expect(hear(line(), far, 0.6, "run")).toEqual(once);
    expect(keptShare(0.5)).toBe(1);
    expect(keptShare(1)).toBeCloseTo(0.4);
    expect(maskWords("a b c d e f g h", 0.4, "x")).toMatch(/\.\.\./);
  });

  it("retains a voice when a partial mask removes the last word", () => {
    const voice = hear(line({ text: "Tea?", id: "line-1", at: { room: "kitchen", outside: false } }),
      listener({ id: "b", at: { room: "living room", outside: false } }), 1, "probe2");
    expect(voice).toMatchObject({ band: "gist", text: "someone talking" });
  });

  it("runs the same rule for a dog and a robot with their own numbers", () => {
    const dog = listener({ name: "Rex", knows: (who) => who === "Ana", hearing: bodyHearing({ body: "dog" }), at: { spot: "terrace 1", outside: true } });
    expect(hear(line({ text: "Rex, come here", speaker: "Ana" }), dog, 1, "run")?.text).toBe("Ana calls your name, calm voice");
    const robot = listener({ hearing: bodyHearing({ body: "robot", gist: false }), at: { spot: "terrace 1", outside: true } });
    expect(hear(line(), robot, 1, "run")).toBeNull();
  });

  it("merges gist lines from one spot", () => {
    expect(mergedGist([{ who: "someone", text: "someone with a raised voice at the bar" }, { who: "Max", text: "Max with a raised voice at the bar" }])).toBe("two people with a raised voice at the bar");
  });

  it("attenuates speech across closed indoor home rooms so normal talk muffles to gist while shouting carries clearly", () => {
    const kitchen = { outside: false, room: "kitchen" };
    const bath = { outside: false, room: "bathroom" };
    const living = { outside: false, room: "living room" };
    expect(spotDistance(kitchen, bath)).toBe(13);
    expect(spotDistance(kitchen, living)).toBe(7);
    expect(hear(line({ at: kitchen, volume: "normal" }), listener({ at: bath }), 1, "run")?.band).toBe("gist");
    expect(hear(line({ at: kitchen, volume: "whisper" }), listener({ at: bath }), 1, "run")).toBeNull();
    expect(hear(line({ at: kitchen, volume: "shout" }), listener({ at: bath }), 1, "run")?.band).toBe("clear");
    expect(hear(line({ at: kitchen, volume: "normal" }), listener({ at: living }), 1, "run")?.band).toBe("partial");
  });

  it("attenuates speech across 2D floor coordinates (same aisle clear, adjacent aisle partial, across store gist)", () => {
    const aisle1 = { spot: "aisle 1", outside: false, xy: [0, 6] as const };
    const aisle2 = { spot: "aisle 2", outside: false, xy: [6, 6] as const };
    const checkout = { spot: "checkout", outside: false, xy: [12, 6] as const };
    const entrance = { spot: "entrance", outside: false, xy: [13, 8] as const };
    expect(spotDistance(aisle2, { spot: "aisle 2", outside: false, xy: [6, 6] })).toBe(1);
    expect(spotDistance(checkout, entrance)).toBe(2.2);
    expect(spotDistance(aisle1, aisle2)).toBe(6);
    expect(spotDistance(aisle1, checkout)).toBe(12);
    expect(hear(line({ at: aisle2, volume: "normal" }), listener({ at: aisle2 }), 1, "run")?.band).toBe("clear");
    expect(hear(line({ at: checkout, volume: "normal" }), listener({ at: entrance }), 1, "run")?.band).toBe("clear");
    expect(hear(line({ at: aisle2, volume: "normal" }), listener({ at: aisle1 }), 1, "run")?.band).toBe("partial");
    expect(hear(line({ at: aisle1, volume: "normal" }), listener({ at: checkout }), 1, "run")?.band).toBe("gist");
    expect(hear(line({ at: aisle1, volume: "shout" }), listener({ at: checkout }), 1, "run")?.band).toBe("clear");
  });
});
