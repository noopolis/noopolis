import { describe, expect, it } from "vitest";
import { appearanceOf, appearanceSchema, type Appearance } from "./appearance.ts";
import { customLook, seededLook, seedOf, withCustom } from "./appearance-custom.ts";
import { FACE_CONTROLS, IDENTITY_COUNT, IDENTITY_LIMIT, IDENTITY_REACH } from "./appearance-shape.ts";

const adult = { id: "anneke", character: "custom/woman", age: 34 } as const;

describe("seededLook", () => {
  it("gives the same look for the same seed and a different one for another", () => {
    expect(seededLook(42, "custom/woman")).toEqual(seededLook(42, "custom/woman"));
    expect(seededLook(42, "custom/woman").face).not.toEqual(seededLook(43, "custom/woman").face);
  });
  it("keeps every control in range and leaves height to the look", () => {
    for (let seed = 0; seed < 200; seed++) {
      const look = seededLook(seed, seed % 2 ? "custom/man" : "custom/woman");
      for (const c of FACE_CONTROLS) expect(Math.abs(look.face[c])).toBeLessThanOrEqual(1);
      expect(look.identity).toHaveLength(IDENTITY_COUNT);
      expect(look.body.height).toBe(0);
    }
  });
});

describe("customLook", () => {
  it("seeds from the id when unset, so a person keeps one face across saves", () => {
    expect(customLook(adult)?.seed).toBe(seedOf("anneke"));
    expect(customLook(adult)).toEqual(customLook(JSON.parse(JSON.stringify(adult))));
  });
  it("lets each set field win over the seed", () => {
    const look = customLook({ ...adult, appearance: { seed: 7, face: { jaw: 0.9 }, hairCut: "ponytail01", skin: "deep", wear: { top: "teal", layers: ["hat"] } } });
    expect(look?.seed).toBe(7);
    expect(look?.face.jaw).toBe(0.9);
    expect(look?.face.nose).toBe(seededLook(7, "custom/woman").face.nose);
    expect(look?.hairCut).toBe("ponytail01");
    expect(look?.skin).toBe("#4a2c1a");
    expect(look?.wear.top).toBe("#2f7a7a");
    expect(look?.layers).toEqual(["hat"]);
  });
  it("maps an older hair style pick to a cut the base carries", () => {
    expect(customLook({ ...adult, appearance: { hair: "bob" } })?.hairCut).toBe("bob02");
  });
  it("never dresses a minor or a person without a custom base in one", () => {
    expect(customLook({ ...adult, age: 15 })).toBeUndefined();
    expect(customLook({ ...adult, age: undefined, householdRole: "child" })).toBeUndefined();
    expect(customLook({ ...adult, character: "almagro/mara" })).toBeUndefined();
    expect(customLook({ id: "x" })).toBeUndefined();
  });
});

describe("saved appearances", () => {
  it("still read an old save with only the first picks", () => {
    const old = { description: "short black hair", hair: "bun", skin: "olive", glasses: "round" } as const;
    expect(appearanceSchema.parse(old)).toEqual(old);
    expect(appearanceOf({ appearance: old })).toEqual({ hair: "bun", hairColor: "black", skin: "olive", glasses: "round" });
  });
  it("round-trip the custom fields through JSON", () => {
    const saved = { seed: 12, face: { jaw: -0.4, identity: Array<number>(IDENTITY_COUNT).fill(0.5) }, body: { hips: 0.3, height: 0.5 }, complexion: { shade: 0.2 },
      hairCut: "short04", wear: { top: "navy", layers: ["jacket"] } } satisfies Appearance;
    expect(appearanceSchema.parse(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(appearanceOf({ appearance: saved }).height).toBeCloseTo(1.04);
  });
  it("refuse values out of range", () => {
    expect(appearanceSchema.safeParse({ face: { jaw: 2 } }).success).toBe(false);
    expect(appearanceSchema.safeParse({ face: { identity: [1] } }).success).toBe(false);
    expect(appearanceSchema.safeParse({ hairCut: "mohawk" }).success).toBe(false);
  });
});

describe("identity reach", () => {
  it("keeps every seeded identity and scales longer saved ones down to the reach", () => {
    for (let seed = 0; seed < 2000; seed++) expect(Math.hypot(...seededLook(seed, "custom/man").identity)).toBeLessThan(IDENTITY_REACH);
    const all = Array<number>(IDENTITY_COUNT).fill(IDENTITY_LIMIT);
    const look = customLook({ id: "x", character: "custom/man", age: 30, appearance: { face: { identity: all } } });
    expect(Math.hypot(...(look?.identity ?? []))).toBeCloseTo(IDENTITY_REACH);
    expect(look?.identity[0]).toBeCloseTo(IDENTITY_REACH / Math.sqrt(IDENTITY_COUNT));
  });
});

describe("withCustom", () => {
  it("sets and clears a nested field and drops what is left empty", () => {
    const set = withCustom(undefined, "face.jaw", 0.5);
    expect(set).toEqual({ face: { jaw: 0.5 } });
    expect(withCustom(set, "face.jaw", undefined)).toBeUndefined();
    expect(withCustom({ seed: 3 }, "seed", 9)).toEqual({ seed: 9 });
    expect(withCustom({ seed: 3 }, "face.jaw", 4)).toEqual({ seed: 3 });
  });
});
