import { describe, expect, it } from "vitest";
import {
  checkedClothes, clothesOf, clothesPresets, clothesSource, clothingInstalled, clothingPopulations, clothingSlots, garmentById, garments,
  memberDraws, populationPreset, readClothing, seededDraw, takeOffGarment, wearGarment, wornText,
} from "./clothing.ts";
import { personSchema } from "./schema.ts";
import { wakeParts } from "../bundles/wake.ts";

const project = (clothing?: unknown) => ({ id: "amsterdam", liveSession: clothing === undefined ? {} : { clothing } });

it("keeps every seeded member draw identical when sharing its prefix", () => {
  for (const [seed, member] of [["amsterdam", "shop:1"], ["", "café.3"]] as const) {
    const draw = memberDraws(seed, member);
    for (const key of ["", "stride", "pace", "pair"]) {
      expect(draw(key)).toBe(seededDraw(seed, member + ":" + key));
    }
  }
});

describe("clothing catalogue", () => {
  it("has garments in every slot, each with warmth, rain protection and an icon", () => {
    for (const slot of clothingSlots) expect(garments.some((entry) => entry.slot === slot)).toBe(true);
    expect(new Set(garments.map((entry) => entry.id)).size).toBe(garments.length);
    for (const entry of garments) {
      expect(entry.warmth).toBeGreaterThanOrEqual(0);
      expect(entry.rain).toBeGreaterThanOrEqual(0);
      expect(entry.icon).not.toBe("");
    }
    expect(garmentById("Coat")?.slot).toBe("outerwear");
  });

  it("presets name only garments in their own slots", () => {
    for (const preset of clothesPresets) expect(checkedClothes(preset.clothes)).toEqual(preset.clothes);
    for (const shares of Object.values(clothingPopulations)) {
      expect(Object.values(shares).reduce((sum, share) => sum + share, 0)).toBeCloseTo(1);
      for (const id of Object.keys(shares)) expect(clothesPresets.some((preset) => preset.id === id)).toBe(true);
    }
  });
});

describe("outfit rules", () => {
  it("wearing replaces what is in the garment's slot, taking off empties it", () => {
    const worn = wearGarment({ outerwear: "jacket", top: "shirt" }, "coat");
    expect(worn).toEqual({ outerwear: "coat", top: "shirt" });
    expect(takeOffGarment(worn, "coat")).toEqual({ top: "shirt" });
    expect(takeOffGarment(worn, "umbrella")).toBe(worn);
    expect(() => wearGarment({}, "spacesuit")).toThrow("no garment");
  });

  it("drops unknown garments and garments in the wrong slot", () => {
    expect(checkedClothes({ head: "boots", top: "shirt", feet: "flippers" })).toEqual({ top: "shirt" });
  });

  it("names what is worn for the wake", () => {
    expect(wornText({ top: "sweater", legs: "trousers", outerwear: "coat" })).toBe("a sweater, trousers and a coat");
    expect(wornText({ accessory: "umbrella" })).toBe("an umbrella");
    expect(wornText({})).toBe("");
    const where = wakeParts({ time: "08:00", rules: "", people: [], things: [], holding: [], reach: [], news: { heard: 0, notices: 0, posts: [], messages: 0 }, spots: [], places: [], wearing: "a coat", feel: "You feel cold and dry." }).where;
    expect(where).toBe("You are outside. You wear a coat. You feel cold and dry.");
  });
});

describe("install and population defaults", () => {
  it("is installed only while the project carries settings, and checks them", () => {
    expect(clothingInstalled(project())).toBe(false);
    expect(clothingInstalled(project({}))).toBe(true);
    expect(readClothing(project({ era: "historical", coatBelowC: 10 }))).toEqual({ era: "historical", coatBelowC: 10 });
    expect(() => readClothing(project({ umbrellaFrom: 7 }))).toThrow("Clothing settings");
  });

  it("gives each resident a stable seeded preset from the era's mix", () => {
    const ids = Array.from({ length: 400 }, (_, index) => "person-" + index);
    const first = ids.map((id) => populationPreset("amsterdam", id).id);
    expect(ids.map((id) => populationPreset("amsterdam", id).id)).toEqual(first);
    const counts = new Map<string, number>();
    for (const id of first) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [id, share] of Object.entries(clothingPopulations.modern)) expect((counts.get(id) ?? 0) / ids.length).toBeCloseTo(share, 1);
    expect(new Set(ids.map((id) => populationPreset("rome", id, "historical").id))).toEqual(new Set(["tunic", "cloaked"]));
  });

  it("resolves a person's clothes: by hand, then a chosen preset, then the population", () => {
    const settings = project({});
    expect(clothesSource(settings, { id: "anouk" }).kind).toBe("population");
    expect(clothesOf(settings, { id: "anouk" })).toEqual(populationPreset("amsterdam", "anouk").clothes);
    expect(clothesOf(settings, { id: "anouk", clothes: { preset: "light" } })).toEqual({ top: "shirt", legs: "shorts", feet: "sandals" });
    expect(clothesOf(settings, { id: "anouk", clothes: { preset: "light", worn: { head: "cap", feet: "boots" } } })).toEqual({ head: "cap", feet: "boots" });
    expect(clothesSource(settings, { id: "anouk", clothes: { worn: {} } }).kind).toBe("custom");
  });

  it("keeps a person's clothes in the project schema", () => {
    const person = { id: "p", name: "Anouk", role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [], clothes: { worn: { head: "hat" } } };
    expect(personSchema.parse(person).clothes).toEqual({ worn: { head: "hat" } });
    expect(personSchema.safeParse({ ...person, clothes: { worn: { hat: "hat" } } }).success).toBe(false);
  });
});
