import assert from "node:assert/strict";
import { test } from "vitest";
import { chosenSkin, innerParts, validateSociety } from "@noopolis/model";
import { blankProject } from "./projects.ts";
import { organizationStart } from "./world-starts.ts";

test("an office start is the town with an office standing in its street, and a mind start puts a robot to work in it", () => {
  for (const start of ["building", "mind"] as const) {
    const s = blankProject("Start", "society", start);
    validateSociety(s);
    assert.equal(chosenSkin(s), undefined, "the town's own world, drawn street by street, not a cutaway or a head");
    const offices = s.teams.filter((team) => team.groupType === "Organization" && team.buildingUse === "office");
    assert.equal(offices.length, 1);
    const people = s.people;
    if (start === "building") assert.ok(people.length >= 3 && people.every((p) => p.work === offices[0]?.id), "its staff at work");
    else {
      assert.equal(people.length, 1);
      const [robot] = people;
      assert.ok(robot?.teamIds.includes(offices[0]?.id ?? "") && robot.work === offices[0]?.id, "it works in the office");
      assert.equal(robot?.senses?.body, "robot");
      assert.ok(robot && innerParts(robot).some((part) => part.name === "Shadow"), "its inner mind holds the Jungian parts");
    }
  }
});

test("a new organization stands in the town as its own office building, with its staff at work inside", () => {
  const s = blankProject("Studio", "organization", organizationStart);
  validateSociety(s);
  assert.equal(s.projectType, "organization");
  assert.equal(chosenSkin(s), "city", "drawn street by street, not as a bare cutaway floor");
  const root = s.teams.find((team) => team.id === s.rootGroupId);
  assert.equal(root?.buildingUse, "office");
  assert.equal(s.teams.length, 1, "the organization is the building, with no extra group around it");
  assert.ok(s.people.length >= 3 && s.people.every((p) => p.work === root?.id), "its staff at work");
  assert.equal(chosenSkin(blankProject("Bare", "organization")), undefined, "an organization made elsewhere stays bare");
});
