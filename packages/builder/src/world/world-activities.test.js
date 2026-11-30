import assert from "node:assert/strict";
import { test } from "vitest";
import { blankProject } from "../presets/index.js";
import { engineModule, sessionInput } from "../simulation/live/index.ts";
import { validateSociety } from "@noopolis/model";
import { projectFiles } from "../simulation/export/index.ts";
import { applyWorldActivities, readWorldActivities } from "./world-activities.js";
import { planWorldDraft, sizeWorldDraft } from "./world-builder.js";
import { populationInfo } from "./world-population.js";

function build(facilities, houses = 3, agents = 9, activities = {}) {
  const blank = blankProject("Plug town", "society", "metropolis");
  return planWorldDraft(blank, sizeWorldDraft(blank, { houses, agents }, populationInfo(blank), facilities), {}, false, activities);
}
const children = p => p.people.filter(person => person.householdRole === "child");
const tripIds = p => p.people.flatMap(person => person.trips || []).map(trip => trip.id);

test("with a school, children commute to it and one adult per home can walk them there", () => {
  const town = build({ school: true }, 6, 18);
  assert.ok(children(town).length);
  const escorted = applyWorldActivities(town, { schoolEscorts: true });
  // Every child is walked or driven over unless the only adults cycle or teach there.
  for (const child of children(escorted)) {
    const adults = escorted.people.filter(p => p.householdRole === "adult" && p.teamIds[0] === child.teamIds[0]);
    assert.ok(child.trips[0].party || adults.every(a => a.trips[0].mode === "Bicycle" || a.trips[0].to === child.trips[0].to), child.name);
    assert.ok(child.trips[0].party || !["Car", "Horse", "Cart"].includes(child.trips[0].mode), child.name + " does not drive");
  }
  assert.ok(children(escorted).some(child => child.trips[0].party));
  const adult = escorted.people.find(p => p.trips?.[0].id === "school-run");
  assert.equal(adult.trips[0].party, children(escorted)[0].trips[0].party);
  assert.equal(adult.trips[1].from, adult.trips[0].to);
  assert.equal(readWorldActivities(escorted).schoolEscorts, true);
  assert.deepEqual(applyWorldActivities(escorted, { schoolEscorts: false }).people, town.people);
});

test("without a school the escort plug does nothing and children stay home", () => {
  const town = build({});
  assert.equal(children(town).length, 0);
  assert.deepEqual(applyWorldActivities(town, { schoolEscorts: true }).people, town.people);
  // An authored child with no school spends the day at home, or has morning lessons there.
  const kid = structuredClone(town);
  const adult = kid.people.find(p => p.trips?.[0].id === "out");
  const home = adult.teamIds[0];
  kid.people.push({ ...structuredClone(adult), id: "kid", name: "Kid", householdRole: "child", teamIds: [home],
    trips: [{ ...adult.trips[0], to: home + "/common" }, { ...adult.trips.at(-1), from: home + "/common" }] });
  const taught = applyWorldActivities(kid, { homeLessons: true });
  assert.equal(taught.people.find(p => p.id === adult.id).trips[0].departure, "12:30");
  assert.deepEqual(applyWorldActivities(taught, { homeLessons: false }).people, kid.people);
});

test("park breaks need a park and leave edited trips alone when switched off", () => {
  assert.ok(!tripIds(applyWorldActivities(build({}), { parkBreaks: true })).includes("park-break"));
  const town = build({ park: true });
  const lunch = applyWorldActivities(town, { parkBreaks: true });
  assert.ok(tripIds(lunch).includes("park-break"));
  const edited = structuredClone(lunch);
  const walker = edited.people.find(p => p.trips.some(t => t.id === "park-break"));
  walker.trips.find(t => t.id === "park-break").departure = "13:00";
  const off = applyWorldActivities(edited, { parkBreaks: false });
  assert.ok(off.people.find(p => p.id === walker.id).trips.some(t => t.departure === "13:00"));
  assert.equal(tripIds(off).filter(id => id === "park-break").length, 1);
});

test("a town with every plug runs a full day in the Simfile engine and everyone reaches each stop", async () => {
  const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const town = build({ school: true, park: true }, 6, 18, { schoolEscorts: true, parkBreaks: true });
  validateSociety(town);
  const run = createSession(sessionInput(projectFiles(town))), visited = new Map();
  for (let tick = 0; tick < 400; tick++) {
    const out = run.step();
    for (const [place, ids] of Object.entries(out.sample.occupancy)) for (const id of ids)
      visited.set(id, (visited.get(id) || new Set()).add(place));
    if (out.done) break;
  }
  for (const person of town.people) for (const trip of person.trips)
    assert.ok(visited.get(person.id)?.has(trip.to), person.name + " reaches " + trip.to);
  assert.ok(town.people.some(p => p.trips[0].party && p.trips[0].mode === "Car"));
  for (const child of children(town)) assert.ok(child.trips[0].party || child.trips.at(-1).mode === child.trips[0].mode, child.name);
});
