import { test } from "vitest";
import assert from "node:assert/strict";
import { emptySociety, type Society } from "@noopolis/model";
import { canalStudio } from "./home-fixtures-test-support.ts";
import { sessionLine, startLine, startSummary } from "./setup-start.ts";

const withRoles = (roles: string[]): Society => {
  const team = canalStudio();
  return { ...team, people: roles.map((role, i) => ({ ...team.people[0]!, id: "p" + i, role })) };
};

test("a setup counts residents, the role a whole team shares, or an organization's teams", () => {
  assert.equal(startSummary("society", { ...emptySociety("Residents"), people: canalStudio().people }), "6 residents");
  assert.equal(startSummary("team", withRoles(Array(6).fill("Product designer"))), "6 designers");
  assert.equal(startSummary("team", withRoles(["Product designer", "User researcher"])), "2 people");
  assert.equal(startSummary("team", withRoles(["Barista"])), "1 person");
  const studio = canalStudio();
  const org = { ...studio, teams: [...studio.teams, { ...studio.teams[0]!, id: "a", parentId: studio.rootGroupId ?? null }] };
  assert.equal(startSummary("organization", org), "1 team");
});

test("the world and session rows read the compiled clock, and say no time before it is known", () => {
  assert.equal(startLine("Amsterdam", { stepSeconds: 15, startMinute: 539.9 }), "Amsterdam · Day 1 · 08:59");
  assert.equal(startLine("Amsterdam", null), "Amsterdam · Day 1");
  assert.equal(sessionLine({ stepSeconds: 15, startMinute: 420 }), "15 s steps · Local simulation");
  assert.equal(sessionLine(null), "Steps · Local simulation");
});
