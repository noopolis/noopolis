import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { amsterdamGrid } from "../catalog/index.ts";
import { sessionInput } from "../live/index.ts";
import { projectFiles } from "../export/index.ts";
import { applyWorldActivities, readWorldActivities } from "./world-activities.ts";
import { at, loadEngine, must, tripsOf } from "./world-test-support.ts";

const { createSession } = await loadEngine();
const outings = (person: Person) => must(person.trips).filter(trip => ["lunch", "dinner", "to-mall"].includes(trip.id));

test("restaurant and mall plugs plan shared outings that end where they began, and switch off cleanly", () => {
  const project = amsterdamGrid(20, { layout: "metropolis", venues: true });
  assert.deepEqual(readWorldActivities(project), {
    supported: true, schoolEscorts: false, parkBreaks: false, homeLessons: false, restaurantMeals: true, mallVisits: true,
    cafeVisits: false, cinemaEvenings: false, gymWorkouts: false, clinicCheckups: false, groceryErrands: false, orgVisits: false,
  });
  const parties = new Map<string | undefined, number>();
  for (const person of project.people) for (const trip of outings(person)) {
    const trips = tripsOf(person), back = at(trips, trips.indexOf(trip) + 1);
    assert.equal(back.from, trip.to, person.id + " leaves the venue it went to");
    assert.equal(back.to, trip.from, person.id + " returns where the outing began");
    assert.equal(back.party, trip.party, person.id + " returns with the same party");
    parties.set(trip.party, (parties.get(trip.party) || 0) + 1);
  }
  const groups = [...parties].filter(([id]) => /-(lunch|dinner)$/.test(String(id)));
  assert.ok(groups.length >= 6 && groups.every(([, size]) => size >= 2), "meals are eaten in company");
  assert.ok([...parties.keys()].some(id => String(id).endsWith("-mall")));
  for (const person of project.people) assert.equal(at(tripsOf(person), -1).to, tripsOf(person)[0].from, person.id + " ends the day at home");
  const plain = applyWorldActivities(project, { restaurantMeals: false, mallVisits: false });
  assert.ok(plain.people.every(person => !outings(person).length), "turning the plugs off restores the plain routine");
});

test("in a full Amsterdam grid day the restaurants serve lunch and dinner groups and the mall fills in the afternoon", { timeout: 600000 }, () => {
  const input = sessionInput(projectFiles(amsterdamGrid(20, { layout: "metropolis", venues: true }))), run = createSession(input);
  const busy = new Map<string, Set<number>>();
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    const { frame, sample } = run.step();
    const hour = Math.floor(must(frame.daylight, "daylight").minute / 60);
    for (const [place, ids] of Object.entries(sample.occupancy))
      if (/-restaurant$|^magna-plaza$/.test(place) && ids.length >= 2) busy.set(place, (busy.get(place) || new Set<number>()).add(hour));
  }
  const restaurants = [...busy].filter(([place]) => place.endsWith("-restaurant"));
  assert.ok(restaurants.length >= 2 && restaurants.every(([, hours]) => hours.has(12) || hours.has(13) || [19, 20, 21].some(h => hours.has(h))), "groups dine out");
  assert.ok(restaurants.filter(([, hours]) => [19, 20, 21].some(h => hours.has(h))).length >= 2, "families dine out in the evening");
  const mall = busy.get("magna-plaza");
  assert.ok(mall && [...mall].every(hour => hour >= 13 && hour <= 17), "the mall fills in the afternoon");
});
