// A stationary body (a counter machine, a kiosk robot, a receptionist's desk) is fixed at its post: it gets no home,
// no derived day and plays none of its own trips, and the world starts it at its post.
import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields } from "./model.ts";
import type { Person, Society } from "./schema.ts";
import { dailyPlan, isStationary, postOf, tripsOf, withDailyPlans } from "./whereabouts.ts";
import { settleWhereabouts } from "./whereabouts-defaults.ts";

const person = (id: string, teamIds: string[], extra: Partial<Person> = {}): Person =>
  ({ id, name: id, role: "", story: "", goal: "", instructions: "", teamIds, tools: [], ...extra });
const town = (): Society => ({
  id: "town", name: "Town", description: "", relations: [], people: [],
  teams: [
    { ...teamFields("home", "Desk family", null, "gold"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("cafe", "Corner Cafe", null, "gold"), groupType: "Organization", buildingUse: "cafe" },
    { ...teamFields("office", "Front office", null, "gold"), groupType: "Organization", mapSymbol: "office" },
  ],
});
const trip = { id: "out", from: "cafe", to: "office", departure: "10:00", minutes: 5, mode: "Walk", channels: [] };

test("a stationary body keeps no day: no derived trips, no own trips played, and no home is made for it", () => {
  const s = town();
  const rig = person("rig", ["cafe"], { stationary: true, trips: [trip] });
  const clerk = person("clerk", ["home", "office"], { stationary: true });
  const walker = person("walker", ["home", "office"]);
  s.people.push(rig, clerk, walker);
  settleWhereabouts(s, s.people);
  assert.deepEqual(rig.teamIds, ["cafe"], "no home was made for the counter machine");
  assert.ok(isStationary(rig) && !isStationary(walker));
  assert.deepEqual(tripsOf(s, rig), [], "its own trips are never played");
  assert.deepEqual(dailyPlan(s, clerk), [], "a stationary clerk does not commute");
  assert.ok(dailyPlan(s, walker).length, "the walker still commutes");
  assert.equal(postOf(s, clerk)?.id, "office");
  const compiled = withDailyPlans(s);
  const at = (id: string) => compiled.people.find((p) => p.id === id);
  assert.deepEqual(at("rig")?.trips, [], "the compiled design holds the rig still");
  assert.deepEqual(at("clerk")?.trips, []);
  assert.equal(at("clerk")?.teamIds[0], "office", "the world starts the clerk at the desk, not at home");
});
