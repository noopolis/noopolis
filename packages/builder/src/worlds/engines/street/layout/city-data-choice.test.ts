// Doral has a plain and a measured data set; only the detailed look may read the measured one, and no other city changes.
import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { chooseCityData, cityFolder, detailedCityData } from "./city-data-choice.ts";
import { cityMap } from "./city-map-data.ts";
import type { CityMapFiles } from "./city-map-settled.ts";
import { cityMapFiles, releaseCityMapFiles, setCityMapFiles } from "./city-maps-browser.ts";
import { cityById } from "./city-registry.ts";
import { useMeasuredDoral } from "./doral-venue-test-support.ts";

afterEach(() => chooseCityData(null));

test("without the detailed look Doral reads its plain folder", () => {
  assert.equal(detailedCityData(), false);
  assert.equal(cityFolder("doral"), "doral");
});

test("the detailed look reads the measured Doral, and only Doral", () => {
  const plain = cityMap("doral"), plainCity = cityById("doral");
  useMeasuredDoral();
  assert.equal(cityFolder("doral"), "doral-detailed");
  assert.equal(cityFolder("evian"), "evian");
  assert.notEqual(cityMap("doral"), plain);
  assert.notDeepEqual(cityById("doral").definition.landmarks, plainCity.definition.landmarks);
  assert.equal(cityById("doral").definition.id, "doral");
  chooseCityData(null);
  assert.equal(cityMap("doral").buildings.length, plain.buildings.length);
  assert.deepEqual(cityById("doral").definition.landmarks, plainCity.definition.landmarks);
});

test("letting go of the other cities keeps the measured Doral that opens", () => {
  const files = {} as CityMapFiles, other = {} as CityMapFiles;
  chooseCityData(true);
  setCityMapFiles("doral-detailed", files);
  setCityMapFiles("evian", other);
  releaseCityMapFiles("doral");
  assert.equal(cityMapFiles("doral"), files);
  assert.equal(cityMapFiles("evian"), undefined);
  releaseCityMapFiles("evian");
  assert.equal(cityMapFiles("doral"), undefined);
});
