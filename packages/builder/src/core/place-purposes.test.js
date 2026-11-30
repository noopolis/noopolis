import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis } from "../presets/index.js";
import { cityLayout } from "../worlds/contract/index.ts";
import { isOpen, minuteOf, PLACE_NEEDS, placePurpose } from "@noopolis/model";

// Trips name places by id or display name; homes by their street address.
function visitsByPlace(project) {
  const layout = cityLayout(project), byKey = new Map();
  for (const place of layout.places.values()) for (const key of [place.id, place.name]) byKey.set(key, place);
  const visits = new Map();
  for (const person of project.people) for (const trip of person.trips || []) {
    const place = byKey.get(trip.to);
    if (!place) continue;
    if (!visits.has(place.id)) visits.set(place.id, []);
    visits.get(place.id).push({ person, arrival: minuteOf(trip.departure) + trip.minutes });
  }
  return { places: [...layout.places.values()], visits };
}

test("every Canal Metropolis place declares what it is for, its hours, and has people who use it", () => {
  const project = canalMetropolis();
  const { places, visits } = visitsByPlace(project);
  assert.ok(places.some(place => place.use === "mall") && places.filter(place => place.use === "restaurant").length === 5);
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

