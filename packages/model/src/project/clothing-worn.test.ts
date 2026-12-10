import { describe, expect, it } from "vitest";
import { wornAfter, wornAt, wornChanges, type WornEntry } from "./clothing-worn.ts";

const opening = { top: "shirt", legs: "trousers", feet: "shoes" };
const record: WornEntry[] = [
  { kind: "arrive", tick: 2, agent: "ana", place: "home" },
  { kind: "dress", tick: 5, agent: "ana", thing: "wardrobe", wears: "coat" },
  { kind: "dress", tick: 5, agent: "ben", thing: "wardrobe", wears: "umbrella" },
  { kind: "holding", tick: 6, agent: "ana", holding: { items: [], clothes: { top: "shirt", legs: "trousers", feet: "shoes", outerwear: "coat" } } },
  { kind: "edit", tick: 9, agent: "ana", by: "operator", edit: { op: "wear", garment: "hat" }, holding: { items: [], clothes: { ...opening, outerwear: "coat", head: "hat" } } },
  { kind: "dress", tick: 12, agent: "ana", thing: "wardrobe", takesOff: "coat" },
];

describe("clothes worn over a run", () => {
  it("reads a dress entry as one garment on or off and a holding as the whole outfit", () => {
    expect(wornAfter(opening, { kind: "dress", wears: "coat" })).toEqual({ ...opening, outerwear: "coat" });
    expect(wornAfter(opening, { kind: "dress", takesOff: "shoes" })).toEqual({ top: "shirt", legs: "trousers" });
    expect(wornAfter(opening, { kind: "dress", wears: "crown" })).toBeUndefined();
    expect(wornAfter(opening, { kind: "say", text: "hi" })).toBeUndefined();
    expect(wornAfter(opening, { kind: "holding", holding: { items: [] } })).toBeUndefined();
  });

  it("changes the outfit from the tick of the entry on", () => {
    expect(wornAt(opening, record, "ana", 4)).toEqual(opening);
    expect(wornAt(opening, record, "ana", 5)).toEqual({ ...opening, outerwear: "coat" });
    expect(wornAt(opening, record, "ana", 9)?.head).toBe("hat");
    expect(wornAt(opening, record, "ana", 12)).toEqual({ ...opening, head: "hat" });
    expect(wornAt(undefined, record, "ben", 5)).toEqual({ accessory: "umbrella" });
  });

  it("lists only real changes, so a holding that repeats a dress adds nothing", () => {
    const worn = new Map([["ana", opening]]);
    expect(wornChanges(worn, record).map((change) => [change.agent, change.tick])).toEqual([["ana", 5], ["ben", 5], ["ana", 9], ["ana", 12]]);
    expect(worn.get("ana")).toEqual({ ...opening, head: "hat" });
  });
});
