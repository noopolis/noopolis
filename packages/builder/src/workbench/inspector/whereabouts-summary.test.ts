import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, setOwnChoice, teamFields, worksAt, type Person, type Society } from "@noopolis/model";
import { daySummary, nextPlan } from "./whereabouts-summary.ts";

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

test("the next plan of somebody who decides alone is the first trip ahead that leads elsewhere", () => {
  const trip = (id: string, from: string, to: string, departure: string) => ({ id, from, to, departure, mode: "Walk" as const, minutes: 4, channels: [] });
  const lucia = person({ teamIds: ["home"], trips: [trip("back", "market", "home", "10:15"), trip("out", "home", "market", "09:30")] });
  const s: Society = { ...society([lucia]), teams: [{ ...teamFields("home", "Vega home"), groupType: "Household" }, { ...teamFields("market", "Market"), buildingUse: "shop" }] };
  const at = (time: string, place = "Vega home") => nextPlan(s, lucia, { time, place });
  assert.equal(at("09:00"), undefined, "without own choices the page stays as it was");
  setOwnChoice(s, true);
  assert.equal(at("09:00"), "Next: Market, 09:30");
  assert.equal(at("09:27", ""), "Next: Market, 09:30", "on the way, a little early");
  assert.equal(at("09:28", "Market"), "Next: home, 10:15");
  assert.equal(at("09:40"), undefined, "home again before the planned way back");
  assert.equal(at("20:00"), undefined);
});
