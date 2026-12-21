import { describe, expect, it } from "vitest";
import { clothesOf, emptySociety, wornChanges, type Clothes, type Person, type Society, type WornEntry } from "@noopolis/model";
import { liveWorn, normalizeLiveFrame } from "../../worlds/contract/index.ts";
import { clearWorn, isWornChange, noteWorn, wornAtTick } from "./live-worn.ts";

const person = (id: string, clothes?: Person["clothes"]): Person =>
  ({ id, name: id, role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [], ...(clothes && { clothes }) });
const project = (installed: boolean): Society => ({
  ...emptySociety("Town"), id: "town", people: [person("ana", { preset: "everyday" }), person("ben")],
  liveSession: installed ? { clothing: { era: "modern" } } : {},
});

/** What the world draws an agent wearing at a tick: the run's record, through the page store, a frame and the view. */
function drawnAt(tick: number, installed = true): Clothes | undefined {
  const worn = wornAtTick("town", tick), frame = normalizeLiveFrame({ tick, agents: [], ...(worn && { worn }) });
  return liveWorn(project(installed), () => tick * 1000)(frame)?.of("ana");
}

describe("outfits in playback", () => {
  it("a dress event at tick N changes the drawn outfit from tick N on, live and in a replay", () => {
    clearWorn("town");
    const opening = clothesOf(project(true), person("ana", { preset: "everyday" }));
    const record: WornEntry[] = [
      { kind: "dress", tick: 7, agent: "ana", thing: "wardrobe", wears: "coat" },
      { kind: "edit", tick: 11, agent: "ana", by: "operator", edit: { op: "wear", garment: "hat" }, holding: { items: [], clothes: { ...opening, outerwear: "coat", head: "hat" } } },
    ];
    for (const change of wornChanges(new Map([["ana", opening]]), record)) {
      expect(isWornChange(JSON.parse(JSON.stringify(change)))).toBe(true);
      noteWorn("town", change);
    }
    expect(drawnAt(6)).toEqual(opening);
    expect(drawnAt(7)).toEqual({ ...opening, outerwear: "coat" });
    expect(drawnAt(10)?.head).toBeUndefined();
    expect(drawnAt(11)).toEqual({ ...opening, outerwear: "coat", head: "hat" });
    // Played back from the start again, the record dresses the figure the same way at the same ticks.
    expect([3, 7, 12].map((tick) => drawnAt(tick)?.outerwear)).toEqual([undefined, "coat", "coat"]);
  });

  it("draws nothing at all while Clothing is not installed", () => {
    expect(drawnAt(11, false)).toBeUndefined();
  });

  it("a run that restarts earlier drops the changes after it, and a new run starts clean", () => {
    clearWorn("town");
    noteWorn("town", { agent: "ana", tick: 9, clothes: { outerwear: "coat" } });
    noteWorn("town", { agent: "ana", tick: 4, clothes: { head: "cap" } });
    expect(wornAtTick("town", 12)).toEqual({ ana: { head: "cap" } });
    clearWorn("town");
    expect(wornAtTick("town", 12)).toBeUndefined();
  });
});
