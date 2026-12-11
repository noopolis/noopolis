import { describe, expect, it } from "vitest";
import { clothesOf, emptySociety, garmentById, populationPreset, type Person, type Society } from "@noopolis/model";
import { garmentNote, outfitSummary, setClothesPreset, setClothesSlot } from "./agent-clothes.ts";

const anouk = (): Person => ({ id: "anouk", name: "Anouk", role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [] });
const city = (): Society => ({ ...emptySociety("Amsterdam"), id: "amsterdam", liveSession: { clothing: { era: "modern" } } });

describe("editing an agent's outfit", () => {
  it("starts from the population's pick and makes the outfit its own on a slot edit", () => {
    const project = city(), person = anouk();
    const before = clothesOf(project, person);
    expect(before).toEqual(populationPreset("amsterdam", "anouk").clothes);
    setClothesSlot(project, person, "accessory", "umbrella");
    expect(person.clothes).toEqual({ worn: { ...before, accessory: "umbrella" } });
    setClothesSlot(project, person, "accessory", undefined);
    expect(clothesOf(project, person).accessory).toBeUndefined();
    expect(outfitSummary(project, person).title).toBe("Own outfit");
  });

  it("picks a preset and resets to the population", () => {
    const project = city(), person = anouk();
    setClothesPreset(person, "warm");
    expect(outfitSummary(project, person)).toEqual({ title: "Wrapped up", note: "Warmth +18, keeps off 3 rain bands" });
    setClothesPreset(person, "");
    expect(person.clothes).toBeUndefined();
    // The name alone, so it fits a narrow panel; where it comes from goes on the line below.
    expect(outfitSummary(project, person).title).toBe(populationPreset("amsterdam", "anouk").name);
    expect(outfitSummary(project, person).note).toMatch(/^From the population\. Warmth \+/u);
    expect(() => setClothesPreset(person, "ballgown")).toThrow("outfit preset");
  });

  it("notes each garment's warmth and rain protection", () => {
    expect(garmentNote(garmentById("coat")!)).toBe("+8 warm, rain 1");
    expect(garmentNote(garmentById("umbrella")!)).toBe("rain 2");
    expect(garmentNote(garmentById("bag")!)).toBe("");
  });
});
