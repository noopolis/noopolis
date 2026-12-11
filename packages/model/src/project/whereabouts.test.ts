import assert from "node:assert/strict";
import { test } from "vitest";
import { dropNode, teamFields } from "./model.ts";
import type { Person, Society, Team } from "./schema.ts";
import { dailyPlan, livesAt, setTrip, tripsOf, withDailyPlans, worksAt } from "./whereabouts.ts";
import { projectOutline } from "./project-outline.ts";
import { lookingForWork, settledNote, settledState, settleSince, settleWhereabouts, staffHomeOf } from "./whereabouts-defaults.ts";

const place = (id: string, name: string, extra: Partial<Team> = {}): Team => ({ ...teamFields(id, name, "jordaan", "gold"), ...extra });
const person = (id: string, teamIds: string[], extra: Partial<Person> = {}): Person =>
  ({ id, name: id[0]?.toUpperCase() + id.slice(1) + " Doe", role: "", story: "", goal: "", instructions: "", teamIds, tools: [], ...extra });
// A city district with homes, an office, a cafe and a school, and nobody with trips of their own.
const city = (): Society => ({
  id: "town", name: "Town", description: "", relations: [], people: [],
  teams: [
    { ...teamFields("jordaan", "Jordaan"), mapSymbol: "district" },
    place("moreno", "Moreno family", { groupType: "Household", mapSymbol: "house" }),
    place("kanaal", "Kanaal Labs", { groupType: "Organization", mapSymbol: "office" }),
    place("design", "Design squad", { parentId: "kanaal" }),
    place("bakery", "Reestraat Bakery & Cafe", { groupType: "Organization", buildingUse: "cafe" }),
    place("school", "Westerpark School", { mapSymbol: "school", buildingUse: "school" }),
  ],
});
const leg = (trips: ReturnType<typeof dailyPlan>, from: string, to: string) => trips.find((trip) => trip.from === from && trip.to === to);
const minute = (time: string | undefined): number => Number(time?.slice(0, 2)) * 60 + Number(time?.slice(3));

test("a household added to a city goes to work and school in the morning and comes home in the evening", () => {
  const s = city();
  const ana = person("ana", ["moreno"]), luis = person("luis", ["moreno"]), mia = person("mia", ["moreno"], { householdRole: "child" });
  s.people.push(ana, luis, mia);
  settleWhereabouts(s, s.people);
  for (const adult of [ana, luis]) {
    assert.equal(livesAt(s, adult)?.id, "moreno");
    const work = worksAt(s, adult);
    assert.ok(work && work.id !== "school" && work.id !== "moreno", adult.name + " works somewhere");
    const day = dailyPlan(s, adult);
    const out = leg(day, "moreno", work.id), back = leg(day, work.id, "moreno");
    assert.ok(out && back, adult.name + " commutes both ways");
    assert.ok(minute(out.departure) >= 6 * 60 && minute(out.departure) < 9 * 60, "leaves home in the morning");
    assert.ok(minute(back.departure) >= 15 * 60 && minute(back.departure) < 19 * 60, "comes home after work");
  }
  assert.equal(worksAt(s, mia)?.id, "school", "the child studies at the school");
  assert.ok(leg(dailyPlan(s, mia), "moreno", "school") && leg(dailyPlan(s, mia), "school", "moreno"));
});

test("a team member with no home gets one near the workplace and commutes to the team", () => {
  const s = city();
  const femke = person("femke", ["design"]);
  s.people.push(femke);
  const { homes } = settleWhereabouts(s, [femke]);
  assert.equal(homes.length, 1);
  assert.equal(homes[0]?.name, "Kanaal Labs homes", "one shared home for the company, not one per team");
  assert.equal(homes[0]?.parentId, "jordaan", "the home stands in the company's district");
  assert.equal(livesAt(s, femke)?.id, homes[0]?.id);
  assert.equal(femke.teamIds[0], "design", "the canvas keeps the person in its team");
  const day = dailyPlan(s, femke);
  assert.ok(leg(day, homes[0]!.id, "design") && leg(day, "design", homes[0]!.id));
  assert.ok(leg(day, "design", "bakery"), "lunch at the cafe near work");
});

test("a workplace's staff home folds under the workplace in the outline, apart from the homes people made", () => {
  const s = city();
  s.people.push(person("femke", ["design"]), person("ana", ["moreno"]));
  const [home] = settleWhereabouts(s, s.people).homes;
  assert.ok(home);
  assert.equal(staffHomeOf(s, home)?.id, "kanaal", "made for Kanaal Labs");
  assert.equal(staffHomeOf(s, s.teams.find((team) => team.id === "moreno")!), undefined, "a family's own home is not");
  const outline = projectOutline(s);
  const households = outline.find((section) => section.kind === "household")?.items.map((item) => item.id);
  assert.deepEqual(households, ["moreno"], "only homes people made list as households");
  const kanaal = outline.find((section) => section.kind === "organization")?.items.find((item) => item.id === "kanaal");
  assert.ok(kanaal?.children.some((child) => child.id === home.id), "the staff home sits under its workplace");
});

test("someone added on their own gets a home of their own and a job nearby", () => {
  const s = city();
  const solo = person("sam", []);
  s.people.push(solo);
  settleWhereabouts(s, [solo]);
  assert.equal(livesAt(s, solo)?.name, "Sam's home");
  assert.ok(worksAt(s, solo));
  assert.ok(dailyPlan(s, solo).length >= 2);
});

test("a chosen home and workplace win over memberships, work null means none, and own trips stand", () => {
  const s = city();
  const p = person("lena", ["moreno"], { home: "moreno", work: "bakery" });
  s.people.push(p);
  assert.equal(worksAt(s, p)?.id, "bakery");
  assert.equal(dailyPlan(s, p)[0]?.departure.slice(0, 2), "07", "a cafe shift starts early");
  p.work = null;
  assert.deepEqual(dailyPlan(s, p), [], "no job, no commute");
  settleWhereabouts(s, [p]);
  assert.equal(p.work, null, "an explicit none is kept");
  const own = [{ id: "x", from: "moreno", to: "school", departure: "10:00", minutes: 10, mode: "Walk", channels: [] }];
  p.trips = own;
  assert.equal(tripsOf(s, p), own);
  assert.equal(withDailyPlans(s), s, "nothing to derive leaves the design as it was");
});

test("removing a workplace clears it so the person's day follows what is left", () => {
  const s = city();
  const p = person("bram", ["moreno"], { work: "bakery" });
  s.people.push(p);
  p.trips = dailyPlan(s, p);
  dropNode(s, s.teams.find((team) => team.id === "bakery")!);
  assert.equal(p.work, undefined);
  assert.equal(p.trips, undefined);
});

test("a workplace or school that opens later takes nobody already here; it lists who could come, unless they chose none", () => {
  const s = city();
  s.teams = s.teams.filter((team) => team.id === "jordaan" || team.id === "moreno");
  const ana = person("ana", ["moreno"]), luis = person("luis", ["moreno"], { work: null }), mia = person("mia", ["moreno"], { householdRole: "child" });
  s.people.push(ana, luis, mia);
  settleWhereabouts(s, s.people);
  assert.equal(worksAt(s, ana), undefined, "nowhere to work yet");
  const before = settledState(s);
  const bakery = place("bakery", "Corner bakery", { groupType: "Organization" }), school = place("school", "Westerpark School", { mapSymbol: "school" });
  s.teams.push(bakery, school);
  assert.equal(settledNote(settleSince(s, before)), "", "opening says nothing and moves nobody");
  assert.equal(worksAt(s, ana), undefined);
  assert.equal(worksAt(s, mia), undefined);
  assert.deepEqual(lookingForWork(s, bakery).map((p) => p.id), ["ana"], "the bakery could take the adult who has no job");
  assert.deepEqual(lookingForWork(s, school).map((p) => p.id), ["mia"], "the school the child");
  assert.deepEqual(lookingForWork(s, s.teams.find((team) => team.id === "moreno")!), [], "a home is no job");
});

test("changing one leg of a derived day keeps the rest of the day", () => {
  const s = city();
  const ana = person("ana", ["moreno"], { work: "kanaal" });
  s.people.push(ana);
  const day = tripsOf(s, ana), first = day[0];
  assert.ok(first && day.length >= 3);
  setTrip(s, ana, { ...first, departure: "07:15" });
  assert.equal(ana.trips?.length, day.length, "every other leg stays");
  assert.equal(ana.trips?.[0]?.departure, "07:15");
  setTrip(s, ana, null, "lunch");
  assert.ok(!ana.trips?.some((trip) => trip.id === "lunch") && ana.trips?.some((trip) => trip.to === "moreno"), "removing lunch keeps the way home");
});

test("a person's own hours set its day; the place's hours stand in until then", () => {
  const s = city();
  const ana = person("ana", ["moreno"], { work: "kanaal" });
  s.people.push(ana);
  const leaves = (): number => minute(tripsOf(s, ana).find((trip) => trip.id === "to-work")?.departure);
  assert.ok(leaves() >= 8 * 60 + 30 && leaves() <= 8 * 60 + 45, "office hours start at 09:00");
  ana.hours = ["06:00", "14:00"];
  assert.ok(leaves() >= 5 * 60 + 30 && leaves() <= 5 * 60 + 45, "an early shift leaves before six");
  assert.ok(minute(tripsOf(s, ana).find((trip) => trip.id === "home")?.departure) >= 14 * 60);
});

test("an empty trip list stays put; only a person with no list gets the ordinary day", () => {
  const s = city();
  const ana = person("ana", ["moreno"], { work: "kanaal", trips: [] });
  s.people.push(ana);
  assert.deepEqual(tripsOf(s, ana), [], "no trips means no trips");
  assert.deepEqual(withDailyPlans(s).people.find((p) => p.id === "ana")?.trips, []);
  delete ana.trips;
  assert.ok(tripsOf(s, ana).length >= 2, "no list at all is the ordinary day");
  const [only] = tripsOf(s, ana);
  ana.trips = only ? [only] : [];
  setTrip(s, ana, null, only?.id);
  assert.equal(ana.trips, undefined, "removing the last trip goes back to the ordinary day");
});

test("what settling made is said in plain words, so nothing appears without the user being told", () => {
  const s = city();
  const ana = person("ana", ["moreno"]), mia = person("mia", ["moreno"], { householdRole: "child" }), femke = person("femke", ["design"]);
  s.people.push(ana, mia, femke);
  const settled = settleWhereabouts(s, s.people);
  const note = settledNote(settled);
  assert.match(note, /^Made Kanaal Labs homes so new people have a home\./);
  assert.match(note, new RegExp("Ana Doe now works at " + worksAt(s, ana)?.name + "\\."));
  assert.match(note, /Mia Doe now goes to school at Westerpark School\./);
  assert.equal(settledNote(settleWhereabouts(s, s.people)), "", "settling again makes nothing and says nothing");
  const kanaal = s.teams.find((team) => team.id === "kanaal");
  assert.ok(kanaal);
  kanaal.name = "Kanaal Co.";
  assert.doesNotMatch(settledNote({ people: 1, homes: [], jobs: [{ person: ana, place: kanaal }] }), /\.\.$/, "one full stop after a name that ends in one");
});

test("a teen goes to school like a child, on a school day of its own age, and takes no job", () => {
  const s = city();
  const stijn = person("stijn", ["moreno"], { householdRole: "teen" }), mia = person("mia", ["moreno"], { age: 8 });
  s.people.push(stijn, mia);
  settleWhereabouts(s, s.people);
  assert.equal(worksAt(s, stijn)?.id, "school", "the teen studies at the school");
  const teen = dailyPlan(s, stijn), child = dailyPlan(s, mia);
  assert.ok(!teen.some((trip) => trip.id === "lunch" || trip.id === "evening-out"), "no lunch or evening out alone");
  assert.ok(minute(leg(teen, "moreno", "school")?.departure) < minute(leg(child, "moreno", "school")?.departure) + 15);
  assert.ok(minute(leg(teen, "school", "moreno")?.departure) > minute(leg(child, "school", "moreno")?.departure) + 20, "a teen stays later");
});
