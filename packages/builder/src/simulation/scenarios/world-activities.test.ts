import assert from "node:assert/strict";
import { test } from "vitest";
import { blankProject } from "../catalog/index.ts";
import { sessionInput } from "../live/index.ts";
import { validateSociety, type Society } from "@noopolis/model";
import { projectFiles } from "../export/index.ts";
import { applyWorldActivities, readWorldActivities, type ActivityChoices } from "../world/world-activities.ts";
import { planWorldDraft, sizeWorldDraft } from "../world/world-builder.ts";
import { populationInfo } from "../world/world-population.ts";
import type { FacilityChoices } from "../world/world-types.ts";
import { at, find, loadEngine, must, tripsOf } from "../world/world-test-support.ts";

function build(facilities: FacilityChoices, houses = 3, agents = 9, activities: ActivityChoices = {}) {
  const blank = blankProject("Plug town", "society", "metropolis");
  return planWorldDraft(blank, sizeWorldDraft(blank, { houses, agents }, populationInfo(blank), facilities), {}, false, activities);
}
const children = (p: Society) => p.people.filter(person => person.householdRole === "child");
const tripIds = (p: Society) => p.people.flatMap(person => person.trips || []).map(trip => trip.id);

test("with a school, children commute to it and one adult per home can walk them there", () => {
  const town = build({ school: true }, 6, 18);
  assert.ok(children(town).length);
  const escorted = applyWorldActivities(town, { schoolEscorts: true });
  // Every child is walked or driven over unless the only adults cycle or teach there.
  for (const child of children(escorted)) {
    const adults = escorted.people.filter(p => p.householdRole === "adult" && p.teamIds[0] === child.teamIds[0]);
    const first = tripsOf(child)[0];
    assert.ok(first.party || adults.every(a => tripsOf(a)[0].mode === "Bicycle" || tripsOf(a)[0].to === first.to), child.name);
    assert.ok(first.party || !["Car", "Horse", "Cart"].includes(first.mode), child.name + " does not drive");
  }
  assert.ok(children(escorted).some(child => tripsOf(child)[0].party));
  const adult = find(escorted.people, p => p.trips?.[0]?.id === "school-run");
  assert.equal(tripsOf(adult)[0].party, tripsOf(at(children(escorted), 0))[0].party);
  assert.equal(at(tripsOf(adult), 1).from, tripsOf(adult)[0].to);
  assert.equal(readWorldActivities(escorted).schoolEscorts, true);
  assert.deepEqual(applyWorldActivities(escorted, { schoolEscorts: false }).people, town.people);
});

test("without a school the escort plug does nothing and children stay home", () => {
  const town = build({});
  assert.equal(children(town).length, 0);
  assert.deepEqual(applyWorldActivities(town, { schoolEscorts: true }).people, town.people);
  // An authored child with no school spends the day at home, or has morning lessons there.
  const kid = structuredClone(town);
  const adult = find(kid.people, p => p.trips?.[0]?.id === "out");
  const home = at(adult.teamIds, 0), trips = tripsOf(adult);
  kid.people.push({ ...structuredClone(adult), id: "kid", name: "Kid", householdRole: "child", teamIds: [home],
    trips: [{ ...trips[0], to: home + "/common" }, { ...at(trips, -1), from: home + "/common" }] });
  const taught = applyWorldActivities(kid, { homeLessons: true });
  assert.equal(tripsOf(find(taught.people, p => p.id === adult.id))[0].departure, "12:30");
  assert.deepEqual(applyWorldActivities(taught, { homeLessons: false }).people, kid.people);
});

test("park breaks need a park and leave edited trips alone when switched off", () => {
  assert.ok(!tripIds(applyWorldActivities(build({}), { parkBreaks: true })).includes("park-break"));
  const town = build({ park: true });
  const lunch = applyWorldActivities(town, { parkBreaks: true });
  assert.ok(tripIds(lunch).includes("park-break"));
  const edited = structuredClone(lunch);
  const walker = find(edited.people, p => must(p.trips).some(t => t.id === "park-break"));
  find(tripsOf(walker), t => t.id === "park-break").departure = "13:00";
  const off = applyWorldActivities(edited, { parkBreaks: false });
  assert.ok(must(find(off.people, p => p.id === walker.id).trips).some(t => t.departure === "13:00"));
  assert.equal(tripIds(off).filter(id => id === "park-break").length, 1);
});

test("a town with every plug runs a full day in the Simfile engine and everyone reaches each stop", async () => {
  const { createSession } = await loadEngine();
  const town = build({ school: true, park: true }, 6, 18, { schoolEscorts: true, parkBreaks: true });
  validateSociety(town);
  const input = sessionInput(projectFiles(town)), run = createSession(input), visited = new Map<string, Set<string>>();
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    const out = run.step();
    for (const [place, ids] of Object.entries(out.sample.occupancy)) for (const id of ids)
      visited.set(id, (visited.get(id) || new Set<string>()).add(place));
    if (out.done) break;
  }
  for (const person of town.people) for (const trip of must(person.trips))
    assert.ok(visited.get(person.id)?.has(trip.to), person.name + " reaches " + trip.to);
  assert.ok(town.people.some(p => tripsOf(p)[0].party && tripsOf(p)[0].mode === "Car"));
  for (const child of children(town)) assert.ok(tripsOf(child)[0].party || at(tripsOf(child), -1).mode === tripsOf(child)[0].mode, child.name);
});

test("cafe, cinema, gym, clinic and grocery routines send residents to each venue and restore when toggled off", () => {
  const town = build(
    { cafe: true, cinema: true, gym: true, clinic: true, grocery: true },
    6,
    18,
  );
  validateSociety(town);
  const lively = applyWorldActivities(town, {
    cafeVisits: true,
    cinemaEvenings: true,
    gymWorkouts: true,
    clinicCheckups: true,
    groceryErrands: true,
  });
  validateSociety(lively);
  const ids = tripIds(lively);
  assert.ok(ids.includes("cafe-visit"), "expected cafe-visit trips");
  assert.ok(ids.includes("cinema-outing"), "expected cinema-outing trips");
  assert.ok(ids.includes("morning-gym") || ids.includes("evening-gym"), "expected gym trips");
  assert.ok(ids.includes("clinic-checkup"), "expected clinic-checkup trips");
  assert.ok(ids.includes("grocery-run"), "expected grocery-run trips");

  const restored = applyWorldActivities(lively, {
    cafeVisits: false,
    cinemaEvenings: false,
    gymWorkouts: false,
    clinicCheckups: false,
    groceryErrands: false,
  });
  assert.deepEqual(restored.people, town.people);
});
