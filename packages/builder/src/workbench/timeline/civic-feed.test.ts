import { test } from "vitest";
import assert from "node:assert/strict";
import { defaultCivicRoles, effectWords, type CivicRule, type RuleEffect, type Society } from "@noopolis/model";
import { createCivicFeed } from "./civic-feed.ts";

// A street with a household, a café and a market, two neighbours and quiet hours from 22:00.
function street(rules: CivicRule[]): Society {
  const team = (id: string, name: string, extra: object) =>
    ({ id, name, parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "", ...extra });
  const person = (id: string, name: string) =>
    ({ id, name, role: "", story: "", goal: "", instructions: "", teamIds: ["home"], tools: [] });
  return {
    id: "street", name: "Street", description: "", relations: [],
    teams: [team("home", "Bakker household", { groupType: "Household" }), team("cafe", "Café 't Mandje", { groupType: "Organization", buildingUse: "cafe" }),
      team("market", "Kalverstraat Market", { groupType: "Organization", buildingUse: "market" })],
    people: [person("marco", "Marco Bakker"), person("lotte", "Lotte Bakker")],
    civics: { roles: structuredClone([...defaultCivicRoles]), rulebook: { name: "Code", rules }, agenda: [] },
  };
}
const rule = (id: string, title: string, effect: RuleEffect, version = 1): CivicRule =>
  ({ id, title, attributes: [], ...effectWords(effect, "Kalverstraat Market"), orElse: "", effect, version });
const quiet = (from: string, version = 1) => rule("quiet", "Quiet hours", { kind: "home", from, to: "07:00" }, version);
const at = (hour: number, minute = 0) => hour * 60 + minute;
const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

test("the Feed names who heads home when quiet hours begin, and says when they end", () => {
  const feed = createCivicFeed(), project = street([quiet("22:00")]);
  const agents = [{ id: "marco", place: "cafe/room" }, { id: "lotte", place: "home" }];
  assert.deepEqual(texts(feed(project, agents, at(21, 59), 1, "21:59")), []);
  assert.deepEqual(texts(feed(project, agents, at(22), 2, "22:00")), ["Quiet hours began: Marco Bakker heads home."]);
  assert.deepEqual(texts(feed(project, agents, at(23), 3, "23:00")), []);
  assert.deepEqual(texts(feed(project, agents, 1440 + at(7), 4, "07:00")), ["Quiet hours ended."]);
});

test("changing a rule in place while the city plays says the new version and starts it at once", () => {
  const feed = createCivicFeed(), agents = [{ id: "marco", place: "cafe" }, { id: "nomad", place: "cafe" }];
  const project = street([quiet("22:00")]);
  project.people.push({ id: "nomad", name: "Nomad", role: "", story: "", goal: "", instructions: "", teamIds: ["cafe"], tools: [] });
  feed(project, agents, at(20), 1, "20:00");
  // The editor saves into the same design object the session plays.
  Object.assign(project.civics?.rulebook.rules[0] ?? {}, quiet("20:00", 2));
  assert.deepEqual(texts(feed(project, agents, at(20, 1), 2, "20:01")), [
    "Rule changed: Quiet hours is now version 2. Everyone must be home from 20:00 to 07:00.",
    "Quiet hours began: Marco Bakker heads home.",
  ]);
  assert.deepEqual(texts(feed(street([]), agents, at(20, 2), 3, "20:02")), ["Rule removed: Quiet hours."]);
});

test("a place that closes names those inside, who leave, and says when it opens again", () => {
  const evenings = rule("evenings", "Market closes at 18:00", { kind: "closed", place: "market", days: [], from: "18:00", to: "08:00" });
  const feed = createCivicFeed(), project = street([evenings]);
  const agents = [{ id: "marco", place: "market" }, { id: "lotte", place: "market/stall" }];
  feed(project, agents, at(17, 59), 1, "17:59");
  assert.deepEqual(texts(feed(project, agents, at(18), 2, "18:00")), ["Kalverstraat Market closed (Market closes at 18:00): Marco Bakker and Lotte Bakker leave."]);
  assert.deepEqual(texts(feed(project, [], 1440 + at(8), 3, "08:00")), ["Kalverstraat Market opens again."]);
});
