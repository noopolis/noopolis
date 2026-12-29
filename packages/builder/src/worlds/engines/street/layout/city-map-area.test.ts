// Areas added past a city's core box (properties.late) belong to a map that reaches past its core; a map cut to the core
// leaves them out, so a hidden district takes its landmarks with it and needs no registry revert.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { CityArea } from "@noopolis/model";
import { areasOn } from "./city-map-area.ts";
import type { City } from "./city-registry.ts";
import { findCityById } from "./city-registry.ts";

const area = (id: string, late?: boolean, outer?: boolean, stage?: string): CityArea =>
  ({ id, role: "landmark", name: id, ring: [], at: [0, 0], ...(late && { late }), ...(outer && { outer }), ...(stage && { stage }) });
const city = { areas: [area("base"), area("added", true)] } as unknown as City;
const outerCity = { areas: [area("base"), area("added", true), area("far", true, true)] } as unknown as City;
const ids = (list: readonly CityArea[]): string[] => list.map((a) => a.id);

test("a map that reaches past its core holds the late areas", () => {
  assert.deepEqual(ids(areasOn(city, { bounds: [0, 10, 0, 20], core: [0, 10, 0, 10] })), ["base", "added"]);
});

test("a map cut to its core, or with no core, leaves the late areas out", () => {
  assert.deepEqual(ids(areasOn(city, { bounds: [0, 10, 0, 10], core: [0, 10, 0, 10] })), ["base"]);
  assert.deepEqual(ids(areasOn(city, { bounds: [0, 10, 0, 10] })), ["base"]);
});

test("an outer area is held only by a map that reaches past its inner box, so a hidden outer district leaves with its rows", () => {
  const core: [number, number, number, number] = [0, 10, 0, 10], inner: [number, number, number, number] = [0, 10, 0, 20];
  assert.deepEqual(ids(areasOn(outerCity, { bounds: [0, 30, 0, 20], core, inner })), ["base", "added", "far"], "past the inner box: all of them");
  assert.deepEqual(ids(areasOn(outerCity, { bounds: [0, 10, 0, 20], core, inner })), ["base", "added"], "past the core only: the late rows, not the outer");
  assert.deepEqual(ids(areasOn(outerCity, { bounds: [0, 10, 0, 20], core })), ["base", "added"], "no inner box: no outer rows");
  assert.deepEqual(ids(areasOn(outerCity, { bounds: [0, 10, 0, 10], core })), ["base"], "cut to the core: base only");
});

test("Rome's Caelian district and landmarks are late and outer, its Aventine rows late only", () => {
  const rome = findCityById("rome")!;
  const outer = rome.areas.filter((a) => a.outer);
  assert.ok(outer.every((a) => a.late), "an outer row is also late, so a map cut to its core drops it");
  assert.ok(outer.some((a) => a.id === "caelian-district" && a.role === "district"));
  assert.ok(outer.some((a) => a.id === "lateran-basilica") && outer.some((a) => a.id === "porta-capena"));
  assert.equal(outer.length, 31, "the Caelian's 28 outer rows plus the two Esquiline districts and the Quirinal");
  assert.ok(!rome.areas.some((a) => a.outer && a.id.startsWith("aventine")), "no Aventine row is outer");
});

test("a staged area is held only when the map's districts list includes its stage", () => {
  const staged = { areas: [area("base"), area("eq", true, false, "esquiline")] } as unknown as City;
  const core: [number, number, number, number] = [0, 10, 0, 10];
  assert.deepEqual(ids(areasOn(staged, { bounds: [0, 10, 0, 20], core, districts: ["esquiline"] })), ["base", "eq"]);
  assert.deepEqual(ids(areasOn(staged, { bounds: [0, 10, 0, 20], core })), ["base"]);
});

test("Rome's Aventine, Caelian, Esquiline and Quirinal rows are late, and its base areas are not", () => {
  const rome = findCityById("rome")!;
  const late = rome.areas.filter((a) => a.late);
  assert.ok(late.some((a) => a.id === "aventine" && a.role === "district"));
  assert.ok(late.some((a) => a.id === "porta-ostiensis"));
  assert.equal(late.length, 47 + 28 + 17 + 24 + 57, "the Aventine's 47, Caelian's 28, the Esquiline's 17 and 24 and the Quirinal's 57 late rows");
  assert.ok(!late.some((a) => a.id === "extent" || a.id === "pantheon"));
});
