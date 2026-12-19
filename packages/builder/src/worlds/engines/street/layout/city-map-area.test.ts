// Areas added past a city's core box (properties.late) belong to a map that reaches past its core; a map cut to the core
// leaves them out, so a hidden district takes its landmarks with it and needs no registry revert.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { CityArea } from "@noopolis/model";
import { areasOn } from "./city-map-area.ts";
import type { City } from "./city-registry.ts";
import { findCityById } from "./city-registry.ts";

const area = (id: string, late?: boolean): CityArea => ({ id, role: "landmark", name: id, ring: [], at: [0, 0], ...(late && { late }) });
const city = { areas: [area("base"), area("added", true)] } as unknown as City;
const ids = (list: readonly CityArea[]): string[] => list.map((a) => a.id);

test("a map that reaches past its core holds the late areas", () => {
  assert.deepEqual(ids(areasOn(city, { bounds: [0, 10, 0, 20], core: [0, 10, 0, 10] })), ["base", "added"]);
});

test("a map cut to its core, or with no core, leaves the late areas out", () => {
  assert.deepEqual(ids(areasOn(city, { bounds: [0, 10, 0, 10], core: [0, 10, 0, 10] })), ["base"]);
  assert.deepEqual(ids(areasOn(city, { bounds: [0, 10, 0, 10] })), ["base"]);
});

test("Rome's Aventine district and landmarks are all late, and its base areas are not", () => {
  const rome = findCityById("rome")!;
  const late = rome.areas.filter((a) => a.late);
  assert.ok(late.some((a) => a.id === "aventine" && a.role === "district"));
  assert.ok(late.some((a) => a.id === "porta-ostiensis"));
  assert.equal(late.length, 47);
  assert.ok(!late.some((a) => a.id === "extent" || a.id === "pantheon"));
});
