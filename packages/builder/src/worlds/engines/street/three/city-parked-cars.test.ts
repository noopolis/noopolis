import assert from "node:assert/strict";
import { test } from "vitest";
import { STREET_CAR_SPECS } from "../../../shared/three/index.ts";
import { PARKED_CARS } from "../layout/city-map-survey.ts";
import { parkedType } from "./city-survey-vehicles.ts";

test("the local car mix fits the measured length of every bay", () => {
  for (const city of ["berlin", "new-york", "tokyo", "buenos-aires", "buenos-aires-almagro"]) {
    const ids = new Set<string>();
    for (const [index, { length, model }] of PARKED_CARS.entries()) for (let look = 0; look < 64; look++) {
      const id = parkedType(city, model, look * 13 + index);
      assert.ok(STREET_CAR_SPECS[id].lengthM <= length, `${city} ${model} ${id}`);
      ids.add(id);
    }
    assert.ok(ids.has("saloon-mid"));
    assert.equal(ids.has("box-city"), city === "tokyo");
    assert.equal(ids.has("pickup-crew"), city === "new-york");
    assert.equal(ids.has("suv-large"), city === "new-york");
    assert.equal(ids.has("hatch-classic"), city.startsWith("buenos-aires"));
  }
});

test("Berlin retains both surveyed SUV shapes, including the short SUV with its cabin", () => {
  assert.equal(parkedType("berlin", "sedan", 365), "suv-compact-b");
  for (let seed = 0; seed < 1000; seed++) {
    if (seed % 3 === 1) assert.equal(parkedType("berlin", "sedan", seed), "suv-compact-a");
    if (seed % 3 === 2) assert.equal(parkedType("berlin", "sedan", seed), "suv-compact-b");
  }
});
