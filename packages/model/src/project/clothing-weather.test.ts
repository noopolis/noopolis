import { describe, expect, it } from "vitest";
import { defaultDressRules, dressChange, dressJitter, feltText, feltWeather, rainBand } from "./clothing-weather.ts";
import { clothesPreset, wearGarment, type Clothes } from "./clothing.ts";

const light = clothesPreset("everyday")!.clothes;
const wardrobe = ["coat", "cloak", "raincoat", "sweater", "hat", "umbrella"];

describe("how clothing meets the weather", () => {
  it("bands rain levels: dry, drizzle, rain, pouring", () => {
    expect([0, 0.1, 0.4, 0.9].map(rainBand)).toEqual([0, 1, 2, 3]);
  });

  it("a coat turns a cold morning mild", () => {
    const morning = { temperature: 6, rain: 0 };
    expect(feltWeather(light, morning).warmth).toBe(-1);
    expect(feltWeather(wearGarment(light, "coat"), morning).warmth).toBe(0);
    expect(feltText(feltWeather(light, morning))).toBe("You feel cold and dry.");
  });

  it("an umbrella keeps drizzle and rain off, not a downpour", () => {
    const umbrella = wearGarment(light, "umbrella");
    expect(feltWeather(light, { temperature: 18, rain: 0.1 }).wet).toBe(1);
    expect(feltWeather(umbrella, { temperature: 18, rain: 0.4 }).wet).toBe(0);
    expect(feltWeather(umbrella, { temperature: 18, rain: 0.9 }).wet).toBe(1);
  });

  it("wind and getting wet make a body feel colder", () => {
    const calm = feltWeather(light, { temperature: 14, rain: 0 }).feltC;
    expect(feltWeather(light, { temperature: 14, rain: 0, wind: 1 }).feltC).toBe(calm - 6);
    expect(feltWeather(light, { temperature: 14, rain: 0.5 }).feltC).toBe(calm - 3);
  });

  it("assumes mild air when the weather sets no temperature", () => {
    expect(feltWeather(light, { rain: 0 }).warmth).toBe(0);
  });
});

describe("the dress rule", () => {
  it("puts a coat on below the threshold and takes it off well above it", () => {
    expect(dressChange(light, { temperature: 8, rain: 0 }, defaultDressRules, wardrobe)).toEqual({ wear: "coat" });
    const coated: Clothes = wearGarment(light, "coat");
    expect(dressChange(coated, { temperature: 14, rain: 0 }, defaultDressRules, wardrobe)).toBeUndefined();
    expect(dressChange(coated, { temperature: 17, rain: 0 }, defaultDressRules, wardrobe)).toEqual({ takeOff: "coat" });
  });

  it("takes an umbrella from drizzle and puts it away when dry", () => {
    expect(dressChange(light, { temperature: 18, rain: 0.1 }, defaultDressRules, wardrobe)).toEqual({ wear: "umbrella" });
    expect(dressChange(light, { temperature: 18, rain: 0.1 }, { ...defaultDressRules, umbrellaFrom: 2 }, wardrobe)).toBeUndefined();
    expect(dressChange(wearGarment(light, "umbrella"), { temperature: 18, rain: 0 }, defaultDressRules, wardrobe)).toEqual({ takeOff: "umbrella" });
  });

  it("changes only into what is on offer where the body stands", () => {
    expect(dressChange(light, { temperature: 2, rain: 0.5 }, defaultDressRules, [])).toBeUndefined();
    expect(dressChange(light, { temperature: 2, rain: 0.5 }, defaultDressRules, ["cloak", "umbrella"])).toEqual({ wear: "cloak" });
  });

  it("shifts a seeded body's threshold the same way every replay", () => {
    const shifts = Array.from({ length: 50 }, (_, index) => dressJitter("seed", "agent-" + index));
    expect(Array.from({ length: 50 }, (_, index) => dressJitter("seed", "agent-" + index))).toEqual(shifts);
    expect(Math.min(...shifts)).toBeGreaterThanOrEqual(-3);
    expect(Math.max(...shifts)).toBeLessThanOrEqual(3);
    expect(new Set(shifts).size).toBeGreaterThan(3);
    expect(dressChange(light, { temperature: 13, rain: 0 }, defaultDressRules, wardrobe, 2)).toEqual({ wear: "coat" });
    expect(dressChange(light, { temperature: 13, rain: 0 }, defaultDressRules, wardrobe, 0)).toBeUndefined();
  });
});
