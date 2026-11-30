import assert from "node:assert/strict";
import { test } from "vitest";
import { skins } from "../../core/index.js";
import { createPlaceIndex, type IndexedCity } from "../engines/street/layout/street-place-index.ts";
import { vehicleDescription, vehicleNames } from "../engines/street/layout/vehicle-inspection.ts";
import { dressingOf, plainDressing, transportName, word } from "./dressing.ts";

const project = { id: "p", name: "Rome", people: [{ id: "a", name: "Livia" }], teams: [] };

test("each skin dresses travel modes in its own words and falls back to the plain names", () => {
  const roman = dressingOf(skins.get("roman-empire")), city = dressingOf(skins.get("city"));
  assert.equal(transportName(roman, "boat"), "Roman boat");
  assert.equal(transportName(roman, "drive"), "Cart");
  assert.equal(transportName(city, "drive"), "Car");
  assert.equal(transportName(plainDressing, "rail"), "Rail");
  assert.equal(word(roman, "district"), "province");
  assert.equal(word(city, "district"), "district");
});

test("the Roman Empire names a private car a cart in the vehicle inspector and the place finder", () => {
  const car = { vehicleId: "car/a", driver: "a", mode: "drive", from: "x", to: "y", at: [0, 0, 0] };
  assert.equal(vehicleDescription(car, vehicleNames(project)).kind, "Car");
  const names = vehicleNames(project, null, dressingOf(skins.get("roman-empire")));
  assert.deepEqual(vehicleDescription(car, names), { name: "Livia", kind: "Cart", state: "driving", activity: "Driving from x to y" });
  const city: IndexedCity = { districts: new Map(), places: new Map(), buildings: new Map(), memberships: new Map(),
    transit: { stations: new Map([["quay", { id: "quay", name: "Ostia quay", at: [1, 0, 2], mode: "boat", terminal: true }]]) } };
  const { byId } = createPlaceIndex(city, project, new Map([["car/a", car]]), dressingOf(skins.get("roman-empire")));
  assert.equal(byId.get("@vehicle/car/a")?.name, "Livia’s cart");
  assert.equal(byId.get("quay")?.detail, "Roman boat terminal");
});
