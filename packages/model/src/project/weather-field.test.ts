import { test } from "vitest";
import assert from "node:assert/strict";
import { bandProfile, cellProfile, rainLevel, weatherAt, type WeatherReading } from "./weather-field.ts";

const calm: WeatherReading = { cloud: 0.3, rain: 0.2, wet: 0, sun: 0.7, wind: 0.2, direction: 45, precip: 0.6 };

test("a reading without a front or cells is the same everywhere", () => {
  assert.deepEqual(weatherAt(calm, 0, 0), { rain: 0.2, precip: 0.6, cover: 0.3 });
  assert.deepEqual(weatherAt(calm, 12, -7), weatherAt(calm, 0, 0));
});

test("a front rains inside its band only, under a cloud shield that runs ahead of it", () => {
  // Heading east: along-heading distance is x. The leading edge is 10 km east of the centre, the band 40 km deep.
  const reading: WeatherReading = { ...calm, cover: 0.2, drizzle: 0, front: { heading: 90, edge: 10, width: 40, rate: 3 } };
  const inside = weatherAt(reading, -10, 5), ahead = weatherAt(reading, 15, 0), far = weatherAt(reading, 200, 0), behind = weatherAt(reading, -40, 0);
  assert.equal(inside.precip, 3);
  assert.equal(inside.cover, 1);
  assert.equal(ahead.precip, 0);
  assert.ok(ahead.cover > 0.9 && far.cover === 0.2, "the shield thickens toward the edge and is gone far ahead");
  assert.equal(behind.precip, 0);
  assert.equal(bandProfile(-1, 40), 0);
  assert.ok(bandProfile(2, 40) > 0 && bandProfile(2, 40) < 1, "rain rises behind the leading edge");
});

test("a shower cell rains over its shaft and raises a tower of cloud a little wider", () => {
  const reading: WeatherReading = { ...calm, cover: 0.1, drizzle: 0, cells: [{ x: 2, z: -1, radius: 3, rate: 8 }] };
  assert.equal(weatherAt(reading, 2, -1).precip, 8);
  assert.equal(weatherAt(reading, 5.01, -1).precip, 0);
  assert.equal(weatherAt(reading, 4, -1).cover, 1);
  assert.equal(weatherAt(reading, 2 + 3 * 1.8, -1).cover, 0.1);
  assert.equal(cellProfile(0, 0), 0);
  assert.ok(Math.abs(rainLevel(2.5) - (1 - Math.exp(-1))) < 1e-12);
});
