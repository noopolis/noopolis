import assert from "node:assert/strict";
import { test } from "vitest";
import { clockTime, emptySociety, startingCivics, teamFields, type CivicRule, type Society } from "@noopolis/model";
import { liveSessionFiles } from "./live-design.ts";
import { afterCivicEdit, civicDay, civicEpochs, onCivicDay } from "./live-civic.ts";

// A café owner who walks home at 23:30, in a town whose rulebook may hold quiet hours.
function town(rules: CivicRule[]): Society {
  const s = emptySociety("Canal town");
  s.projectType = "society";
  s.teams.push({ ...teamFields("home", "Home"), groupType: "Household" }, { ...teamFields("cafe", "Cafe"), groupType: "Organization" });
  s.people.push({ id: "marco", name: "Marco", role: "Owner", story: "", goal: "", instructions: "", teamIds: ["home", "cafe"], tools: [], trips: [
    { id: "out", from: "home", to: "cafe", departure: "15:00", minutes: 10, mode: "walk", channels: [] },
    { id: "back", from: "cafe", to: "home", departure: "23:30", minutes: 10, mode: "walk", channels: [] },
  ] });
  s.civics = { ...startingCivics(s), rulebook: { name: "Code", rules } };
  return s;
}
const quiet: CivicRule = { id: "quiet", title: "Quiet hours", attributes: [], deontic: "must", aim: "be home", conditions: "from 22:00 to 07:00",
  orElse: "", version: 1, effect: { kind: "home", from: "22:00", to: "07:00" } };
// The clock time each of the routine's walks sets off at, read back from the session's start minute and tick length.
function departures(s: Society): string[] {
  const files = liveSessionFiles(s, {});
  const { startMinute } = JSON.parse(files["live-session.json"] ?? "{}") as { startMinute: number };
  const { decisions } = JSON.parse(files["browser-agents.json"] ?? "{}") as { decisions: { tick: number }[] };
  return decisions.map(({ tick }) => clockTime(startMinute + (tick * 5) / 60));
}

test("the session walks a routine as the rulebook allows: quiet hours send the owner home at 22:00", () => {
  assert.deepEqual(departures(town([])), ["15:00", "23:30"]);
  assert.deepEqual(departures(town([quiet])), ["15:00", "22:00"]);
});

test("the page names the day only while a rule depends on the weekday", () => {
  const plain = town([quiet]);
  assert.equal(onCivicDay(plain, 6), plain);
  const sundays: CivicRule = { ...quiet, id: "sundays", effect: { kind: "closed", place: "cafe", days: ["sun"], from: "00:00", to: "00:00" } };
  const weekly = town([sundays]);
  assert.equal(civicDay(onCivicDay(weekly, 6)), 6);
  assert.deepEqual(departures(onCivicDay(weekly, 5)), ["15:00", "23:30"], "Saturday as usual");
  assert.deepEqual(departures(onCivicDay(weekly, 6)), [], "Sunday: the café is shut, so the owner stays home");
});

test("a group that meets on Saturdays sends its members there on Saturdays only, as the page names the day", () => {
  const s = town([]);
  s.teams.push({ ...teamFields("circle", "Neighbours' Circle"), groupType: "Circle", meets: { place: "cafe", days: ["sat"], time: "10:00", minutes: 90 } });
  s.people.push({ id: "lea", name: "Lea", role: "", story: "", goal: "", instructions: "", teamIds: ["home", "circle"], tools: [] });
  s.people[0]!.teamIds.push("circle");
  s.liveSession = { startMinute: 7 * 60 };
  assert.equal(civicDay(onCivicDay(s, 5)), 5);
  assert.deepEqual(departures(onCivicDay(s, 4)).sort(), ["15:00", "23:30"], "Friday as usual: Lea stays home");
  assert.deepEqual(departures(onCivicDay(s, 5)).sort(), ["09:45", "09:45", "11:30", "11:30", "15:00", "23:30"], "both walk to the café and back");
});

test("a rule edited while the session plays holds from the edit: the session compiled next replays the day as it went", () => {
  // Quiet hours added at 22:30 on the first day: the owner leaves the café then, not at 22:00 as if they always held.
  const edited = afterCivicEdit(town([quiet]), [], 22 * 60 + 30);
  assert.deepEqual(departures(edited), ["15:00", "22:30"]);
  // Removed at 22:30 again: the first rulebook held until then, so the owner had gone home at 22:00 all the same.
  assert.deepEqual(departures(afterCivicEdit(town([]), [quiet], 22 * 60 + 30)), ["15:00", "22:00"]);
  // The edit splits only its own day: the next day forgets it and plays the new rulebook from the start.
  assert.equal(civicDay(onCivicDay(edited, 0)), 0);
  const next = onCivicDay(edited, 1, 1440);
  assert.deepEqual(civicEpochs(next), []);
  assert.deepEqual(departures(next), ["15:00", "22:00"]);
  assert.equal(onCivicDay(next, 1, 1440), next, "nothing left to forget");
});
