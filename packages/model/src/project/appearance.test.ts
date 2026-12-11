import { describe, expect, it } from "vitest";
import { appearanceOf, appearanceSchema, describedAppearance, withAppearance } from "./appearance.ts";

describe("describedAppearance", () => {
  it("reads hair, skin, glasses and clothes colours from plain words", () => {
    expect(describedAppearance("Dark brown hair in a loose bun, light olive skin, thin round glasses. A mustard cardigan over a cream t-shirt, grey leggings and slippers."))
      .toEqual({ hair: "bun", hairColor: "dark brown", skin: "light olive", glasses: "round", top: "mustard", topCut: "fitted", bottom: "grey" });
  });

  it("reads a beard and short hair apart", () => {
    expect(describedAppearance("Short dark hair, a short beard, fair skin, a faded navy hoodie and black track pants"))
      .toEqual({ hair: "short", hairColor: "dark brown", facialHair: "beard", skin: "fair", top: "navy", topCut: "hoodie", bottom: "black" });
  });

  it("gives nothing for words that name no look", () => {
    expect(describedAppearance("Funny, proud and evasive.")).toEqual({});
    expect(describedAppearance(undefined)).toEqual({});
  });
});

describe("appearanceOf", () => {
  it("lets a pick win over the description", () => {
    expect(appearanceOf({ appearance: { description: "long red hair", hair: "bob" } })).toEqual({ hair: "bob", hairColor: "red" });
  });

  it("rejects unknown picks", () => {
    expect(appearanceSchema.safeParse({ hair: "mohawk" }).success).toBe(false);
  });
});

describe("withAppearance", () => {
  it("sets a pick, clears it back to the profile and drops an empty appearance", () => {
    const picked = withAppearance({ description: "short black hair" }, "hair", "bun");
    expect(picked).toEqual({ description: "short black hair", hair: "bun" });
    expect(withAppearance(picked, "hair", "")).toEqual({ description: "short black hair" });
    expect(withAppearance({ hair: "bun" }, "hair", "")).toBeUndefined();
    expect(withAppearance({ hair: "bun" }, "description", "  a grey hoodie ")).toEqual({ hair: "bun", description: "a grey hoodie" });
  });
  it("refuses a value the field does not allow", () => {
    expect(withAppearance({ hair: "bun" }, "hair", "mohawk")).toEqual({ hair: "bun" });
  });
});
