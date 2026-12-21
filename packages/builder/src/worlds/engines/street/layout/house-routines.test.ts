import assert from "node:assert/strict";
import { test } from "vitest";
import { householdMeals, isHousehold } from "@noopolis/model";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { applyWorldActivities, neighborVisits, type Residents } from "../../../../simulation/world/index.ts";
import { streetContext } from "./street-paths-context.ts";
import { streetLocator, streetNavigation, floorInWorld, homeActivity, housePhase, houseRoutineSpot, isBedtime } from "../../../shared/layout/index.ts";
import { anchorsOnly, trafficInstances } from "../../../shared/three/index.ts";

test("housePhase maps local minutes to sleep, kitchen, living and day windows", () => {
  assert.equal(housePhase(undefined), "day");
  assert.equal(housePhase(0), "sleep");
  assert.equal(housePhase(6 * 60 + 29), "sleep");
  assert.equal(housePhase(6 * 60 + 30), "kitchen");
  assert.equal(housePhase(7 * 60 + 44), "kitchen");
  assert.equal(housePhase(7 * 60 + 45), "day");
  assert.equal(housePhase(12 * 60), "day");
  assert.equal(housePhase(18 * 60 + 29), "day");
  assert.equal(housePhase(18 * 60 + 30), "kitchen");
  assert.equal(housePhase(19 * 60 + 59), "kitchen");
  assert.equal(housePhase(20 * 60), "living");
  assert.equal(housePhase(22 * 60 + 29), "living");
  assert.equal(housePhase(22 * 60 + 30), "sleep");
  assert.equal(housePhase(23 * 60 + 59), "sleep");
  assert.equal(isBedtime(23 * 60), true);
  assert.equal(isBedtime(21 * 60), false);
});

test("a household's own meal times set when it is at the kitchen table", () => {
  const meals = { breakfast: { kind: "breakfast", start: 7 * 60, end: 7 * 60 + 35 }, dinner: { kind: "dinner", start: 18 * 60, end: 18 * 60 + 45 } } as const;
  assert.equal(housePhase(6 * 60 + 50, meals), "living", "up before breakfast");
  assert.equal(housePhase(7 * 60 + 10, meals), "kitchen");
  assert.equal(housePhase(7 * 60 + 40, meals), "day");
  assert.equal(housePhase(18 * 60 + 5, meals), "kitchen", "dinner when the family is home");
  assert.equal(housePhase(18 * 60 + 50, meals), "living");
});

test("residents sleep in assigned beds at night and gather in kitchen and living room by time of day", () => {
  const project = gridSociety(2);
  const context = streetContext(project)();
  assert.ok(context, "street context builds for Amsterdam grid");
  const { city } = context;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve), meals = householdMeals(project);

  for (const homeId of ["home-1", "home-2"]) {
    const own = meals.get(homeId);
    assert.ok(own, homeId + " keeps meals");
    // Past the first twelve minutes of each meal, when the cook has left the stove and sat down with the rest.
    const breakfast = own.breakfast.start + 15, dinner = own.dinner.start + 15;
    const site = city.places.get(homeId);
    assert.ok(site, "site exists: " + homeId);
    const floor = floorInWorld(site.building, site.floor, anchorsOnly);
    const plan = site.building.plan.floors[site.floor] ?? [];
    const kitchenIdx = plan.findIndex(r => r.type === "kitchen");
    const livingIdx = plan.findIndex(r => r.type === "living");
    assert.ok(kitchenIdx >= 0 && livingIdx >= 0, homeId + " has kitchen and living rooms");
    const kitchenBounds = floor.passages[kitchenIdx]!.bounds;
    const livingBounds = floor.passages[livingIdx]!.bounds;

    const kitchenPoints: [number, number][] = [];
    const livingPoints: [number, number][] = [];

    for (const member of site.members) {
      // Daytime: no routine override, but the first member works from home.
      const day = locate.houseSpot(homeId, member.id, 10 * 60);
      if (site.members.indexOf(member) === 0) assert.equal(day?.rest?.kind, "desk");
      else assert.equal(day, undefined);

      // Night (23:00 and 05:30): assigned bed with sleeping posture.
      const bed = locate.bed(homeId, member.id);
      assert.ok(bed, member.id + " has a bed");
      const nightSpot = locate.houseSpot(homeId, member.id, 23 * 60);
      assert.ok(nightSpot, member.id + " gets a night spot");
      assert.equal(nightSpot.posture, "sleeping");
      assert.equal(nightSpot.room, "bedroom");
      assert.deepEqual(nightSpot.at, bed.at);
      assert.deepEqual(locate.houseSpot(homeId, member.id, 5 * 60 + 30), nightSpot);

      // Breakfast and dinner: seated at the kitchen table.
      const morningSpot = locate.houseSpot(homeId, member.id, breakfast);
      const dinnerSpot = locate.houseSpot(homeId, member.id, dinner);
      assert.ok(morningSpot && dinnerSpot, member.id + " gets kitchen spots");
      assert.equal(morningSpot.room, "kitchen");
      if (site.members.indexOf(member) < 4) assert.equal(morningSpot.posture, "seated", member.id + " sits at the table");
      assert.deepEqual(dinnerSpot, morningSpot);
      assert.ok(morningSpot.at[0] >= kitchenBounds[0] && morningSpot.at[0] <= kitchenBounds[1], "x inside kitchen");
      assert.ok(morningSpot.at[2] >= kitchenBounds[2] && morningSpot.at[2] <= kitchenBounds[3], "z inside kitchen");
      kitchenPoints.push([morningSpot.at[0], morningSpot.at[2]]);

      // Evening (21:00): inside living room bounds.
      const eveningSpot = locate.houseSpot(homeId, member.id, 21 * 60);
      assert.ok(eveningSpot, member.id + " gets a living room spot");
      assert.equal(eveningSpot.room, "living");
      assert.ok(eveningSpot.at[0] >= livingBounds[0] && eveningSpot.at[0] <= livingBounds[1], "x inside living room");
      assert.ok(eveningSpot.at[2] >= livingBounds[2] && eveningSpot.at[2] <= livingBounds[3], "z inside living room");
      livingPoints.push([eveningSpot.at[0], eveningSpot.at[2]]);
    }

    // Household members occupy distinct spots in the kitchen and living room.
    for (let i = 0; i < kitchenPoints.length; i++) {
      for (let j = i + 1; j < kitchenPoints.length; j++) {
        const kd = Math.hypot(kitchenPoints[i]![0] - kitchenPoints[j]![0], kitchenPoints[i]![1] - kitchenPoints[j]![1]);
        const ld = Math.hypot(livingPoints[i]![0] - livingPoints[j]![0], livingPoints[i]![1] - livingPoints[j]![1]);
        assert.ok(kd > 0.2, "kitchen spots do not overlap");
        assert.ok(ld > 0.2, "living room spots do not overlap");
      }
    }
  }
});

test("trafficInstances preserves sleeping, seated and working postures for indoor poses", () => {
  const instances = trafficInstances([
    { id: "sleeper", mode: "walk", posture: "sleeping", at: [0, 0.7, 0], heading: -Math.PI / 2, scale: 1 },
    { id: "diner", mode: "walk", posture: "seated", at: [2, 0.3, 0], heading: Math.PI / 2, scale: 1 },
    { id: "cook", mode: "walk", posture: "working", at: [4, 0.14, 0], heading: -Math.PI / 2, scale: 1 },
  ]);
  assert.equal(instances.length, 3);
  assert.equal(instances[0]?.body?.posture, "sleeping");
  assert.equal(instances[1]?.body?.posture, "seated");
  assert.equal(instances[2]?.body?.posture, "working");
  assert.equal(instances[0]?.body?.idle, true);
  assert.equal(instances[1]?.body?.idle, true);
  assert.equal(instances[2]?.body?.idle, true);
});

test("neighborVisits schedules extended-family and neighbor visits that walk back home", () => {
  const project = gridSociety(20, { layout: "metropolis", venues: true });
  const visits = project.people.flatMap(person =>
    (person.trips || []).filter(trip => trip.id === "visit-neighbor").map(trip => ({ person, trip })),
  );
  assert.ok(visits.length >= 2, "Amsterdam metropolis schedules neighbor or extended-family visits");
  for (const { person, trip } of visits) {
    const trips = person.trips ?? [];
    const index = trips.indexOf(trip);
    const back = trips[index + 1];
    assert.ok(back && back.id === "home-from-visit", person.id + " walks home from the visit");
    assert.equal(back.from, trip.to);
    assert.equal(back.to, trip.from);
    assert.notEqual(trip.from, trip.to);
    assert.equal(back.party, trip.party);
  }
  const plain = applyWorldActivities(project, { restaurantMeals: false, mallVisits: false });
  assert.equal(
    plain.people.flatMap(p => p.trips || []).filter(t => t.id === "visit-neighbor").length,
    0,
    "disabling activities removes generated neighbor visits",
  );

  // Direct unit check on extended family tie in Amsterdam grid.
  const slice = structuredClone(gridSociety(4));
  const homesMap = new Map(slice.teams.filter(isHousehold).map((home): [string, Residents] => [home.id, { home, members: [] }]));
  for (const person of slice.people) homesMap.get(person.teamIds[0] ?? "")?.members.push(person);
  neighborVisits([...homesMap.values()], slice.relations);
  const sliceVisits = slice.people.flatMap(p => (p.trips || []).filter(t => t.id === "visit-neighbor"));
  assert.ok(sliceVisits.length >= 1, "neighborVisits honors extended-family ties in Amsterdam grid");
});

test("one member cooks at the stove before dinner and works at the kitchen table while home", () => {
  const project = gridSociety(2);
  const context = streetContext(project)();
  assert.ok(context, "street context builds for Amsterdam grid");
  const { city } = context;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve), meals = householdMeals(project);
  const site = city.places.get("home-1");
  const own = meals.get("home-1");
  assert.ok(site?.kind === "house" && own, "home-1 is a house with meals");
  const [cook, other] = site.members;
  assert.ok(cook && other, "home-1 has two members");

  const before = own.dinner.start - 20;
  assert.equal(locate.housePhase("home-1", before, cook.id), "cook");
  assert.notEqual(locate.housePhase("home-1", before, other.id), "cook", "only one member cooks");
  const stove = locate.houseSpot("home-1", cook.id, before);
  assert.ok(stove, "the cook gets a spot");
  assert.equal(stove.room, "kitchen");
  assert.equal(stove.posture, "working");
  assert.equal(stove.rest?.kind, "stove");

  assert.equal(homeActivity(site, cook.id, 10 * 60 + 30, own), "work");
  assert.equal(homeActivity(site, cook.id, 12 * 60 + 15, own), "kitchen", "lunch breaks the working day");
  assert.equal(homeActivity(site, cook.id, 20 * 60 + 30, own), "living", "work ends in the evening");
  const desk = houseRoutineSpot(site, cook.id, 10 * 60 + 30, (building, floor) => floorInWorld(building, floor, anchorsOnly), locate.bed, own);
  assert.ok(desk, "the worker gets a spot");
  assert.equal(desk.posture, "seated");
  assert.equal(desk.rest?.kind, "desk");
});
