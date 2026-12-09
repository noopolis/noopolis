import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { blankProject, projectFromTemplate, captureTemplate, placeTemplate } from "../catalog/index.ts";
import { demo, dropNode, setAgentMind, teamFields, validateSociety, attachAsset, effectiveConnections, setToolContext, type ScopedNode,
  type Society, type Toolset } from "@noopolis/model";
import { projectFiles } from "../export/index.ts";
import { installWorldPackage, simulationSettings, updateSimulation } from "../world/simulation.ts";
import { at, find, must, readWorld, textFile as text } from "../world/world-test-support.ts";

test("world packages compose with native settings and preserve other files and clock fields", () => {
  const s = demo();
  const original = simulationSettings(s).source + "\n# Keep the project's phases\nmarkers: {}\n";
  s.worldFiles = { Simfile: original, "board/Simfile": "board source" };
  installWorldPackage(s, "weather");
  const { sections } = simulationSettings(s);
  const values = { ...sections, tick: "2s", seed: "ward", simTime: "30m",
    rules: "warm_day:\n  fire: once\n  when: { variable: temperature, above: 25 }\n  do:\n    - { action: variable:set, variable: temperature, value: 20 }" };
  const before = structuredClone(s.worldFiles);
  assert.throws(() => updateSimulation(s, { ...values, tick: "tomorrow" }), /duration/);
  assert.throws(() => updateSimulation(s, { ...values, rules: "[invalid" }), /rules/);
  assert.throws(() => installWorldPackage(s, "weather"), /already exists/);
  assert.deepEqual(s.worldFiles, before);
  updateSimulation(s, values);
  const files = projectFiles(s), world = readWorld(text(files, "Simfile"));
  assert.equal(files["board/Simfile"], "board source");
  assert.match(text(files, "Simfile"), /Keep the project's phases/);
  assert.deepEqual(world.clock, { seed: "ward", tick: "2s", sim_per_tick: "30m" });
  assert.equal(must(world.generators.temperature_drift).variable, "temperature");
  assert.deepEqual(must(world.rules.warm_day).when, { variable: "temperature", above: 25 });
});

test("selecting a membership grants only that branch, the project and personal tools in the exported agent", () => {
  const s = demo(), agent = find(s.people, (p) => p.id === "ada");
  setAgentMind(agent, { body: "llm" });
  agent.runtime = "openclaw";
  const design = find(s.teams, (g) => g.id === "design"), field = find(s.teams, (g) => g.id === "research");
  const org = teamFields("studio", "Studio");
  s.teams.push(org);
  design.parentId = org.id;
  const asset = (id: string): Toolset => ({ id, name: id, kind: "server", notes: id + " instructions",
    connections: [{ name: id, command: id, transport: "stdio" }] });
  const owners: [ScopedNode, string][] = [[s, "web"], [org, "calendar"], [design, "sketch"], [field, "notes"], [agent, "diary"]];
  for (const [group, id] of owners)
    attachAsset(s, group, asset(id));
  const grants = () => text(projectFiles(s), "agents/ada/Spawnfile");
  const names = () => {
    const servers: { name: string }[] = parse(grants()).environment.mcp_servers;
    return servers.map((server) => server.name).sort();
  };
  assert.deepEqual(names(), ["calendar", "diary", "notes", "sketch", "web"]);
  setToolContext(s, agent, design.id);
  assert.deepEqual(names(), ["calendar", "diary", "sketch", "web"]);
  assert.doesNotMatch(text(projectFiles(s), "agents/ada/TOOLS.md"), /notes instructions/);
  const copy: Society = blankProject("Elsewhere");
  placeTemplate(copy, captureTemplate(s, org));
  const clone = find(copy.people, (p) => p.name === agent.name);
  assert.equal(clone.toolContext, find(copy.teams, (g) => g.name === design.name).id);
  assert.ok(effectiveConnections(copy, clone).some((c) => c.name === "sketch"));
  const captured = captureTemplate(s, field);
  assert.equal(find(captured.people, (p) => p.id === agent.id).toolContext, "@none");
  assert.throws(() => setToolContext(s, agent, "missing"), /current group/);
  dropNode(s, design);
  assert.equal(agent.toolContext, "@none");
  assert.deepEqual(names(), ["diary", "web"]);
  validateSociety(s);
});

test("standalone organizations can opt into a simulation and reopen it as a preset", () => {
  const s: Society = blankProject("Weather desk", "organization");
  s.people.push({ ...at(demo().people, 1), teamIds: [must(s.rootGroupId)] });
  assert.equal(projectFiles(s).Simfile, undefined);
  installWorldPackage(s, "weather");
  const copy = projectFromTemplate(captureTemplate(s, at(s.teams, 0)), "Another desk");
  assert.deepEqual(projectFiles(copy).Simfile, projectFiles(s).Simfile);
  assert.notEqual(copy.worldFiles, s.worldFiles);
});
