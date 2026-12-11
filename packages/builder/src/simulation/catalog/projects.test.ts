import { test } from "vitest";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { sceneLayout } from "@noopolis/model";
import { kindOfProject } from "./project-kinds.ts";
import {
  blankProject,
  projectFromTemplate,
  projectRoot,
  projectTemplates,
} from "./projects.ts";
import { captureTemplate, placeTemplate } from "./templates.ts";
import { projectFiles } from "../export/index.ts";
import { demo, setAgentMind, validateSociety } from "@noopolis/model";
import { buildScene } from "@noopolis/model";
import { presets, registryWorld, societyPresets } from "./presets.ts";
import { at, manifest, must, textFile } from "./catalog-test-support.ts";

const preset = (id: string) => must(presets().find((p) => p.id === id), id);
const newsroom = preset("preset-local-newsroom");

test("Clank & Slop opens as an editable newsroom and exports its lead, people and editorial rooms", () => {
  const template = preset("preset-clank-and-slop");
  const project = projectFromTemplate(template);
  const files = projectFiles(project);
  const root = manifest(files, "Spawnfile");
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
  const rooms = at(root.networks, 0).rooms;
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
    const agent = manifest(files, "agents/" + id + "/Spawnfile");
    assert.equal(agent.runtime.name, "daimon");
    assert.equal(agent.runtime.options.engine, "codex");
    const joined = rooms
      .filter((r) => r.members.includes(id))
      .map((r) => r.id)
      .sort();
    assert.deepEqual(Object.keys(at(agent.surfaces.moltnet, 0).rooms).sort(), joined);
    assert.ok(files["agents/" + id + "/AGENTS.md"]);
    assert.ok(files["agents/" + id + "/SOUL.md"]);
  }
  assert.match(textFile(files, "TEAM.md"), /Spike controls editorial acceptance/);
  const { frames, actors } = buildScene(project);
  const frame = at(frames, 0);
  assert.ok(frame.w > frame.h);
  assert.equal(actors.length, people.length);
  assert.ok(actors.every((a) => a.x >= 0 && a.y >= 0 && a.x + a.w <= frame.w && a.y + a.h <= frame.h));
  at(project.people, 0).role = "New role";
  assert.notEqual(at(project.people, 0).role, at(template.people, 0).role);
});

test("a standalone newsroom exports its own leadership and nested groups at the project root", () => {
  const project = projectFromTemplate(newsroom, "Morning Wire");
  const root = projectRoot(project);
  assert.equal(captureTemplate(project, project).root, root.id);
  root.prompt = "# Desk instructions\n";
  const files = projectFiles(project);
  const spawnfile = manifest(files, "Spawnfile");
  assert.equal(spawnfile.name, root.id);
  assert.equal(spawnfile.lead, root.leadId);
  assert.equal(spawnfile.mode, "hierarchical");
  assert.deepEqual(spawnfile.members.map((m) => m.ref).sort(), ["./teams/field-reporting", "./teams/news-desk"]);
  assert.equal(files["TEAM.md"], root.prompt);
  assert.equal(files.Simfile, undefined);
  assert.equal(files.Moltnet, undefined);
  assert.equal(files["teams/" + root.id + "/Spawnfile"], undefined);
  assert.ok(manifest(files, "teams/news-desk/Spawnfile").members.every((m) => m.ref.startsWith("../../agents/")));
  assert.equal(newsroom.name, "Local newsroom");
});

test("two copies of the newspaper have separate private rooms and agent connections", () => {
  const project = blankProject("City");
  const newsroom = preset("preset-clank-and-slop");
  const roots = [placeTemplate(project, newsroom), placeTemplate(project, newsroom)];
  for (const person of project.people) setAgentMind(person, { body: "llm" });
  const files = projectFiles(project);
  const networks = roots.map((id) => at(manifest(files, "teams/" + id + "/Spawnfile").networks, 0));
  assert.notEqual(at(networks, 0).id, at(networks, 1).id);
  assert.notEqual(at(networks, 0).server.listen.port, at(networks, 1).server.listen.port);
  for (const [i, network] of networks.entries()) {
    const staff = project.people.filter((p) => p.teamIds.includes(at(roots, i)));
    const ids = new Set(staff.map((p) => p.id));
    assert.equal(staff.length, 12);
    assert.ok(network.rooms.every((r) => r.members.every((id) => ids.has(id))));
    for (const p of staff)
      assert.equal(at(manifest(files, "agents/" + p.id + "/Spawnfile").surfaces.moltnet, 0).network, network.id);
  }
});

test("saved teams place fresh copies inside another project's actual root", () => {
  const desk = projectFromTemplate(preset("preset-news-desk"), "Wire desk");
  const org = blankProject("Press", "organization");
  const library = { societies: [org, desk], favourites: [] };
  const saved = must(projectTemplates(library, org.id).find((p) => p.id === "project:" + desk.id));
  assert.equal(saved.name, desk.name);
  const first = placeTemplate(org, saved),
    second = placeTemplate(org, saved);
  assert.notEqual(first, second);
  assert.ok(org.teams.filter((t) => t.id !== org.rootGroupId).every((t) => t.parentId === org.rootGroupId));
  assert.equal(new Set(org.people.map((p) => p.id)).size, desk.people.length * 2);
  at(org.people, 0).name = "Changed";
  assert.notEqual(at(desk.people, 0).name, "Changed");
  assert.equal(
    projectTemplates(library, desk.id).some((p) => p.id === "project:" + desk.id),
    false,
  );
  validateSociety(org);
  const detached = structuredClone(org);
  at(detached.teams, 1).parentId = null;
  assert.throws(() => validateSociety(detached));
});

test("society starts keep world and media settings while group placement remaps local room members", () => {
  const evening = must(societyPresets().find((p) => p.id === "society-new-york-times-square"));
  const first = projectFromTemplate(evening),
    second = projectFromTemplate(evening);
  assert.notEqual(first.id, second.id);
  assert.deepEqual(first.follows, second.follows);
  assert.equal(parse(textFile(projectFiles(first), "Simfile")).name, first.id);
  at(first.people, 0).instructions = "Edited";
  assert.notEqual(at(first.people, 0).instructions, at(second.people, 0).instructions);
  const original = registryWorld("society/new-york-times-square");
  const group = captureTemplate(
    original,
    must(original.teams.find((t) => t.id === "local-newsroom")),
  );
  const destination = blankProject("Elsewhere");
  placeTemplate(destination, group);
  const desk = must(destination.teams.find((t) => t.name === "News desk")),
    producer = must(destination.people.find((p) => p.name === "Spool-8"));
  const network = at(desk.networks, 0);
  assert.deepEqual(at(network.rooms, 0).members, [producer.id]);
  assert.deepEqual(at(network.server?.auth?.tokens, 0).agents, [producer.id]);
  const newsDesk = must(original.teams.find((t) => t.id === "news-desk"));
  assert.equal(at(at(newsDesk.networks, 0).rooms, 0).members?.[0], "kit");
  assert.equal(kindOfProject(demo()), "society");
  assert.ok(projectFiles(demo()).Simfile);
});

test("a new simulation on a city's map may start in one of its areas", () => {
  const palermo = blankProject("Palermo society", "society", "buenos-aires", "palermo");
  assert.equal(sceneLayout(palermo), "buenos-aires");
  assert.deepEqual(palermo.mapArea, { area: "palermo" });
  assert.equal(blankProject("Whole", "society", "buenos-aires").mapArea, undefined);
});
