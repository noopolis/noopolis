import assert from "node:assert/strict";
import { test } from "vitest";
import { gridSociety } from "../catalog/index.ts";
import { applyWorldActivities } from "../world/world-activities.ts";
import { cityLayout } from "../../worlds/contract/index.ts";
import { isOpen, minuteOf, PLACE_NEEDS, placePurpose, type Person, type Society } from "@noopolis/model";

interface Visit { person: Person; arrival: number }

// Trips name places by id or display name; homes by their street address.
function visitsByPlace(project: Society) {
  const places = [...cityLayout(project).places.values()], byKey = new Map<string, (typeof places)[number]>();
  for (const place of places) for (const key of [place.id, place.name]) byKey.set(key, place);
  const visits = new Map<string, Visit[]>();
  for (const person of project.people) for (const trip of person.trips || []) {
    const place = byKey.get(trip.to);
    if (!place) continue;
    const list = visits.get(place.id) ?? [];
    list.push({ person, arrival: minuteOf(trip.departure) + trip.minutes });
    visits.set(place.id, list);
  }
  return { places, visits };
}

test("every grid place declares what it is for, its hours, and has people who use it", () => {
  const project = applyWorldActivities(gridSociety(20, { layout: "metropolis", venues: true }), { parkBreaks: true });
  const { places, visits } = visitsByPlace(project);
  assert.ok(places.some(place => place.use === "mall") && places.filter(place => place.use === "restaurant").length === 4);
  for (const place of places) {
    const { needs, hours } = placePurpose(place);
    assert.ok(needs.length && needs.every(need => PLACE_NEEDS.includes(need)), place.id + " serves a known need");
    assert.ok(minuteOf(hours[0]) < minuteOf(hours[1]), place.id + " opens before it closes");
    const users = new Set([...place.members.map(person => person.id), ...(visits.get(place.id) || []).map(v => v.person.id)]);
    assert.ok(users.size > 0, place.id + " has people who use it");
    // Members open up and close; everyone else arrives while the place is open.
    for (const { person, arrival } of visits.get(place.id) || [])
      if (!place.members.includes(person)) assert.ok(isOpen(place, arrival), person.id + " arrives at " + place.id + " while it is open");
  }
});

