import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, teamFields, worksAt, type Person, type Society } from "@noopolis/model";
import { daySummary } from "./whereabouts-summary.ts";

const person = (more: Partial<Person> = {}): Person =>
  ({ id: "crema", name: "Crema-12", role: "", teamIds: ["cafe"], tools: [], story: "", goal: "", instructions: "", ...more });
const society = (people: Person[]): Society =>
  ({ ...emptySociety("Tower"), teams: [{ ...teamFields("cafe", "Brewed Awakening"), buildingUse: "cafe" }], people });

test("a stationary body's day says it stays at its post, even with trips left in its data", () => {
  const crema = person({ stationary: true, trips: [{ id: "out", from: "cafe", to: "cafe/common", departure: "09:00", mode: "Walk", minutes: 15, channels: [] }] });
  const s = society([crema]);
  assert.equal(daySummary(s, crema, worksAt(s, crema)), "Stays at its post in Brewed Awakening all day: it never walks, and only its arms and head move.");
  const loose = person({ stationary: true, teamIds: [] });
  assert.equal(daySummary(society([loose]), loose, undefined), "Choose its post: a stationary body stays where it works.");
  const walker = person({ trips: crema.trips });
  assert.equal(daySummary(society([walker]), walker, undefined), "Follows its own daily trips, set in Routine.");
});
