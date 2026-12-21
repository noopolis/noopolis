import { test } from "vitest";
import assert from "node:assert/strict";
import { promptPreview } from "../export/spawnfile.ts";
import { groupMeetingSchema } from "./group-meeting-schema.ts";
import { meetingInWords, meetingLegs, meetingPlaces, meetingsNow, meetingTrips, meetingWhen, meetsOnRunDay, meetsWeekly, withMeetings } from "./group-meetings.ts";
import type { Person, Society, Team } from "./schema.ts";

const team = (id: string, name: string, groupType: string, extra: Partial<Team> = {}): Team =>
  ({ id, name, parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "", groupType, ...extra });
const person = (id: string, name: string, teamIds: string[]): Person =>
  ({ id, name, role: "", story: "", goal: "", instructions: "", teamIds, tools: [] });

// A Berlin corner: two homes, an office and a café, and a circle of neighbours that meets at the café on Saturdays.
function corner(): Society {
  return {
    id: "corner", name: "Corner", description: "", relations: [],
    teams: [team("home-a", "Wagner family", "Household"), team("home-b", "Schneider family", "Household"),
      team("office", "Corner Office", "Organization", { buildingUse: "office" }), team("cafe", "Corner Café", "Organization", { buildingUse: "cafe" }),
      team("circle", "Neighbours' Circle", "Circle", { meets: { place: "cafe", days: ["sat"], time: "10:00", minutes: 90 } })],
    people: [person("lea", "Lea", ["home-b", "circle"]), person("jan", "Jan", ["home-a", "office", "circle"]), person("ida", "Ida", ["home-a", "office"])],
  };
}
const day = (s: Society, id: string, runDay: number, start = 0): string[] =>
  meetingTrips(s, s.people.find((p) => p.id === id)!, runDay, start).map((trip) => trip.departure + " " + trip.from + ">" + trip.to);

test("a member with no day of their own goes to the Saturday meeting and comes home after it", () => {
  const s = corner();
  assert.deepEqual(day(s, "lea", 5), ["09:45 home-b>cafe", "11:30 cafe>home-b"]);
  assert.deepEqual(day(s, "lea", 4), [], "Friday stays as it was");
});

test("a member who works that day leaves work for the meeting and goes back to where the day has them", () => {
  const s = corner();
  const usual = day(s, "jan", 4);
  assert.equal(usual[0]?.endsWith("home-a>office"), true);
  const saturday = day(s, "jan", 5);
  assert.deepEqual(saturday.filter((leg) => leg.includes("cafe")).slice(0, 2), ["09:45 office>cafe", "11:30 cafe>office"]);
  assert.equal(saturday.at(-1)?.endsWith(">home-a"), true, "still home at night");
});

test("the run's day starts at its opening minute, so a meeting before it falls on the next calendar day", () => {
  const meets = { place: "cafe", days: ["sat" as const], time: "06:00", minutes: 60 };
  assert.equal(meetsOnRunDay(meets, 5, 0), true);
  assert.equal(meetsOnRunDay(meets, 4, 7 * 60), true, "Friday's run day reaches Saturday 06:00");
  assert.equal(meetsOnRunDay(meets, 5, 7 * 60), false);
});

test("only members meet, people the minds steer find their own way, and non-members keep their day", () => {
  const s = corner();
  s.liveSession = { agents: ["jan"] };
  const saturday = withMeetings(s, 5);
  const trips = (id: string) => saturday.people.find((p) => p.id === id)?.trips;
  assert.equal(trips("lea")?.[0]?.to, "cafe");
  assert.equal(trips("jan"), undefined);
  assert.equal(trips("ida"), undefined);
  assert.equal(withMeetings(s, 4), s, "no meeting on Friday changes nothing");
  assert.equal(meetsWeekly(s), true);
});

test("who is meeting now, and the meeting in plain words", () => {
  const s = corner();
  const now = meetingsNow(s, { day: 5, minute: 10 * 60 + 30 });
  assert.deepEqual(now.map((m) => [m.team.id, m.members.map((p) => p.id), m.until]), [["circle", ["lea", "jan"], "11:30"]]);
  assert.deepEqual(meetingsNow(s, { day: 5, minute: 12 * 60 }), []);
  assert.deepEqual(meetingsNow(s, { day: 12, minute: 10 * 60 }).length, 1, "every week");
  const name = (d: string) => ({ sat: "Saturday", mon: "Monday", thu: "Thursday" })[d] ?? d;
  assert.equal(meetingWhen({ place: "cafe", days: ["sat"], time: "10:00", minutes: 90 }, name), "every Saturday at 10:00 for 1 h 30 min");
  assert.equal(meetingWhen({ place: "cafe", days: ["thu", "mon"], time: "18:00", minutes: 45 }, name), "Mondays and Thursdays at 18:00 for 45 min");
  assert.equal(groupMeetingSchema.safeParse({ place: "cafe", days: [], time: "10:00", minutes: 60 }).success, false);
});

test("members read the meeting in their group's instructions", () => {
  const s = corner();
  s.people.push(person("felix", "Felix", ["cafe"]), person("ida2", "Ida B", ["home-b"]));
  assert.match(promptPreview(s, "circle"), /## Meetings\n\nMembers meet at Corner Café every Saturday at 10:00 for 1 h 30 min\./u);
});

test("a meeting the group's own words describe is offered, with places a group can meet at", () => {
  const s = corner();
  const places = meetingPlaces(s, s.teams.find((t) => t.id === "circle")!);
  assert.deepEqual(places.map(([id]) => id), ["home-a", "home-b", "office", "cafe"]);
  assert.deepEqual(meetingInWords("Meet at Corner Café every Saturday at 10:00.", places), { place: "cafe", days: ["sat"], time: "10:00", minutes: 60 });
  assert.deepEqual(meetingInWords("Mondays and thursdays, 7pm at the corner office", places), { place: "office", days: ["mon", "thu"], time: "19:00", minutes: 60 });
  assert.equal(meetingInWords("They argue about the bins.", places), undefined);
});

test("a calendar gets each meeting's walks with the weekdays they happen on", () => {
  const s = corner();
  const legs = meetingLegs(s, s.people.find((p) => p.id === "lea")!);
  assert.deepEqual(legs.map((t) => [t.id, t.departure, t.from, t.to, t["days"]]),
    [["meeting-circle", "09:45", "home-b", "cafe", ["sat"]], ["return-from-meeting-circle", "11:30", "cafe", "home-b", ["sat"]]]);
});
