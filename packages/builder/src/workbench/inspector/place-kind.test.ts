import assert from "node:assert/strict";
import { test } from "vitest";
import { isSchool, suggestRole } from "@noopolis/model";
import { gridSociety } from "../../simulation/cities/index.ts";
import { fitRoles, rolePlace } from "../shared/index.ts";
import { startGroup } from "./group-draft.ts";
import { placeKindOf, setPlaceKind } from "./place-kind.ts";

const back = { selected: null, tab: "about" as const };

test("a new workplace's kind sets its interior, its untouched name and purpose, and its people's roles", () => {
  const s = gridSociety(6);
  const { team, draft } = startGroup(s, { parent: null, type: "Organization", back });
  assert.equal(placeKindOf(team), "office", "a workplace is an office until told otherwise");
  team.name = "Jordaan Primary";
  setPlaceKind(s, team, "school", { named: true, described: false });
  fitRoles(s, team, draft.people);
  assert.ok(isSchool(team) && team.mapSymbol === "school", "a school is drawn and furnished as one");
  assert.match(team.description ?? "", /^A school\./);
  assert.equal(s.people.find((p) => p.id === draft.people[0])?.role, "Head teacher", "whatever its name says");
  setPlaceKind(s, team, "bakery", { named: true, described: false });
  fitRoles(s, team, draft.people);
  assert.deepEqual([team.buildingUse, team.mapSymbol, placeKindOf(team)], ["bakery", undefined, "bakery"], "a bakery's interior is a bakery's");
  assert.equal(team.name, "Jordaan Primary", "a typed name stays");
  assert.equal(s.people.find((p) => p.id === draft.people[0])?.role, "Head baker");
  assert.equal(suggestRole("Organization", rolePlace(s, team)), "Head baker");
});

test("an untouched name follows the kind", () => {
  const s = gridSociety(6);
  const { team, draft } = startGroup(s, { parent: null, type: "Organization", back });
  setPlaceKind(s, team, "cafe", draft);
  assert.match(team.name, / Cafe$/);
});
