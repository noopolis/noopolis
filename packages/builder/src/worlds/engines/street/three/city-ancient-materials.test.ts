import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { cityBackdrop } from "./city-backdrop.ts";

describe("cityBackdrop ancientMaterial isolation", () => {
  it("enables ancientMaterial only for Imperial Rome (1) and Classical Athens (2), never modern cities or Pompeii", () => {
    expect(cityBackdrop(cityMap("rome"), new Set()).ancientMaterial).toBe(1);
    expect(cityBackdrop(cityMap("athens"), new Set()).ancientMaterial).toBe(2);
    expect(cityBackdrop(cityMap("amsterdam"), new Set()).ancientMaterial).toBeUndefined();
    expect(cityBackdrop(cityMap("pompeii"), new Set()).ancientMaterial).toBeUndefined();
  });
});
