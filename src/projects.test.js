import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import {
  blankProject,
  kindOfProject,
  projectFromTemplate,
  projectRoot,
  projectTemplates,
  societyPresets,
} from "./projects.js";
import { captureTemplate, placeTemplate } from "./templates.js";
import { projectFiles } from "./spawnfile.js";
import { demo, validateSociety } from "./model.js";
import { presets } from "./presets.js";
import { bulletinDesign } from "./bulletin-example.js";

const newsroom = presets.find((p) => p.id === "preset-local-newsroom");

test("a standalone newsroom exports its own leadership and nested groups at the project root", () => {
  const project = projectFromTemplate(newsroom, "Morning Wire");
  const root = projectRoot(project);
  assert.equal(captureTemplate(project, project).root, root.id);
  root.prompt = "# Desk instructions\n";
  const files = projectFiles(project);
  const manifest = parse(files.Spawnfile);
  assert.equal(manifest.name, root.id);
  assert.equal(manifest.lead, root.leadId);
  assert.equal(manifest.mode, "hierarchical");
  assert.deepEqual(manifest.members.map((m) => m.ref).sort(), ["./teams/field-reporting", "./teams/news-desk"]);
  assert.equal(files["TEAM.md"], root.prompt);
  assert.equal(files.Simfile, undefined);
  assert.equal(files.Moltnet, undefined);
  assert.equal(files["teams/" + root.id + "/Spawnfile"], undefined);
  assert.ok(parse(files["teams/news-desk/Spawnfile"]).members.every((m) => m.ref.startsWith("../../agents/")));
  assert.equal(newsroom.name, "Local newsroom");
});

test("saved teams place fresh copies inside another project's actual root", () => {
  const desk = projectFromTemplate(
    presets.find((p) => p.id === "preset-news-desk"),
    "Wire desk",
  );
  const org = blankProject("Press", "organization");
  const library = { societies: [org, desk], favourites: [] };
  const preset = projectTemplates(library, org.id).find((p) => p.id === "project:" + desk.id);
  assert.equal(preset.name, desk.name);
  const first = placeTemplate(org, preset),
    second = placeTemplate(org, preset);
  assert.notEqual(first, second);
  assert.ok(org.teams.filter((t) => t.id !== org.rootGroupId).every((t) => t.parentId === org.rootGroupId));
  assert.equal(new Set(org.people.map((p) => p.id)).size, desk.people.length * 2);
  org.people[0].name = "Changed";
  assert.notEqual(desk.people[0].name, "Changed");
  assert.equal(
    projectTemplates(library, desk.id).some((p) => p.id === "project:" + desk.id),
    false,
  );
  validateSociety(org);
  const detached = structuredClone(org);
  detached.teams[1].parentId = null;
  assert.throws(() => validateSociety(detached));
});

test("society starts keep world and media settings while group placement remaps local room members", () => {
  const preset = societyPresets.find((p) => p.id === "society-evening-edition");
  const first = projectFromTemplate(preset),
    second = projectFromTemplate(preset);
  assert.notEqual(first.id, second.id);
  assert.deepEqual(first.follows, second.follows);
  assert.equal(parse(projectFiles(first).Simfile).name, first.id);
  first.people[0].instructions = "Edited";
  assert.notEqual(first.people[0].instructions, second.people[0].instructions);
  const original = bulletinDesign();
  const group = captureTemplate(
    original,
    original.teams.find((t) => t.id === "local-newsroom"),
  );
  const destination = blankProject("Elsewhere");
  placeTemplate(destination, group);
  const desk = destination.teams.find((t) => t.name === "News desk"),
    producer = destination.people.find((p) => p.name === "Spool-8");
  const network = desk.networks[0];
  assert.deepEqual(network.rooms[0].members, [producer.id]);
  assert.deepEqual(network.server.auth.tokens[0].agents, [producer.id]);
  assert.equal(original.teams.find((t) => t.id === "news-desk").networks[0].rooms[0].members[0], "kit");
  assert.equal(kindOfProject(demo()), "society");
  assert.ok(projectFiles(demo()).Simfile);
});
