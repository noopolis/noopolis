import { test } from "vitest";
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
import { projectFiles } from "../export/index.js";
import { demo, validateSociety } from "@noopolis/model";
import { buildScene } from "../core/index.js";
import { presets } from "./presets.js";
import { bulletinDesign } from "./bulletin-example.js";

const newsroom = presets.find((p) => p.id === "preset-local-newsroom");

test("Clank & Slop opens as an editable newsroom and exports its lead, people and editorial rooms", () => {
  const template = presets.find((p) => p.id === "preset-clank-and-slop");
  const project = projectFromTemplate(template);
  const files = projectFiles(project);
  const root = parse(files.Spawnfile);
  const people = [
    "brass",
    "caslon",
    "cogsworth",
    "foreman",
    "graves",
    "klaxon",
    "ledger",
    "pressman",
    "spike",
    "sprockett",
    "tinkerton",
    "vesta",
  ];
  assert.equal(project.projectType, "organization");
  assert.equal(root.name, "clank-and-slop");
  assert.equal(root.lead, "brass");
  assert.equal(root.mode, "hierarchical");
  assert.deepEqual(root.members.map((m) => m.id).sort(), people);
  const rooms = root.networks[0].rooms;
  assert.deepEqual(rooms.map((r) => r.id).sort(), [
    "assignment",
    "conference",
    "filing",
    "release",
    "research",
    "sensor",
  ]);
  assert.ok(rooms.every((r) => r.visibility === "private" && r.members.every((id) => people.includes(id))));
  for (const id of people) {
    const agent = parse(files["agents/" + id + "/Spawnfile"]);
    assert.equal(agent.runtime.name, "daimon");
    assert.equal(agent.runtime.options.engine, "codex");
    const joined = rooms
      .filter((r) => r.members.includes(id))
      .map((r) => r.id)
      .sort();
    assert.deepEqual(Object.keys(agent.surfaces.moltnet[0].rooms).sort(), joined);
    assert.ok(files["agents/" + id + "/AGENTS.md"]);
    assert.ok(files["agents/" + id + "/SOUL.md"]);
  }
  assert.match(files["TEAM.md"], /Spike controls editorial acceptance/);
  const {
    frames: [frame],
    actors,
  } = buildScene(project);
  assert.ok(frame.w > frame.h);
  assert.equal(actors.length, people.length);
  assert.ok(actors.every((a) => a.x >= 0 && a.y >= 0 && a.x + a.w <= frame.w && a.y + a.h <= frame.h));
  project.people[0].role = "New role";
  assert.notEqual(project.people[0].role, template.people[0].role);
});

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

test("two copies of the newspaper have separate private rooms and agent connections", () => {
  const project = blankProject("City");
  const newsroom = presets.find((p) => p.id === "preset-clank-and-slop");
  const roots = [placeTemplate(project, newsroom), placeTemplate(project, newsroom)];
  const files = projectFiles(project);
  const networks = roots.map((id) => parse(files["teams/" + id + "/Spawnfile"]).networks[0]);
  assert.notEqual(networks[0].id, networks[1].id);
  assert.notEqual(networks[0].server.listen.port, networks[1].server.listen.port);
  for (const [i, network] of networks.entries()) {
    const staff = project.people.filter((p) => p.teamIds.includes(roots[i]));
    const ids = new Set(staff.map((p) => p.id));
    assert.equal(staff.length, 12);
    assert.ok(network.rooms.every((r) => r.members.every((id) => ids.has(id))));
    for (const p of staff)
      assert.equal(parse(files["agents/" + p.id + "/Spawnfile"]).surfaces.moltnet[0].network, network.id);
  }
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
