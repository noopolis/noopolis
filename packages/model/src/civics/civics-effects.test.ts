import { test } from "vitest";
import assert from "node:assert/strict";
import type { Person, Society, Trip } from "../project/schema.ts";
import { validateSociety } from "../project/validation.ts";
import {
  between, civicMoment, civicNow, civicView, effectWords, lawTick, lawWhen, mayBeAt, ruledTrips, touchedBy, weekdayOf, withRuledRoutines, type RuleEpoch,
} from "./civics-effects.ts";
import { ruleSentence } from "./civics-rules.ts";
import { defaultCivicRoles, lawChangeSchema, type CivicRule, type RuleEffect } from "./civics-schema.ts";
import { ward } from "./civics-test-support.ts";

const trip = (id: string, from: string, to: string, departure: string): Trip =>
  ({ id, from, to, departure, minutes: 10, mode: "Walk", channels: [] });

// A town: a household, a café and a market, with an owner who works late and a stallholder at the market.
function town(): Society {
  const s = ward();
  const hall = s.teams[0]!;
  const base = { ...hall };
  delete base.buildingUse;
  s.teams.push({ ...base, id: "home-bakker", name: "Bakker household", groupType: "Household" },
    { ...hall, id: "cafe", name: "Café 't Mandje", buildingUse: "cafe" }, { ...hall, id: "market", name: "Kalverstraat Market", buildingUse: "market" });
  const person = (id: string, name: string, trips: Trip[], civicRole?: string): Person => ({
    id, name, role: "", story: "", goal: "", instructions: "", teamIds: ["home-bakker", trips[0]?.to ?? "cafe"], tools: [], trips,
    ...(civicRole ? { civicRole } : {}),
  });
  s.people.push(person("marco", "Marco Bakker", [trip("out", "home-bakker", "cafe", "15:00"), trip("back", "cafe", "home-bakker", "23:30")]),
    person("lotte", "Lotte Bakker", [trip("out", "home-bakker", "market", "09:00"), trip("back", "market", "home-bakker", "17:00")], "legislator"));
  return s;
}
const rule = (id: string, effect: RuleEffect, attributes: string[] = []): CivicRule =>
  ({ id, title: id, attributes, ...effectWords(effect, "Kalverstraat Market"), orElse: "", effect, version: 1 });
const quiet = rule("quiet", { kind: "home", from: "22:00", to: "07:00" });
const sundays = rule("sundays", { kind: "closed", place: "market", days: ["sun"], from: "00:00", to: "00:00" });
const routine = (s: Society, id: string, rules: CivicRule[], day = 0, start = 0, before: RuleEpoch[] = []): string[] =>
  ruledTrips(s, s.people.find((p) => p.id === id)!, rules, day, start, before).map((t) => t.departure + " " + t.from + ">" + t.to);

test("clock windows run past midnight, match all day when both ends meet, and day 0 is a Monday", () => {
  assert.equal(between(23 * 60, "22:00", "07:00"), true);
  assert.equal(between(6 * 60 + 59, "22:00", "07:00"), true);
  assert.equal(between(7 * 60, "22:00", "07:00"), false);
  assert.equal(between(12 * 60, "08:00", "18:00"), true);
  assert.equal(between(3, "00:00", "00:00"), true);
  assert.deepEqual([0, 6, 13].map(weekdayOf), ["mon", "sun", "sun"]);
});

test("quiet hours send a late worker home when they begin, and the late walk home goes", () => {
  const s = town();
  assert.deepEqual(routine(s, "marco", []), ["15:00 home-bakker>cafe", "23:30 cafe>home-bakker"]);
  assert.deepEqual(routine(s, "marco", [quiet], 0), ["15:00 home-bakker>cafe", "22:00 cafe>home-bakker"]);
  // Starting at 02:30 with the session, someone out at night heads home at once and goes out again in the day.
  const night = town();
  night.people.find((p) => p.id === "marco")!.trips = [trip("out", "home-bakker", "cafe", "11:00"), trip("back", "cafe", "home-bakker", "02:30")];
  assert.deepEqual(routine(night, "marco", [quiet], 0, 150), ["02:30 cafe>home-bakker", "11:00 home-bakker>cafe", "22:00 cafe>home-bakker"]);
});

test("a rule's preview names whose day it changes, including people on the day their home and work give them", () => {
  const s = town();
  // Tobias keeps office hours at the hall and has no trips of his own: his day is derived when the world plays.
  s.people.push({ id: "tobias", name: "Tobias", role: "", story: "", goal: "", instructions: "", teamIds: ["home-bakker", "hall"], tools: [] });
  const early = rule("early", { kind: "home", from: "16:00", to: "07:00" });
  assert.deepEqual(touchedBy(s, early).map((p) => p.id), ["marco", "lotte", "tobias"]);
  assert.deepEqual(touchedBy(s, quiet).map((p) => p.id), ["marco"], "only the late worker is out after 22:00");
});

test("a rule edited while the run plays holds from that moment: the day before it keeps the old rulebook", () => {
  const s = town();
  const lunch = rule("lunch", { kind: "home", from: "12:00", to: "14:00" });
  // Edited at 12:30 on the first day of a run opening at 06:00: Lotte is at the market and heads home then, not at 12:00.
  const edited: RuleEpoch[] = [{ until: 12 * 60 + 30, rules: [] }];
  assert.deepEqual(routine(s, "lotte", [lunch], 0, 360, edited), ["09:00 home-bakker>market", "12:30 market>home-bakker"]);
  assert.deepEqual(routine(s, "lotte", [lunch], 0, 360), ["09:00 home-bakker>market", "12:00 market>home-bakker"], "held all day");
  // Edited at 08:00: the walk out at 09:00 already follows the new rule, which keeps the market shut all day.
  const closed = rule("closed", { kind: "closed", place: "market", days: [], from: "00:00", to: "00:00" });
  assert.deepEqual(routine(s, "lotte", [closed], 0, 360, [{ until: 480, rules: [] }]), []);
  // The old rulebook ruled the morning: quiet hours that the edit removed still sent Marco home in the night.
  const night = town();
  night.people.find((p) => p.id === "marco")!.trips = [trip("out", "home-bakker", "cafe", "11:00"), trip("back", "cafe", "home-bakker", "03:00")];
  assert.deepEqual(routine(night, "marco", [], 0, 150, [{ until: 600, rules: [quiet] }]), ["02:30 cafe>home-bakker", "11:00 home-bakker>cafe"]);
  // The next day the newer rulebook holds from the start.
  assert.deepEqual(routine(s, "lotte", [lunch], 1, 360, edited), ["09:00 home-bakker>market", "12:00 market>home-bakker"]);
});

test("a scheduled change is set by day and clock time and lands on the first tick at or after it", () => {
  assert.equal(lawWhen({ day: 1, time: "08:00" }), "Tuesday 08:00");
  assert.equal(lawWhen({ day: 13, time: "22:30" }), "Sunday 22:30, week 2");
  // A session opening at 06:15 with 30-second ticks.
  assert.equal(lawTick({ day: 0, time: "06:16" }, 375, 0.5), 2);
  assert.equal(lawTick({ day: 1, time: "06:15" }, 375, 0.5), 2880);
  assert.equal(lawTick({ day: 0, time: "05:00" }, 375, 0.5), 0, "before the session opens: at its first tick");
  // An item saved by tick before clock times reads its tick as minutes into the first day.
  assert.deepEqual(lawChangeSchema.parse({ kind: "repeal", id: "end", tick: 1530, by: "ada", ruleId: "quiet" }),
    { kind: "repeal", id: "end", day: 1, time: "01:30", by: "ada", ruleId: "quiet" });
});

test("a couple out together is sent home together, by their own way back", () => {
  const s = town();
  const party = (id: string, from: string, to: string, departure: string): Trip => ({ ...trip(id, from, to, departure), mode: "Bicycle", party: "bakker-evening" });
  for (const id of ["marco", "lotte"]) s.people.find((p) => p.id === id)!.trips = [trip("out", "home-bakker", "market", "09:00"), trip("back", "market", "home-bakker", "17:00"),
    party("evening-out", "home-bakker", "cafe", "20:00"), party("evening-home", "cafe", "home-bakker", "22:45")];
  const home = (id: string) => ruledTrips(s, s.people.find((p) => p.id === id)!, [quiet], 0).find((t) => t.id.startsWith("rule-home"));
  assert.deepEqual(home("marco"), { ...party("rule-home-1", "cafe", "home-bakker", "22:00") });
  assert.deepEqual(home("lotte"), home("marco"));
});

test("quiet hours for one role leave everyone else's routine alone", () => {
  const s = town();
  const councilOnly = rule("council-quiet", { kind: "home", from: "16:00", to: "07:00" }, ["legislator"]);
  assert.deepEqual(routine(s, "marco", [councilOnly], 0), ["15:00 home-bakker>cafe", "23:30 cafe>home-bakker"]);
  assert.deepEqual(routine(s, "lotte", [councilOnly], 0), ["09:00 home-bakker>market", "16:00 market>home-bakker"]);
});

test("a place closed on Sundays keeps its people away that day only", () => {
  const s = town();
  assert.deepEqual(routine(s, "lotte", [sundays], 6), [], "Sunday: no trip to the market and none back");
  assert.deepEqual(routine(s, "lotte", [sundays], 5), ["09:00 home-bakker>market", "17:00 market>home-bakker"], "Saturday: as usual");
  const afternoons = rule("afternoons", { kind: "closed", place: "market", days: [], from: "13:00", to: "08:00" });
  assert.deepEqual(routine(s, "lotte", [afternoons], 2), ["09:00 home-bakker>market", "13:00 market>home-bakker"]);
  const ruled = withRuledRoutines(s, [sundays], 6);
  assert.equal(ruled.people.find((p) => p.id === "marco"), s.people.find((p) => p.id === "marco"), "untouched people stay the same object");
});

test("what the rules ask now: who must be home and which places are shut; home is always allowed", () => {
  const s = town();
  const now = civicNow(s, [quiet, sundays], { day: 6, minute: 23 * 60 });
  assert.deepEqual(now.home.sort(), ["lotte", "marco"]);
  assert.deepEqual(now.closed, ["market"]);
  assert.equal(mayBeAt([quiet], { civicRole: "civilian" }, "home-bakker", "home-bakker", { day: 0, minute: 23 * 60 }), true);
  assert.equal(mayBeAt([quiet], {}, "home-bakker", "cafe", { day: 0, minute: 23 * 60 }), false);
  assert.equal(mayBeAt([sundays], {}, "home-bakker", "market", { day: 0, minute: 600 }), true);
});

test("a rule with an effect reads as a plain sentence, validates, and must name a place in the project", () => {
  const s = town();
  assert.equal(ruleSentence(quiet, defaultCivicRoles), "Everyone must be home from 22:00 to 07:00.");
  assert.equal(ruleSentence(sundays, defaultCivicRoles), "Everyone must stay out of Kalverstraat Market on Sundays, all day.");
  s.civics!.rulebook.rules.push(quiet, sundays);
  validateSociety(s);
  s.civics!.rulebook.rules.push({ ...sundays, id: "gone", effect: { ...sundays.effect!, place: "nowhere" } as RuleEffect });
  assert.throws(() => validateSociety(s), /closes nowhere, which is not a place/);
  s.civics!.rulebook.rules.pop();
  s.civics!.rulebook.rules.push({ ...quiet, id: "bad", effect: { kind: "home", from: "25:00", to: "07:00" } });
  assert.throws(() => validateSociety(s), /24-hour clock/);
});

test("a park that closes at 18:00 turns away a resident due at 18:05 and sends home one inside at 18:00", () => {
  const s = town();
  s.outdoorPlaces = [{ id: "plaza", name: "Plaza Almagro", kind: "park", district: s.id }];
  const resident = s.people.find((p) => p.id === "marco")!;
  resident.trips = [trip("in", "home-bakker", "plaza", "18:05"), trip("back", "plaza", "home-bakker", "22:25")];
  const evenings = rule("park-hours", { kind: "closed", place: "plaza", days: [], from: "18:00", to: "08:00" });
  assert.deepEqual(routine(s, "marco", [evenings], 0), [], "never enters after closing, so never walks back either");
  resident.trips = [trip("in", "home-bakker", "plaza", "16:00"), trip("back", "plaza", "home-bakker", "22:25")];
  assert.deepEqual(routine(s, "marco", [evenings], 0), ["16:00 home-bakker>plaza", "18:00 plaza>home-bakker"]);
  s.civics!.rulebook.rules.push(evenings);
  validateSociety(s);
});

test("a mind run's view of the rules: every rule as a sentence, who must be home and what is shut, by rule title", () => {
  const s = town();
  s.civics!.rulebook.rules.push(quiet, sundays);
  const sentence = (r: CivicRule): string => ruleSentence(r, defaultCivicRoles);
  const view = civicView(s, civicMoment(6 * 1440 + 23 * 60), sentence);
  assert.equal(view.home["marco"], "quiet");
  assert.equal(view.closed["market"], "sundays");
  assert.match(view.rules.join("\n"), /quiet \(v1\): Everyone must be home from 22:00 to 07:00\./);
  const morning = civicView(s, civicMoment(10 * 60), sentence);
  assert.deepEqual([morning.home, morning.closed], [{}, {}]);
});
