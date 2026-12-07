import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { room } from "./city-map-rooms.ts";
import { roomFor, spareProgram } from "./landmark-program.ts";
import type { StreetRoom } from "./street-scene.ts";

test("spare rooms take each floor's working rooms in turn, and the top floor's above it", () => {
  const spare = spareProgram([[["office", "Desk"], ["meeting", "Huddle"]], [["archive", "Library"]]]);
  assert.deepEqual([0, 1, 2].map((slot) => spare(0, slot).name), ["Desk", "Huddle", "Desk"]);
  assert.equal(spare(4, 3).name, "Library");
  assert.equal(spare(0, 1).type, "meeting");
});

const person = (id: string, role: string, teamIds: string[]): Person =>
  ({ id, name: id, role, story: "", goal: "", instructions: "", teamIds, tools: [] });
const office = (...people: Person[]): StreetRoom => ({ ...room("office", "Office 1"), people });

test("a team's room is named for the team most of its people belong to, else their roles, else by turn", () => {
  const rules = [[/news|edit|desk/i, "News Desk"], [/field|report/i, "Field Desk"]] as const;
  assert.equal(roomFor(office(person("a", "Editor", ["field-reporting"]), person("b", "Editor", ["field-reporting", "news-desk"])), rules, 0),
    "Field Desk");
  assert.equal(roomFor(office(person("a", "Editor-in-chief", ["paper"])), rules, 1), "News Desk");
  assert.equal(roomFor(office(person("a", "Photographer", ["paper"])), rules, 1), "Field Desk");
});
