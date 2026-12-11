import { afterEach, test, vi } from "vitest";
import assert from "node:assert/strict";
import type { Society } from "@noopolis/model";
import { createCivicFeed } from "./civic-feed.ts";
import { createMeetingFeed } from "./meeting-feed.ts";

// A corner with a home, a café and a circle of two neighbours that meets at the café on Saturdays at 10:00.
function corner(): Society {
  const team = (id: string, name: string, extra: object) => ({ id, name, parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "", ...extra });
  const person = (id: string, name: string, teamIds: string[]) => ({ id, name, role: "", story: "", goal: "", instructions: "", teamIds, tools: [] });
  return {
    id: "corner", name: "Corner", description: "", relations: [],
    teams: [team("home", "Schneider family", { groupType: "Household" }), team("cafe", "Corner Café", { groupType: "Organization", buildingUse: "cafe" }),
      team("circle", "Neighbours' Circle", { groupType: "Circle", meets: { place: "cafe", days: ["sat"], time: "10:00", minutes: 90 } })],
    people: [person("lea", "Lea Schneider", ["home", "circle"]), person("jan", "Jan Wagner", ["home", "circle"])],
  };
}
const saturday = (hour: number, minute = 0) => 5 * 1440 + hour * 60 + minute;
const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

afterEach(() => { vi.unstubAllGlobals(); });

test("the Feed says when a weekly meeting begins, who arrives, and how many came", () => {
  const feed = createMeetingFeed(), project = corner();
  const home = [{ id: "lea", place: "home" }, { id: "jan", place: "home" }];
  assert.deepEqual(texts(feed(project, home, saturday(9, 59), 1, "09:59")), []);
  assert.deepEqual(texts(feed(project, home, saturday(10), 2, "10:00")), ["Neighbours' Circle meets at Corner Café until 11:30: Lea Schneider and Jan Wagner."]);
  assert.deepEqual(texts(feed(project, [{ id: "lea", place: "cafe/common" }, { id: "jan", place: "home" }], saturday(10, 5), 3, "10:05")),
    ["Lea Schneider arrives for Neighbours' Circle at Corner Café."]);
  assert.deepEqual(texts(feed(project, [{ id: "lea", place: "cafe" }], saturday(11, 30), 4, "11:30")), ["Neighbours' Circle ended at Corner Café: 1 of 2 came."]);
  assert.deepEqual(texts(feed(project, home, 4 * 1440 + 600, 5, "10:00")), [], "not on Friday");
});

test("people get a note over their heads as a meeting calls them and as quiet hours send them home", () => {
  const notes: string[] = [];
  vi.stubGlobal("window", { dispatchEvent: (event: CustomEvent<{ agent: string; text: string; note: boolean }>) => notes.push(event.detail.agent + ": " + event.detail.text + (event.detail.note ? " (note)" : "")) });
  const project = corner();
  createMeetingFeed()(project, [{ id: "lea", place: "home" }, { id: "jan", place: "cafe" }], saturday(10), 1, "10:00");
  assert.deepEqual(notes, ["lea: Off to Neighbours' Circle (note)", "jan: At Neighbours' Circle (note)"]);
  notes.length = 0;
  project.civics = { roles: [], rulebook: { name: "Code", rules: [{ id: "quiet", title: "Quiet hours", attributes: [], deontic: "must", aim: "be home",
    conditions: "from 16:00 to 07:00", orElse: "", version: 1, effect: { kind: "home", from: "16:00", to: "07:00" } }] }, agenda: [] };
  const civic = createCivicFeed();
  civic(project, [{ id: "jan", place: "cafe" }], 15 * 60 + 59, 1, "15:59");
  civic(project, [{ id: "jan", place: "cafe" }], 16 * 60, 2, "16:00");
  assert.deepEqual(notes, ["jan: Home for Quiet hours (note)"]);
});
