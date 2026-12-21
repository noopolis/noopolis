import assert from "node:assert/strict";
import { test } from "vitest";
import { bodyLookResolver, emptyWorkspace, validateSociety, type Person } from "@noopolis/model";
import {
  blankProject, libraryGroups, placeTemplate, portableItems, presets, type LibraryWorkspace,
} from "../../simulation/catalog/index.ts";
import { paletteSections } from "./palette-sections.ts";

const workspace = (): LibraryWorkspace => ({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
const cast = ["Crema-12", "Max Blackwood", "Dev Hayes", "Gus Ledger"];
const agentOf = (id: string): Person => {
  const definition = portableItems(workspace()).find((item) => item.id === id)?.definition;
  assert.ok(definition && "agent" in definition, id);
  return definition.agent;
};

test("agent presets list the newsroom and every official team's people once, characters with a body first", () => {
  const names = libraryGroups(workspace(), "official").agents!.map((item) => item.name);
  assert.deepEqual(names.slice(0, 4), cast);
  const teams = presets().filter((template) => !template.marketplaceSlug);
  for (const person of teams.flatMap((template) => template.people)) assert.ok(names.includes(person.name), person.name);
  assert.equal(new Set(names).size, names.length);
});

test("an agent preset is drawn and added with its own body", () => {
  const project = blankProject("Empty", "society");
  const section = paletteSections(workspace(), project, project.id).find(([name]) => name === "Agents")![1];
  const art = (name: string) => section.find((item) => item.name === name)!.art;
  assert.deepEqual(art("Gus Ledger"), { kind: "model", model: { kind: "look", look: "person", id: "official:gus-ledger" } });
  assert.deepEqual(art("Crema-12"), { kind: "model", model: { kind: "look", look: "counter-bot", id: "official:crema-12" } });
  assert.deepEqual(art("Lumen-7"), { kind: "model", model: { kind: "robot", id: "official:lumen-7" } });
  // Every preset joins an empty society on its own, as the Add panel adds it.
  for (const item of section) {
    const agent = agentOf(item.id);
    validateSociety({ ...project, people: [{ ...agent, teamIds: project.rootGroupId ? [project.rootGroupId] : [] }] });
  }
  assert.equal(bodyLookResolver({ ...project, people: [agentOf("official:gus-ledger")] })?.("gus-ledger"), "person");
});

test("adding the cafe keeps its cast's bodies and its own two people behind the counter", () => {
  const project = blankProject("Empty", "society");
  const root = placeTemplate(project, presets().find((template) => template.name === "Brewed Awakening"));
  assert.deepEqual(project.people.map((person) => person.bodyLook), ["counter-bot", "person", "person", "person"]);
  const counter = project.teams.find((team) => team.id === root)?.bundles?.find((bundle) => bundle.bundle === "counter-service");
  assert.deepEqual(counter?.params?.staff, project.people.slice(0, 2).map((person) => person.id));
});
