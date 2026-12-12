import assert from "node:assert/strict";
import { test } from "vitest";
import { filmStory, goldenMinute, whereAt, type FilmGroup, type FilmPerson } from "./city-film-story.ts";

const groups: FilmGroup[] = [
  { id: "centre", name: "Centrum", groupType: "District" },
  { id: "home-visser", name: "Visser household", groupType: "Household", parentId: "centre" },
  { id: "library", name: "Plantage Library", groupType: "Place", buildingUse: "library" },
  { id: "cafe", name: "Cafe Noord", groupType: "Place", buildingUse: "cafe" },
];
const trip = (departure: string, from: string, to: string, mode = "Walk", minutes = 10) => ({ departure, from, to, mode, minutes });
const family = (leave = "19:00"): FilmPerson[] => [
  { id: "ingrid", name: "Ingrid Visser", teamIds: ["home-visser"], trips: [trip(leave, "home-visser", "cafe"), trip("22:00", "cafe", "home-visser")] },
  { id: "joost", name: "Joost Visser", teamIds: ["home-visser"], trips: [trip("15:00", "home-visser", "cafe"), trip("23:00", "cafe", "home-visser")] },
  { id: "pim", name: "Pim Visser", child: true, teamIds: ["home-visser"], trips: [trip("08:00", "home-visser", "library"), trip("15:30", "library", "home-visser")] },
];

test("the story is someone leaving home for a place the family is already at, told with who waits and who stays", () => {
  const story = filmStory(family(), groups, { golden: 19 * 60 });
  assert.deepEqual(story && {
    family: story.family, district: story.home.district, leaver: story.leaver.first, depart: story.depart, meet: story.meet.name,
    waiting: story.waiting.map(w => w.first), staying: story.staying.map(s => s.first),
  }, { family: "Visser", district: "Centrum", leaver: "Ingrid", depart: 19 * 60, meet: "Cafe Noord", waiting: ["Joost"], staying: ["Pim"] });
});

test("no story when nobody of the family is there first, they leave together, or it is outside the evening", () => {
  const alone = family().map(p => p.id === "joost" ? { ...p, trips: [] } : p);
  assert.equal(filmStory(alone, groups, { golden: 19 * 60 }), undefined);
  const together = family().map(p => p.id === "joost" ? { ...p, trips: [trip("19:05", "home-visser", "cafe")] } : p);
  assert.equal(filmStory(together, groups, { golden: 19 * 60 }), undefined);
  // Joost setting out ten minutes ahead is still on the way when Ingrid leaves: live walks drift, so he may not be first.
  const ahead = family().map(p => p.id === "joost" ? { ...p, trips: [trip("18:50", "home-visser", "cafe", "Walk", 25)] } : p);
  assert.equal(filmStory(ahead, groups, { golden: 19 * 60 }), undefined);
  // Out of the evening the film tells, Ingrid's late morning trip makes no story; Joost's afternoon one does.
  assert.equal(filmStory(family("11:00"), groups, { golden: 19 * 60 })?.leaver.first, "Joost");
  assert.equal(filmStory(family("11:00"), groups, { golden: 19 * 60, from: 16 * 60 }), undefined);
});

test("with the clock's minute, the story is the one it reaches soonest, at any time of day", () => {
  const people = family().map(p => p.id === "joost" ? { ...p, trips: [trip("07:00", "home-visser", "library"), ...p.trips!] } : p);
  people.push({ id: "anna", name: "Anna Visser", teamIds: ["home-visser"], trips: [trip("09:00", "home-visser", "library")] });
  // At 08:30 Anna's morning trip to Joost at the library is half an hour off; Ingrid's evening one is ten hours off.
  assert.equal(filmStory(people, groups, { golden: 19 * 60, now: 8 * 60 + 30 })?.leaver.first, "Anna");
  assert.equal(filmStory(people, groups, { golden: 19 * 60, now: 17 * 60 })?.leaver.first, "Ingrid");
  // Without the clock, the evening near golden hour.
  assert.equal(filmStory(people, groups, { golden: 19 * 60 })?.leaver.first, "Ingrid");
});

test("a family with anyone in the story drawn as a robot tells no story", () => {
  const people = (id: string) => id !== "joost";
  assert.equal(filmStory(family(), groups, { golden: 19 * 60, person: people }), undefined);
  assert.equal(filmStory(family(), groups, { golden: 19 * 60, person: () => true })?.leaver.first, "Ingrid");
});

test("a person is on the way during a trip and at its end after it", () => {
  const [ingrid] = family();
  assert.equal(whereAt(ingrid!, 18 * 60, "home-visser"), "home-visser");
  assert.equal(whereAt(ingrid!, 19 * 60 + 5, "home-visser"), null);
  assert.equal(whereAt(ingrid!, 19 * 60 + 20, "home-visser"), "cafe");
});

test("golden hour is the first minute after noon with the sun under four degrees", () => {
  assert.equal(goldenMinute(minute => 60 - (minute - 12 * 60) / 6), 17 * 60 + 40);
  assert.equal(goldenMinute(() => 30), 19 * 60);
});
